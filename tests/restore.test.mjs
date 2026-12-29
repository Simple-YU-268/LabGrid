import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { openDatabase } from '../server/db.mjs';
import { workspace } from '../server/workspace.mjs';
import { importBackup } from '../server/restore.mjs';

const when = '2026-12-31T09:00';
const guide = {ver:1,id:'demo',owner:'实验员',plan:when,pos:0,n:2,rep:1,groups:['A','B'],
  dates:{},checks:{},samples:{'24-A1':{status:'taken',time:when}},log:[{recorded:when,text:'日志',who:'乙'}]};
const draft = {title:'示例流程',id:'test',revision:1,t0:when,nodes:[
  {key:'step',kind:0,name:'任务',details:'备注',count:1,gap:60,len:5,mode:'relative',
    offset:0,fixed:when,base:'',alerts:[15,0]}
]};
const docs = {guide,draft,templates:[draft],trial:{doc:draft,at:5,seen:[],results:{'step-0':'完成'}}};
const dbFor = t => {
  const db = openDatabase(':memory:');
  t.after(()=>db.close());
  return db;
};
const url = 'https://example.invalid/api/';
const get = async (db, q='') => (await workspace(new Request(url+'workspace'+q),db)).json();
const load = async (db, body, status=200, headers={}) => {
  const req = new Request(url+'import',{method:'POST',headers:{
    'Content-Type':'application/json','X-Lab-Action':'import',...headers
  },body:JSON.stringify(body)});
  const res = await importBackup(req,db);
  assert.equal(res.status,status);
  assert.match(res.headers.get('cache-control'),/no-store/);
  return res.json();
};
const current = async (db,changes) => {
  const {scope,versions} = await get(db);
  return {scope,versions,docs:changes};
};

test('restore v4 export and partial snapshots, retain history and preserve private settings',async t=>{
  const db = dbFor(t);
  db.prepare('INSERT INTO lab_timers(id,owner,label,duration,started) VALUES(?,?,?,?,?)')
    .run(randomUUID(),'owner','倒计时',120000,Date.now());
  db.exec("CREATE TABLE untouched(setting TEXT); INSERT INTO untouched VALUES('session'),('subscription')");
  const timers = db.prepare('SELECT * FROM lab_timers').all();
  const settings = db.prepare('SELECT * FROM untouched').all();
  const first = await load(db, await current(db,docs));
  assert.deepEqual(first,{ok:true,keys:['guide','draft','templates','trial']});
  assert.deepEqual((await get(db)).docs,docs);
  const next = {...draft,title:'新版本'};
  const partial = await current(db,{guide:null,draft:next,templates:[]});
  const result = await load(db,partial);
  assert.deepEqual(result,{ok:true,keys:['draft','templates']});
  const after = await get(db);
  assert.deepEqual(after.versions,{guide:1,draft:2,templates:2,trial:1});
  assert.deepEqual(after.docs,{...docs,draft:next,templates:[]});
  assert.deepEqual((await get(db,'?history=draft&version=1')).value,draft);
  assert.deepEqual(db.prepare('SELECT * FROM lab_timers').all(),timers);
  assert.deepEqual(db.prepare('SELECT * FROM untouched').all(),settings);
  assert.equal(after.scope,partial.scope);
});

test('invalid data, foreign scopes, unexpected fields and empty backups make no changes',async t=>{
  const db=dbFor(t);
  const body=await current(db,docs);
  await load(db,body,403,{'x-lab-action':'sync'});
  await load(db,body,403,{'sec-fetch-site':'cross-site'});
  await load(db,{...body,scope:'unrelated'},403);
  for(const bad of [
    null,{}, {...body,versions:{}}, {...body,versions:{...body.versions,trial:-1}},
    {...body,docs:{}}, {...body,docs:{guide:null}}, {...body,docs:[]},
    {...body,docs:{...docs,timers:[]}}, {...body,docs:{...docs,trial:{doc:draft}}},
    {...body,docs:{...docs,templates:[{...draft,nodes:[{...draft.nodes[0],mode:'after',base:'missing'}]}]}},
    {...body,docs:{draft:{...draft,t0:'2027-02-31T09:00'}}},
    {...body,docs:{draft:{...draft,t0:'2100-12-31T23:59'}}},
    {...body,docs:{...docs,guide:{...guide,samples:{'invalid':{}}}}}
  ]) await load(db,bad,400);
  assert.deepEqual((await get(db)).docs,{});
});

test('late version conflicts roll back earlier inserts, history pruning and calendar triggers',async t=>{
  const db=dbFor(t);
  db.exec(`CREATE TABLE counters(n INTEGER);
    INSERT INTO counters VALUES (0);
    CREATE TRIGGER watch_revisions AFTER INSERT ON lab_revisions
    BEGIN UPDATE counters SET n=n+1; END;`);
  for(let i=0;i<12;i++)await load(db,await current(db,{guide:{...guide,pos:i}}));
  const first = await current(db,docs);
  await load(db,await current(db,{trial:docs.trial}));
  const before = await get(db);
  await load(db,first,409);
  assert.deepEqual(await get(db),before);
  assert.equal((await get(db,'?history=guide&version=1')).value.pos,0);
  assert.equal(db.prepare('SELECT n FROM counters').get().n,13);
  assert.equal(db.isTransaction,false);
  // A stale version that isn't in the supplied documents cannot block a restore.
  await load(db,{...first,docs:{guide}});
  assert.equal((await get(db)).versions.guide,13);
});

test('mid-restore SQLite error leaves every old document and its revision intact',async t=>{
  const db=dbFor(t);
  await load(db,await current(db,docs));
  const before = await get(db);
  db.exec(`CREATE TEMP TRIGGER fail_insert BEFORE INSERT ON lab_revision_parts
    WHEN NEW.kind='templates' BEGIN SELECT RAISE(ABORT,'synthetic insert error'); END;`);
  await load(db,await current(db,{...docs,draft:{...draft,title:'new'}}),503);
  assert.deepEqual(await get(db),before);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  assert.equal(db.isTransaction,false);
});
