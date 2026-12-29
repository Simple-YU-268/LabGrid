import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openDatabase } from '../server/db.mjs';
import { readDoc, workspace } from '../server/workspace.mjs';
import { timers } from '../server/timers.mjs';

const init = t => {
  const db = openDatabase(':memory:');
  t.after(() => { if (db.isOpen) db.close(); });
  return db;
};
const temporaryDatabase = t => {
  const dir = mkdtempSync(join(tmpdir(),'lab-notes-data-'));
  const connections = [];
  t.after(() => {
    // Windows locks the database until every connection has closed.
    for (const db of connections) if (db.isOpen) db.close();
    rmSync(dir, { recursive:true, force:true });
  });
  return () => {
    const db = openDatabase(join(dir, 'test.sqlite'));
    connections.push(db);
    return db;
  };
};
const call = async (db, handler, query = '', status = 200, extra = {}) => {
  const read = typeof query === 'string';
  const request = new Request('https://example.invalid/api/' +
    (handler === workspace ? 'workspace' : 'timers') + (read ? query : ''), {
    headers: { 'content-type':'application/json', 'x-lab-action':handler === workspace ? 'sync' : 'timer', ...extra },
    method:read ? 'GET' : 'POST',
    body:read ? undefined : JSON.stringify(query)
  });
  const response = await handler(request, db);
  assert.equal(response.status,status);
  assert.match(response.headers.get('cache-control'),/no-store/);
  return response.json();
};
const doc = (key, value, version = 0) => ({key, version, value, mutation:randomUUID()});
const start = (label='倒计时', duration=30000) => ({id:randomUUID(), label, duration, action:'start'});
const stamp = '2026-12-31T23:59';
const guide = {ver:1, id:'demo', owner:'测试员', plan:stamp, groups:['甲','乙'], n:2, rep:2, pos:0,
  checks:{}, dates:{}, samples:{'24-A1':{status:'taken',time:stamp}}, log:[{who:'甲',recorded:stamp,text:'测试'}]};
const draft = {id:'workflow', title:'日程', revision:1, t0:stamp, nodes:[
  {key:'one', kind:0, name:'步骤', details:'示例', count:1, gap:60, len:30,
    mode:'relative', offset:0, base:'', fixed:stamp, alerts:[10,0]}
]};

test('workspace documents, scope, incremental reads and database restart', async t => {
  const open = temporaryDatabase(t);
  let db = open();
  const initial = await call(db,workspace);
  assert.deepEqual(initial.docs,{});
  assert.equal(readDoc(db,'guide'),null);
  const docs = {guide, draft, templates:[draft], trial:{doc:draft, seen:[],at:123,results:{one:'完成'}}};
  for(const [key,value] of Object.entries(docs)){
    const post = {...doc(key,value), scope:initial.scope};
    const first = await call(db,workspace,post);
    assert.equal(first.version,1);
    assert.deepEqual(await call(db,workspace,post),first);
    assert.deepEqual((await call(db,workspace,doc(key,value),409)).value,value);
  }
  db.close();
  db = open();
  const result = await call(db,workspace);
  assert.deepEqual(result.docs,docs);
  assert.equal(initial.scope,result.scope);
  assert.deepEqual((await call(db,workspace,'?since=1,0,1,1')).docs,{draft});
  assert.deepEqual(readDoc(db,'guide'),guide);
  assert.deepEqual(readDoc(db,'draft'),draft);
  const other = init(t);
  assert.notEqual((await call(other,workspace)).scope,initial.scope);
  await call(other,workspace,{...doc('guide',guide),scope:initial.scope},403);
  assert.equal(readDoc(other,'guide'),null);
});

test('concurrent edits retain one complete winner, prune history and prevent orphan parts',async t=>{
  const open = temporaryDatabase(t);
  const db = open(), alt = open();
  await call(db,workspace,doc('guide',guide));
  const change = (conn,who)=>workspace(new Request('https://example.invalid/api/workspace',{
    method:'POST', headers:{'x-lab-action':'sync','content-type':'application/json'},
    body:JSON.stringify(doc('guide',{...guide,owner:who},1))
  }),conn);
  const pair=await Promise.all([change(db,'甲'),change(alt,'乙')]);
  assert.deepEqual(pair.map(r=>r.status).sort(),[200,409]);
  const [first,second]=await Promise.all(pair.map(r=>r.json()));
  assert.deepEqual(first.value,second.value);
  for(let version=2;version<15;version++){
    await call(db,workspace,doc('guide',{...guide,owner:'v'+(version+1)},version));
  }
  const {history}=await call(db,workspace,'?history=guide');
  assert.deepEqual(history.map(x=>x.version),Array.from({length:12},(_,i)=>15-i));
  assert.equal((await call(db,workspace,'?history=guide&version=4')).value.owner,'v4');
  await call(db,workspace,'?history=guide&version=3',404);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM lab_revision_parts').get().n,12);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('reject stale mutation reuse, malformed requests, cycles and oversized documents',async t=>{
  const db=init(t);
  const first=doc('draft',draft);
  await call(db,workspace,first);
  await call(db,workspace,{...first,value:{...draft,title:'other'}},409);
  await call(db,workspace,{...first,version:1},409);
  await call(db,workspace,doc('draft',{...draft,nodes:[{...draft.nodes[0],mode:'after',base:'one'}]},1),400);
  await call(db,workspace,doc('guide',{...guide,samples:{'24-A1':{status:'oops'}}}),400);
  await call(db,workspace,doc('draft',draft,1),403,{'x-lab-action':'wrong'});
  await call(db,workspace,doc('draft',draft,1),403,{'sec-fetch-site':'cross-site'});
  await call(db,workspace,'?since=1,0',400);
  await call(db,workspace,doc('guide',{...guide,memo:'a'.repeat(8*1024*1024)}),413);
  assert.deepEqual(readDoc(db,'draft'),draft);
});

test('multipart Unicode storage rolls back all parts on a failed insert',async t=>{
  const db=init(t);
  const text='日程🕰'.repeat(320000);
  const value={...guide,memo:text};
  const insert=doc('guide',value);
  db.exec("CREATE TEMP TRIGGER fail_part BEFORE INSERT ON lab_revision_parts WHEN NEW.part=1 BEGIN SELECT RAISE(ABORT,'synthetic error'); END;");
  await call(db,workspace,insert,503);
  assert.equal(db.isTransaction,false);
  assert.equal(readDoc(db,'guide'),null);
  assert.equal(db.prepare('SELECT count(*) AS n FROM lab_revision_parts').get().n,0);
  db.exec('DROP TRIGGER fail_part');
  await call(db,workspace,insert);
  assert.equal(readDoc(db,'guide').memo,text);
});

test('timer wall clock, version conflicts, frozen pauses, restarts and history',async t=>{
  const open = temporaryDatabase(t);
  const req=start();
  const base=Date.parse('2026-12-01T10:00:00Z');
  let time=base;
  t.mock.method(Date,'now',()=>time);
  let db = open();
  const state = await call(db,timers,req);
  assert.equal(state.list[0].started,base);
  assert.equal(state.now,base);
  time+=3200;
  assert.deepEqual((await call(db,timers,req)).list,state.list);
  await call(db,timers,{...req,label:'changed'},409);
  await call(db,timers,start(),409);
  const update=(action,version,status=200)=>call(db,timers,{action,version,id:req.id},status);
  const pause=await update('pause',1);
  assert.equal(pause.list[0].paused,time);
  await update('resume',1,409);
  db.close();
  time+=45*86400000;
  db = open();
  assert.deepEqual((await call(db,timers)).list,pause.list);
  const resumed=(await update('resume',2)).list[0];
  assert.equal(resumed.paused_total,45*86400000);
  assert.equal(resumed.paused,null);
  time+=1000;
  await update('pause',3);
  time+=11000;
  const stopped=await update('stop',4);
  assert.deepEqual(stopped.list,[]);
  const record=stopped.recent[0];
  assert.equal(record.ended,time);
  assert.equal(record.paused-record.started-record.paused_total,4200);
  await update('stop',4,409);
  await call(db,timers,req,409);
  await call(db,timers,start());
});

test('timer limits and pending timers survive when no clients are connected',async t=>{
  const open = temporaryDatabase(t);
  let db = open();
  const active=start('正计时',0);
  const all=[active,...Array.from({length:11},(_,i)=>start('计时'+i))];
  await call(db,timers,start('无效',1),400);
  await call(db,timers,active,403,{'x-lab-action':'sync'});
  for (const req of all)await call(db,timers,req);
  await call(db,timers,start('第 13 个'),409);
  db.close();
  db = open();
  assert.equal((await call(db,timers)).list.length,12);
  for(const {id} of all)await call(db,timers,{id,action:'stop',version:1});
  const req=start('新计时');
  await call(db,timers,req);
  const recent=(await call(db,timers,{id:req.id,action:'stop',version:1})).recent;
  assert.equal(recent.length,12);
  assert.equal(recent[0].id,req.id);
  assert.equal(db.prepare('SELECT count(*) AS n FROM lab_timers WHERE owner=?').get('owner').n,13);
});
