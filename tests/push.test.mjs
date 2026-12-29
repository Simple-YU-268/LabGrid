import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { generateVAPIDKeys, generateRequestDetails } from 'web-push';
import { openDatabase } from '../server/db.mjs';
import { createPush } from '../server/push.mjs';

const origin = 'https://notes.example.org';
const start = Date.UTC(2026, 11, 29, 4);
const sub = (suffix, expirationTime = null) => ({
  endpoint: 'https://web.push.apple.com/' + suffix, expirationTime,
  keys: { p256dh: generateVAPIDKeys().publicKey, auth: randomBytes(16).toString('base64url') }
});
const a = sub('first'), b = sub('second');

function fixture(t, deliver = async () => {}) {
  t.mock.timers.enable({ apis: ['Date'], now: start });
  const db = openDatabase(':memory:');
  const calls = [];
  const workers = [];
  const open = () => {
    const worker = createPush(db, { origin, send: async (...args) => {
      // Local Web Push encoding/signing only. Never open a network connection.
      const details = generateRequestDetails(...args);
      calls.push({ endpoint: args[0].endpoint, payload: JSON.parse(args[1]), details });
      return deliver(args[0].endpoint, calls.length);
    } });
    workers.push(worker);
    return worker;
  };
  const worker = open();
  t.after(async () => {
    await Promise.all(workers.map(p => p.close()));
    db.close();
  });
  async function request(body, service = worker) {
    const res = await service.handle(new Request(origin + '/api/push', body && {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Lab-Action': 'push' },
      body: JSON.stringify(body)
    }));
    return { status: res.status, data: await res.json() };
  }
  const enroll = subscription => request({ action: 'subscribe', subscription });
  const timer = (id, duration = 1000, when = Date.now(), owner = 'owner') =>
    db.prepare('INSERT INTO lab_timers(id,label,started,duration,owner) VALUES(?,?,?,?,?)')
      .run(id, '样品机密-' + id, when, duration, owner);
  return { worker, open, db, timer, request, enroll, calls, advance: n => t.mock.timers.tick(n) };
}

test('private VAPID identity persists, tests target only an enrolled endpoint and are rate-limited', async t => {
  const { request, enroll, calls, open, advance } = fixture(t);
  const first = (await request()).data;
  assert.deepEqual(Object.keys(first).sort(), ['count', 'publicKey']);
  assert.equal(first.count, 0);
  assert.equal((await request({ action: 'test', endpoint: b.endpoint })).status, 404);
  assert.deepEqual((await enroll(a)).data, { ...first, ok: true, subscribed: true, count: 1 });
  assert.equal((await enroll(a)).data.count, 1);
  assert.equal((await enroll(b)).data.count, 2);
  assert.deepEqual((await request(undefined, open())).data, { ...first, count: 2 });
  const check = action => request({ action, endpoint: a.endpoint });
  assert.equal((await check('status')).data.subscribed, true);
  assert.equal((await check('test')).status, 200);
  assert.equal((await check('test')).status, 429);
  advance(15_000);
  assert.equal((await check('test')).status, 200);
  assert.deepEqual(calls.map(x => x.endpoint), [a.endpoint, a.endpoint]);
  assert.match(calls[0].details.headers.Authorization, /^vapid t=/);
  assert.deepEqual((await check('unsubscribe')).data, { ...first, ok: true, subscribed: false, count: 1 });
  assert.equal((await check('status')).data.subscribed, false);
  assert.equal((await check('test')).status, 404);
});

test('only known HTTPS endpoints and valid browser keys are accepted, with a device limit', async t => {
  const { request, enroll, calls } = fixture(t);
  for (const endpoint of [
    'https://localhost/x', 'http://web.push.apple.com/a', 'https://web.push.apple.com.example.org/a',
    'https://web.push.apple.com@127.0.0.1/a', 'https://web.push.apple.com:8443/a',
    'https://user@web.push.apple.com/a', 'https://[::1]/a', 'https://fcm.googleapis.com/unrelated/path'
  ]) {
    assert.equal((await enroll({ ...a, endpoint })).status, 400);
    assert.equal((await request({ action: 'test', endpoint })).status, 400);
  }
  assert.equal((await enroll({ ...a, keys: { ...a.keys, p256dh: 'A'.repeat(87) } })).status, 400);
  assert.equal((await enroll({ ...a, keys: { ...a.keys, auth: 'short' } })).status, 400);
  assert.equal((await enroll(sub('expired', start))).status, 400);
  assert.equal((await request({ action: 'subscribe' })).status, 400);
  assert.equal((await request({ action: 'bad' })).status, 400);
  const accepted = [
    'https://fcm.googleapis.com/fcm/send/token', 'https://updates.push.services.mozilla.com/wpush/v2/key',
    'https://wns2-example.notify.windows.com/w/?token=test'
  ];
  for (const endpoint of accepted) assert.equal((await enroll({ ...a, endpoint })).status, 200);
  for (let i = 0; i < 9; i++) assert.equal((await enroll(sub(i))).status, 200);
  assert.equal((await enroll(b)).status, 409);
  assert.equal(calls.length, 0);
});

test('deadline accounts for pauses, ignores stopped, old, count-up and foreign timers, and survives a restart', async t => {
  const { db, timer, advance, enroll, worker, open, calls } = fixture(t);
  timer('past', 1000, start - 3000);
  await enroll(a);
  timer('private-id');
  timer('stopped');
  timer('count-up', 0);
  timer('foreign', 1000, start, 'other');
  advance(400);
  db.prepare("UPDATE lab_timers SET paused=? WHERE id='private-id'").run(Date.now());
  db.prepare("UPDATE lab_timers SET ended=? WHERE id='stopped'").run(Date.now());
  advance(5000);
  await worker.tick();
  assert.equal(calls.length, 0);
  db.exec("UPDATE lab_timers SET paused=NULL,paused_total=5000,version=3 WHERE id='private-id'");
  advance(599);
  await worker.tick();
  assert.equal(calls.length, 0);
  await worker.close();
  advance(30_000);
  const next = open();
  await Promise.all([next.tick(), next.tick(), open().tick()]);
  db.exec("UPDATE lab_timers SET paused_total=5100,version=5 WHERE id='private-id'");
  await open().tick();
  assert.equal(calls.length, 1);
  const { payload, details } = calls[0];
  assert.deepEqual(Object.keys(payload).sort(), ['body', 'tag', 'title', 'url']);
  assert.equal(payload.url, '/');
  assert.equal(payload.tag, details.headers.Topic);
  assert.doesNotMatch(JSON.stringify(payload), /样品机密|private-id|owner/);
});

test('temporary failures retry only the failed device with the same tag and respect Retry-After', async t => {
  const { enroll, timer, calls, advance, worker, open } = fixture(t, (endpoint, n) => {
    if (endpoint === a.endpoint && n === 1) throw { statusCode: 429, headers: { 'retry-after': '40' } };
  });
  await enroll(a);
  await enroll(b);
  timer('run');
  advance(1000);
  await worker.tick();
  await worker.close();
  const next = open();
  advance(39_999);
  await next.tick();
  assert.equal(calls.length, 2);
  advance(1);
  await next.tick();
  advance(300_000);
  await next.tick();
  assert.deepEqual(calls.map(c => c.endpoint), [a.endpoint, b.endpoint, a.endpoint]);
  assert.equal(calls[0].payload.tag, calls[2].payload.tag);
});

test('expired and gone devices are removed, permanent errors do not retry', async t => {
  const { enroll, timer, advance, worker, calls, request } = fixture(t, endpoint => {
    if (endpoint === a.endpoint) throw { statusCode: 410 };
    if (endpoint === b.endpoint) throw { statusCode: 404 };
    throw { statusCode: 403 };
  });
  await enroll(a);
  await enroll(b);
  await enroll(sub('expires', start + 500));
  await enroll(sub('rejected'));
  assert.equal((await request({ action: 'test', endpoint: b.endpoint })).status, 410);
  timer('run');
  advance(1000);
  await worker.tick();
  advance(100_000);
  await worker.tick();
  assert.equal((await request()).data.count, 1);
  assert.equal(calls.length, 3);
});

test('cancelled timers, unsubscriptions and expiry suppress retries, network retries are bounded', async t => {
  const { db, timer, advance, enroll, worker, calls, request } = fixture(t, () => { throw Error('offline'); });
  await enroll(a);
  await enroll(b);
  timer('keep');
  timer('stop');
  advance(1000);
  await worker.tick();
  assert.equal(calls.length, 4);
  db.prepare("UPDATE lab_timers SET ended=? WHERE id='stop'").run(Date.now());
  await request({ action: 'unsubscribe', endpoint: b.endpoint });
  for (let i = 0; i < 6; i++) {
    advance(900_000);
    await worker.tick();
  }
  assert.equal(calls.length, 8);
  timer('stale');
  advance(86_401_001);
  await worker.tick();
  assert.equal(calls.length, 8);
});

test('durable lease prevents a second worker sending while the first is still waiting', async t => {
  const { resolve, promise } = Promise.withResolvers();
  const { timer, advance, enroll, worker, calls, open } = fixture(t, () => promise);
  await enroll(a);
  timer('run');
  advance(1000);
  const task = worker.tick();
  try {
    await open().tick();
    assert.equal(calls.length, 1);
  } finally {
    resolve();
    await task;
  }
  await open().tick();
  assert.equal(calls.length, 1);
});
