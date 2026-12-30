import { randomUUID } from 'node:crypto';
import { isActive, acceptsJson, owner as legacyOwner, reply, transaction } from './db.mjs';
import { keys, maxBytes, valid, insertRevision } from './workspace.mjs';
import {withReservations} from './experiments.mjs';

const bad = (error, status = 400) => reply({error}, status);
const object = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const only = (v, allowed) => object(v) && Object.keys(v).every(key => allowed.includes(key));
const conflict = new Error('version conflict');

// A v4 export contains only document snapshots, not credentials, timers,
// account settings, subscriptions or revision metadata.
export async function importBackup(req, db, owner = legacyOwner) {
  if (req.method !== 'POST') return bad('不支持此方法。', 405);
  if (!acceptsJson(req, 'import')) return bad('不接受该导入请求。', 403);
  const body = await req.json().catch(() => null);
  if (!only(body, ['scope','versions','docs']) ||
      typeof body.scope !== 'string' || !body.scope ||
      !only(body.versions, keys) || !keys.every(k => Number.isSafeInteger(body.versions[k]) &&
        body.versions[k] >= 0 && body.versions[k] < Number.MAX_SAFE_INTEGER) ||
      !only(body.docs, keys)) {
    return bad('备份格式或当前版本信息无效，请使用导出的完整记录。');
  }

  const pending = [];
  for (const key of keys) {
    const value = body.docs[key];
    if (value == null) continue;
    if (!valid(key, value)) return bad('备份中的记录结构不完整，请核对后重试。');
    let json;
    try { json = JSON.stringify(value); }
    catch { return bad('备份中的数据层级过深。'); }
    if (Buffer.byteLength(json) > maxBytes) return bad('单份记录不能超过 8 MiB。', 413);
    pending.push({key, version:body.versions[key], json, mutation:randomUUID()});
  }
  if (!pending.length) return bad('备份中没有可以导入的记录。');

  try {
    return transaction(db, true, () => {
      if(!isActive(db,owner))return bad('请先恢复实验',423);
      const {scope} = db.prepare('SELECT scope FROM lab_workspace_meta WHERE owner=?').get(owner);
      if (scope !== body.scope) return bad('当前数据库已切换，请重新打开页面。', 403);
      // Check only the versions actually being replaced. A stale version
      // throws so earlier inserts, pruning and calendar events all roll back.
      const apply=()=>{
        for (const item of pending) {
          if (insertRevision(db, item, item.json, owner) === null) throw conflict;
        }
        return reply({ok:true, keys:pending.map(item => item.key)});
      };
      return pending.some(item=>item.key==='draft')?withReservations(db,owner,apply):apply()
    });
  } catch (error) {
    if (error === conflict) return bad('服务器记录已更新，请重新同步后再导入。', 409);
    return bad('导入未完成，请稍后重试。', 503);
  }
}
