import { acceptsJson, owner as legacyOwner, reply, transaction } from './db.mjs';

const fields = 'id,label,duration,started,paused,paused_total,ended,version';
const fail = (error, status = 400) => reply({ error, now: Date.now() }, status);

function snapshot(db, owner, error = null, account = null) {
  if(account){
    const query=`SELECT ${fields.split(',').map(k=>'t.'+k).join(',')},e.id AS experiment,e.name AS experimentName,
        e.project AS experimentProject,e.state AS experimentState
      FROM lab_timers t JOIN lab_experiments e ON t.owner=e.id
      WHERE e.account=? AND e.deleted IS NULL AND t.ended`;
    const list=db.prepare(query+' IS NULL ORDER BY t.started DESC,t.rowid DESC').all(account);
    const recent=db.prepare(query+' IS NOT NULL ORDER BY t.ended DESC,t.rowid DESC LIMIT 12').all(account);
    const experiments=db.prepare("SELECT id,name,project FROM lab_experiments WHERE account=? AND state='active' AND deleted IS NULL ORDER BY updated DESC").all(account);
    return reply({list,recent,experiments,error,now:Date.now()},error?409:200);
  }
  const list = db.prepare(`SELECT ${fields} FROM lab_timers
    WHERE owner=? AND ended IS NULL ORDER BY started DESC, rowid DESC`).all(owner);
  const recent = db.prepare(`SELECT ${fields} FROM lab_timers
    WHERE owner=? AND ended IS NOT NULL ORDER BY ended DESC, rowid DESC LIMIT 12`).all(owner);
  return reply({ list, recent, error, now: Date.now() }, error ? 409 : 200);
}

function changeTimer(db, owner, { action, id, version, label, duration },account) {
  const resultFor=error=>snapshot(db,owner,error,account);
  const t = Date.now();
  if (typeof id !== 'string' || !/^[a-z0-9-]{20,64}$/i.test(id)) return fail('计时器编号无效。');

  if (action === 'start') {
    if (typeof label !== 'string' || !label.trim() || label.length > 80 || label.includes('\0') ||
        !Number.isSafeInteger(duration) || duration < 0 || duration > 366 * 86400000 || duration % 1000 !== 0) {
      return fail('请填写计时名称，时长不能超过 366 天。');
    }
    label = label.trim();
    const prior = db.prepare('SELECT label,duration,ended FROM lab_timers WHERE id=? AND owner=?').get(id, owner);
    if (prior) {
      // An interrupted start request may be retried with its original id.
      if (prior.ended === null && prior.label === label && prior.duration === duration) return resultFor();
      return resultFor('此计时器编号已经使用，请重新开始。');
    }
    const result = db.prepare(`
      INSERT OR IGNORE INTO lab_timers(id,owner,label,duration,started)
      SELECT ?,?,?,?,? WHERE (SELECT count(*) FROM lab_timers WHERE owner=? AND ended IS NULL)<12
    `).run(id, owner, label, duration, t, owner);
    return resultFor(result.changes ? null : '已有同名计时器，或计时器已达 12 个。请修改名称或结束旧计时。');
  }

  if (!Number.isSafeInteger(version) || version < 1) return fail('请刷新后再试。');
  const where = 'WHERE id=? AND owner=? AND version=? AND ended IS NULL';
  const sql = {
    pause: `UPDATE lab_timers SET paused=max(?, started+paused_total), version=version+1
      ${where} AND paused IS NULL`,
    resume: `UPDATE lab_timers SET paused_total=paused_total+max(0,?-paused),
      paused=NULL, version=version+1 ${where} AND paused IS NOT NULL`,
    // Leave paused intact when ending a paused timer: elapsed time stops at
    // the pause, while the history still shows the actual end timestamp.
    stop: `UPDATE lab_timers SET ended=max(?,coalesce(paused,started+paused_total)),
      version=version+1 ${where}`
  };
  if (typeof action !== 'string' || !Object.hasOwn(sql, action)) return fail('操作无效。');
  const result = db.prepare(sql[action]).run(t, id, owner, version);
  return resultFor(result.changes ? null : '其他设备已更新此计时器，已同步最新状态。');
}

export async function timers(req, db, owner = legacyOwner, account = null) {
  try {
    if (req.method === 'GET') return transaction(db, false, () => snapshot(db, owner,null,account));
    if (req.method !== 'POST') return fail('不支持此方法。', 405);
    if (!acceptsJson(req, 'timer')) return fail('不接受该计时请求。', 403);
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return fail('计时数据格式无效。');
    return transaction(db, true, () => {
      const id=account?(body.experiment??owner):owner;
      const run=typeof id==='string'&&db.prepare('SELECT account,state FROM lab_experiments WHERE id=? AND deleted IS NULL').get(id);
      if(!run||account&&run.account!==account)return fail('实验不可用',404);
      if(run.state!=='active'&&!(run.state==='paused'&&body.action==='stop')){
        return snapshot(db,id,'请先从工作台恢复实验。',account);
      }
      return changeTimer(db,id,body,account);
    });
  } catch {
    return fail('计时同步失败，请稍后重试。', 503);
  }
}
