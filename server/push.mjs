import { stepReminders } from './step-push.mjs';
import { ECDH } from 'node:crypto';
import { generateVAPIDKeys, sendNotification } from 'web-push';
import { owner as legacyOwner, reply, transaction } from './db.mjs';

const DAY = 86_400_000;
const RETRIES = [15_000, 60_000, 300_000, 900_000];
const fail = (error, status = 400) => reply({ error }, status);

// Only standard browser push services. web-push posts directly with node:https
// and treats redirects as failures. No proxy, URL or headers from the caller.
function trusted(endpoint) {
  if (typeof endpoint !== 'string' || endpoint.length > 4096 || !URL.canParse(endpoint)) return false;
  const url = new URL(endpoint);
  if (url.href !== endpoint || url.protocol !== 'https:' || url.port ||
      url.username || url.password || url.hash || url.pathname.length < 2) return false;
  switch (url.hostname) {
    case 'web.push.apple.com': return true;
    case 'fcm.googleapis.com': return /^\/(fcm\/send|wp)\/.+/.test(url.pathname);
    case 'updates.push.services.mozilla.com': return url.pathname.startsWith('/wpush/');
    default: return /^[a-z0-9-]+\.notify\.windows\.com$/.test(url.hostname) && url.pathname.startsWith('/w/');
  }
}

function validKeys(keys) {
  if (typeof keys?.p256dh !== 'string' || typeof keys.auth !== 'string' ||
      !/^[a-zA-Z0-9_-]{87}$/.test(keys.p256dh) || !/^[a-zA-Z0-9_-]{22}$/.test(keys.auth)) return false;
  try {
    const point = Buffer.from(keys.p256dh, 'base64url');
    return point[0] === 4 && ECDH.convertKey(point, 'prime256v1').toString('base64url') === keys.p256dh &&
      Buffer.from(keys.auth, 'base64url').toString('base64url') === keys.auth;
  } catch {
    return false;
  }
}

function init(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS push_identity (
      id INTEGER PRIMARY KEY CHECK(id=1), publicKey TEXT NOT NULL, privateKey TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS push_delivery (
      device INTEGER NOT NULL REFERENCES push_devices(id) ON DELETE CASCADE,
      timer TEXT NOT NULL REFERENCES lab_timers(id) ON DELETE CASCADE,
      attempt INTEGER NOT NULL, next_at INTEGER, tag TEXT NOT NULL,
      PRIMARY KEY (device,timer)
    );
  `);
  const keys = db.prepare('SELECT publicKey,privateKey FROM push_identity WHERE id=1').get();
  if (keys) return keys;
  const fresh = generateVAPIDKeys();
  db.prepare('INSERT INTO push_identity VALUES(1,?,?)').run(fresh.publicKey, fresh.privateKey);
  return fresh;
}

function retryAt(err, attempt) {
  const code = err?.statusCode;
  if (attempt > RETRIES.length || (code && code < 500 && ![408, 429].includes(code))) return null;
  const now = Date.now();
  const after = err?.headers?.['retry-after'];
  const earliest = /^\d+$/.test(after) ? now + Number(after) * 1000 : Date.parse(after) || 0;
  return earliest > now + DAY ? null : Math.max(now + RETRIES[attempt - 1], earliest);
}

export function createPush(db, { origin, send = sendNotification }) {
  const keys = transaction(db, true, () => init(db));
  const { publicKey } = keys;
  const steps = stepReminders(db);
  const vapidDetails = { ...keys, subject: new URL(origin).origin };
  const https = vapidDetails.subject.startsWith('https://');
  let closed = false, running = null;
  const requests = new Set();
  const count = owner => db.prepare('SELECT count(*) AS n FROM push_devices WHERE owner=?').get(owner).n;
  const device = db.prepare('SELECT * FROM push_devices WHERE endpoint=?');
  const purge = db.prepare('DELETE FROM push_devices WHERE expires<=?');
  const remove = db.prepare('DELETE FROM push_devices WHERE id=? AND p256dh=? AND auth=?');
  const forget = d => remove.run(d.id, d.p256dh, d.auth);

  async function deliver(d, tag, test = false) {
    const body = test ? '测试提醒已送达。' : !d.token ? '有一项倒计时已到期，点按查看。' :
      d.lead ? '有实验步骤即将开始，点按查看。' : '有实验步骤已到计划时间，点按查看。';
    const payload = d.token ? { type: 'step', token: d.token } : { url: '/' };
    const ttl = d.token ? Math.ceil((d.until - Date.now()) / 1000) : test ? 60 : 3600;
    if (ttl <= 0) return null;
    try {
      if (!trusted(d.endpoint)) return { statusCode: 410 };
      await send({ endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } },
        JSON.stringify({ title: '发酵手记', body, tag, ...payload }),
        { vapidDetails, TTL: ttl, urgency: 'high', topic: tag, timeout: 10_000 });
      return null;
    } catch (error) {
      return error || new Error('Push failed');
    }
  }

  function manage(data, endpoint, owner) {
    const { action, subscription } = data;
    const now = Date.now();
    purge.run(now);
    const found = endpoint && device.get(endpoint);
    if (action==='subscribe' && found && found.owner!==owner) return fail('此推送地址已绑定其他账号，请重新订阅。',409);
    const row = found?.owner===owner ? found : null;
    const result = subscribed => reply({ ok: true, subscribed, publicKey, count: count(owner),
      ...(subscribed ? steps.channels(device.get(endpoint)) : {}) });
    if (action === 'status') return result(Boolean(row));
    if (action === 'unsubscribe') {
      if (row) forget(row);
      return result(false);
    }
    if (!https) return fail('开启推送前，请为服务器配置 HTTPS 地址。', 503);
    const configure = action === 'channels' ||
      (action === 'subscribe' && (data.steps !== undefined || data.timers !== undefined));
    if (configure && (typeof data.steps !== 'boolean' || typeof data.timers !== 'boolean' ||
        (!data.steps && !data.timers))) return fail('请至少选择一种提醒，或关闭本机推送。');
    if (action === 'subscribe') {
      const { keys, expirationTime = null } = subscription;
      if (!validKeys(keys)) return fail('订阅密钥无效，请重新授权通知。');
      if (expirationTime !== null && (!Number.isSafeInteger(expirationTime) || expirationTime <= now)) {
        return fail('设备订阅已过期，请重新授权通知。');
      }
      if (!row && count(owner) >= 12) return fail('最多可订阅 12 台设备，请先在旧设备上关闭提醒。', 409);
      db.prepare(`INSERT INTO push_devices(owner,endpoint,p256dh,auth,registered,expires)
        VALUES(?,?,?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET
        p256dh=excluded.p256dh,auth=excluded.auth,expires=excluded.expires`)
        .run(owner, endpoint, keys.p256dh, keys.auth, now, expirationTime);
      if (configure) steps.configure(device.get(endpoint), data, now);
      return result(true);
    }
    if (!row) return fail('本设备尚未订阅，请先开启提醒。', 404);
    if (action === 'channels') {
      steps.configure(row, data, now);
      return result(true);
    }
    if (row.tested !== null && now - row.tested < 15_000) return fail('请间隔 15 秒后再测试。', 429);
    db.prepare('UPDATE push_devices SET tested=? WHERE id=?').run(now, row.id);
    return row; // Test request reserved. Network I/O happens after commit.
  }

  async function route(req,owner) {
    if (req.method === 'GET') {
      purge.run(Date.now());
      return reply({ publicKey, count: count(owner) });
    }
    if (req.method !== 'POST') return fail('不支持此方法。', 405);
    const data = await req.json().catch(() => null);
    if (data?.action === 'resolve') return transaction(db, false, () => steps.resolve(owner, data.token));
    if (!['subscribe', 'unsubscribe', 'status', 'test', 'channels'].includes(data?.action)) return fail('无效的推送操作。');
    const { action, subscription } = data;
    const endpoint = action === 'subscribe' ? subscription?.endpoint : data.endpoint ?? subscription?.endpoint;
    if (!(action === 'status' && !endpoint) && !trusted(endpoint)) return fail('此设备的推送地址不受支持。');
    const result = transaction(db, true, () => manage(data, endpoint, owner));
    if (result instanceof Response) return result;
    const err = await deliver(result, 'timer-test', true);
    if (err?.statusCode === 404 || err?.statusCode === 410) {
      forget(result);
      return fail('推送订阅已失效，请重新开启提醒。', 410);
    }
    if (err) return fail('推送服务未接受测试通知，请稍后再试。', 502);
    return reply({ ok: true, subscribed: device.get(endpoint)?.owner===owner, publicKey, count: count(owner) });
  }

  // Read the live timer on every attempt, including retries after a restart.
  // A NULL next_at marks a terminal result. Do not replay old reminders on a
  // newly enrolled device, or resend after an overdue timer is paused/resumed.
  const due = db.prepare(`SELECT d.*,t.id AS timer,
      t.started+t.duration+t.paused_total AS deadline
    FROM lab_timers t JOIN lab_experiments e ON t.owner=e.id AND e.deleted IS NULL AND e.state='active'
    JOIN push_devices d ON e.account=d.owner
    LEFT JOIN push_channels c ON c.device=d.id
    LEFT JOIN push_delivery p ON p.timer=t.id AND p.device=d.id
    WHERE t.ended IS NULL AND t.paused IS NULL AND t.duration>0
      AND (c.device IS NULL OR deadline>=c.timers_from)
      AND deadline>=d.registered AND deadline BETWEEN ? AND ?
      AND (p.timer IS NULL OR p.next_at<=?)
    ORDER BY deadline,t.id,d.id LIMIT 8`);
  const reserve = db.prepare(`INSERT INTO push_delivery(device,timer,attempt,next_at,tag)
      VALUES(?,?,1,?,lower(hex(randomblob(12))))
      ON CONFLICT(device,timer) DO UPDATE SET attempt=attempt+1,next_at=excluded.next_at
      RETURNING attempt,tag`);
  const finish = db.prepare('UPDATE push_delivery SET next_at=? WHERE device=? AND timer=? AND attempt=?');
  const clean = db.prepare(`DELETE FROM push_delivery WHERE NOT EXISTS
    (SELECT 1 FROM lab_timers t WHERE t.id=timer AND t.ended IS NULL)`);

  function claim() {
    const now = Date.now();
    purge.run(now);
    clean.run();
    // BEGIN IMMEDIATE protects this claim across processes. A short lease
    // recovers interrupted sends. Stable tag + Topic coalesce ambiguous retries.
    const timers = due.all(now - DAY, now, now).map(d => ({
      ...d, ...reserve.get(d.id, d.timer, now + 90_000)
    }));
    return timers.concat(steps.claim(now));
  }

  async function processBatch() {
    const batch = transaction(db, true, claim);
    await Promise.all(batch.map(async d => {
      const err = await deliver(d, d.tag);
      if (err?.statusCode === 404 || err?.statusCode === 410) forget(d);
      else if (d.token) steps.finish(d, err ? retryAt(err, d.attempt) : null);
      else finish.run(err ? retryAt(err, d.attempt) : null, d.id, d.timer, d.attempt);
    }));
  }

  return {
    async handle(req,owner=legacyOwner) {
      if (closed) return fail('推送服务正在关闭。', 503);
      const work = route(req,owner);
      requests.add(work);
      try { return await work; }
      catch { return fail('暂时无法管理设备提醒，请重试。', 503); }
      finally { requests.delete(work); }
    },
    async tick() {
      if (closed || !https) return;
      if (!running) running = processBatch().finally(() => { running = null; });
      return running;
    },
    async close() {
      closed = true;
      await Promise.allSettled([...requests, running]);
    }
  };
}
