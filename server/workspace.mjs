import { isActive, acceptsJson, owner as legacyOwner, reply, transaction } from './db.mjs';

const keys = ["guide", "draft", "templates", "trial"];
const maxBytes = 8 * 1024 * 1024;
const retention = 12;
const fail = (error, code = 400) => reply({ error }, code);
const isKey = (k) => keys.some(key => k === key);
const obj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const int = (v, min, max) =>
  typeof v === "number" && Number.isSafeInteger(v) && v >= min && v <= max;
const str = (v) => typeof v === "string";
const stamp = (v) => str(v) && /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(v) &&
  Number.isFinite(Date.parse(v + ":00Z")) && new Date(v + ":00Z").toISOString().slice(0,16) === v;
const scheduled = v => stamp(v) && v >= "2020-01-01" && v < "2101-01-01";
const token = (v) => str(v) && /^[a-zA-Z0-9_-]{1,44}$/.test(v);

function workflow(d) {
  if (!obj(d) || !token(d.id) || !str(d.title) || !d.title.trim() || d.title.length > 50 ||
      !scheduled(d.t0) || !int(d.revision, 1, 2e9) || !Array.isArray(d.nodes) || d.nodes.length > 80) return false;
  let count = 0;
  const deps = new Map();
  for (const n of d.nodes) {
    if (!obj(n) || !token(n.key) || deps.has(n.key) || !int(n.kind, 0, 5) ||
        !str(n.name) || !n.name.trim() || n.name.length > 50 || !str(n.details) || n.details.length > 1800 ||
        !int(n.count, 1, 99) || !int(n.gap, 1, 525600) || !int(n.len, 0, 525600) ||
        !str(n.mode) || !["after","relative","fixed"].includes(n.mode) ||
        !int(n.offset, n.mode === "after" ? 0: -525600, 525600) || !scheduled(n.fixed) ||
        !str(n.base) || (n.base && !token(n.base)) || !Array.isArray(n.alerts) ||
        n.alerts.length > 8 || n.alerts.some(m => !int(m, 0, 43200)) ||
        new Set(n.alerts).size !== n.alerts.length) return false;
    count += n.count;
    deps.set(n.key, n);
  }
  // Mirror the editor bounds for computed steps too. Malformed backups must
  // not leave a document the editor cannot display.
  const ends = new Map(), visiting = new Set();
  const t0 = Date.parse(d.t0 + ":00Z");
  function resolve(key) {
    if (ends.has(key)) return ends.get(key);
    if (!deps.has(key) || visiting.has(key)) return NaN;
    visiting.add(key);
    const n = deps.get(key);
    const begin = n.mode === "fixed" ? Date.parse(n.fixed + ":00Z") :
      (n.mode === "after" ? resolve(n.base) : t0) + 60000 * n.offset;
    const end = begin + ((n.count-1)*n.gap + n.len) * 60000;
    visiting.delete(key);
    if (begin < Date.UTC(2020,0,1) || end >= Date.UTC(2101,0,1)) return NaN;
    ends.set(key,end);
    return end;
  }
  for (const key of deps.keys()) if (!Number.isFinite(resolve(key))) return false;
  return count <= 500;
}

function valid(key, v) {
  if (key === "draft") return workflow(v);
  if (key === "templates") return Array.isArray(v) && v.every(workflow);
  if (!obj(v)) return false;
  if (key === "trial") return workflow(v.doc) && Number.isSafeInteger(v.at) && Math.abs(v.at)<=144000000000 &&
    Array.isArray(v.seen) && v.seen.every(str) && obj(v.results) &&
    Object.values(v.results).every(x => x === "完成" || x === "跳过");
  if (v.ver !== 1 || !token(v.id) || !str(v.owner) || !stamp(v.plan) || !int(v.pos, 0, 11) ||
      !int(v.n, 2, 4) || !int(v.rep, 1, 6) || !Array.isArray(v.groups) ||
      v.groups.length < v.n || !v.groups.every(str) || !obj(v.samples) || !obj(v.dates) ||
      !obj(v.checks) || !Array.isArray(v.log) || !v.log.every(x => obj(x) && str(x.text) &&
        str(x.who) && stamp(x.recorded) && (!x.when || stamp(x.when)))) return false;
  for (const name of ["seed","zero","end","hplc","matTime","archivedAt","seedDraft","t0Draft","endDraft"]) {
    if (v[name] && !stamp(v[name])) return false;
  }
  return Object.values(v.dates).every(x => !x || stamp(x)) &&
    Object.entries(v.samples).every(([id, sample]) =>
      /^(24|48|72|96|120)-[A-D][1-6]$/.test(id) && obj(sample) &&
      str(sample.status) && ["empty","taken","hold","skip"].includes(sample.status) &&
      (!sample.time || stamp(sample.time)) &&
      Object.keys(sample).every(k => !["key","id","h","w"].includes(k)));
}

const selectVersion = `SELECT r.version,r.updated,r.mutation,r.parts,p.part,p.payload
  FROM lab_revisions r LEFT JOIN lab_revision_parts p
    ON p.owner=r.owner AND p.kind=r.kind AND p.version=r.version AND r.version<>?
  WHERE r.owner=? AND r.kind=? AND r.version=`;
const latest = selectVersion +
  '(SELECT MAX(version) FROM lab_revisions WHERE owner=r.owner AND kind=r.kind) ORDER BY p.part';

function joinParts(rows) {
  if (rows.length !== rows[0].parts ||
      rows.some((row, i) => row.part !== i || !str(row.payload))) {
    throw Error('Incomplete workspace snapshot');
  }
  return rows.map(row => row.payload).join('');
}

export function readDoc(db, key, owner = legacyOwner) {
  if (!isKey(key)) throw Error('Unknown workspace document');
  const rows = db.prepare(latest).all(0, owner, key);
  return rows.length ? JSON.parse(joinParts(rows)) : null;
}

function read(db, scope, q, owner) {
  if (q.has('history')) {
    const key = q.get('history');
    if (!isKey(key)) return fail('请选择有效的历史记录。');
    if (!q.has('version')) {
      const history = db.prepare(`SELECT version,updated FROM lab_revisions
        WHERE owner=? AND kind=? ORDER BY version DESC`).all(owner, key);
      return reply({scope, key, history});
    }
    const version = Number(q.get('version'));
    if (!int(version, 1, Number.MAX_SAFE_INTEGER)) return fail('版本号无效。');
    const rows = db.prepare(selectVersion + '? ORDER BY p.part').all(0, owner, key, version);
    if (!rows.length) return fail('找不到此版本，可能已超出最近保留范围。', 404);
    return reply({scope, key, version, updated:rows[0].updated, value:JSON.parse(joinParts(rows))});
  }

  const since = (q.get('since') ?? '0,0,0,0').split(',').map(Number);
  if (since.length !== keys.length || since.some(v => !int(v, 0, Number.MAX_SAFE_INTEGER))) {
    return fail('同步版本格式无效。');
  }
  const query = db.prepare(latest);
  const versions = {}, docs = {}, mutations = {};
  for (const [i,key] of keys.entries()) {
    const rows = query.all(since[i], owner, key);
    versions[key] = rows[0]?.version ?? 0;
    mutations[key] = rows[0]?.mutation ?? null;
    if (rows.length && versions[key] !== since[i]) docs[key] = JSON.parse(joinParts(rows));
  }
  const experiment=db.prepare('SELECT id,name,project,state FROM lab_experiments WHERE id=?').get(owner);
  return reply({scope, versions, docs, mutations, experiment});
}

// Keep the existing multipart format and never split a UTF-16 surrogate pair.
function split(json) {
  const chunks = [];
  for (let start = 0; start < json.length;) {
    let end = Math.min(start + 384000, json.length);
    if (/[\uD800-\uDBFF]/.test(json[end - 1])) --end;
    chunks.push(json.slice(start, end));
    start = end;
  }
  return chunks;
}

// Call only inside a write transaction after validating and sizing the document.
function insertRevision(db, {key, version, mutation}, json, owner) {
  const next = version + 1;
  const chunks = split(json);
  const updated = Date.now();
  const result = db.prepare(`INSERT OR IGNORE INTO lab_revisions
    (owner,kind,version,updated,mutation,parts) SELECT ?,?,?,?,?,?
    WHERE (SELECT coalesce(max(version),0) FROM lab_revisions WHERE owner=? AND kind=?)=?`)
    .run(owner,key,next,updated,mutation,chunks.length,owner,key,version);

  if (!result.changes) return null;

  const part = db.prepare(`INSERT INTO lab_revision_parts
    (owner,kind,version,part,payload) VALUES(?,?,?,?,?)`);
  for (const [index,chunk] of chunks.entries()) {
    part.run(owner,key,next,index,chunk);
  }
  db.prepare('DELETE FROM lab_revisions WHERE owner=? AND kind=? AND version<=?')
    .run(owner,key,next-retention);
  return updated;
}

export { keys, maxBytes, valid, insertRevision };

function save(db, scope, data, json, owner) {
  const {key, version, value, mutation} = data;
  const next = version + 1;
  const updated = insertRevision(db, data, json, owner);
  if (updated === null) {
    // Resolve concurrent writes and retries against the same locked snapshot.
    const rows = db.prepare(latest).all(0, owner, key);
    const head = rows[0];
    const stored = head && joinParts(rows);
    if (head && head.version === next && head.mutation === mutation && stored === json) {
      return reply({scope, key, version:next, updated:head.updated, mutation, value});
    }
    return reply({scope, key, version:head?.version ?? 0, updated:head?.updated ?? null,
      mutation:head?.mutation ?? null, value:stored ? JSON.parse(stored) : null,
      error:'服务器记录已变化，请先核对两份记录。'}, 409);
  }

  return reply({scope, key, version:next, updated, mutation, value});
}

export async function workspace(req, db, owner = legacyOwner) {
  try {
    const q = new URL(req.url).searchParams;
    const {scope} = db.prepare('SELECT scope FROM lab_workspace_meta WHERE owner=?').get(owner);
    const moved = () => fail('当前数据库已切换，请重新打开页面。',403);
    if (q.has('scope') && q.get('scope') !== scope) return moved();
    if (req.method === 'GET') return transaction(db, false, () => read(db, scope, q, owner));
    if (req.method !== 'POST') return fail('不支持此方法。', 405);
    if (!acceptsJson(req, 'sync')) return fail('不接受该同步请求。', 403);

    const tooLarge = () => fail('单份记录超过 8 MiB，请先导出备份并减小体积。', 413);
    if (Number(req.headers.get('content-length')) > maxBytes + 4096) return tooLarge();
    const data = await req.json().catch(() => null);
    if (!obj(data)) return fail('同步数据格式无效。');
    if (data.scope !== undefined && data.scope !== scope) return moved();
    const {key, version, value, mutation} = data;
    if (!isKey(key) || !int(version, 0, Number.MAX_SAFE_INTEGER - 1) ||
        !str(mutation) || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(mutation)) {
      return fail('请核对同步标识或版本。');
    }
    if (!valid(key, value)) return fail('记录结构不完整，请核对后重试。');
    const json = JSON.stringify(value);
    if (Buffer.byteLength(json) > maxBytes) return tooLarge();
    return transaction(db, true, () => isActive(db,owner)?save(db, scope, data, json, owner):fail('实验不可编辑，请在工作台恢复后再试。',423));
  } catch {
    return fail('同步暂时不可用，请稍后重试。', 503);
  }
}
