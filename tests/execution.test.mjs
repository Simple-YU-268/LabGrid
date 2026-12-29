import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readdirSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {fixture,draft,timer} from './lab-fixture.mjs';

const t0='2028-01-01T08:00';
const fields=[
  {id:'n',label:'读数',type:'number',unit:'mm',precision:2,min:0,max:10,required:true},
  {id:'c',label:'颜色',type:'choice',options:['A','B'],required:false},
  {id:'m',label:'类别',type:'multi',options:['X','Y'],required:false},
  {id:'a',label:'确认',type:'check',required:true},
  {id:'t',label:'登记',type:'time',required:false},
  {id:'b',label:'表格',type:'table',options:['ID','内容'],required:false},
  {id:'x',label:'说明',type:'text',required:false},
  {id:'z',label:'备注',type:'memo',required:false}
];
const answers={n:'0.20',c:'B',m:['X','Y'],a:true,t:t0,b:[['1','记录']],x:'<text>',z:'private'};
const workflow={...draft('demo'),t0,nodes:[
  {key:'step',name:'记录',kind:1,details:'说明',mode:'relative',base:'',offset:0,fixed:t0,
    count:2,len:15,gap:60,alerts:[15],recordFields:fields}
]};
const save=(value,version=0,key='draft')=>({key,value,version,mutation:randomUUID()});
async function setup(t){
  const f=fixture(t),u=await f.login();
  const api=(path,data,status)=>f.api(u,path,data,status);
  await api('workspace',save(workflow));
  const overview=async()=> (await api('experiments')).runs.find(x=>x.id==='owner');
  const [a,b]=(await overview()).items;
  const request={id:'owner',key:a.key,action:'record',status:'done',flagged:true,note:'secret',values:answers,draftVersion:1};
  const send=async(data={},status)=>api('experiments',{...request,version:(await overview()).version,...data},status);
  const history=(key=a.key)=>api('experiments?records=owner&task='+encodeURIComponent(key));
  return {f,u,api,overview,a,b,send,history,request};
}

test('field validation on both document and answers, partial save, legacy mark cannot bypass required inputs',async t=>{
  const {api,send,history,overview}=await setup(t);
  for(const bad of [{id:'c'},{precision:12},{min:12},{type:'other'},{label:''}]){
    const doc=structuredClone(workflow);
    Object.assign(doc.nodes[0].recordFields[0],bad);
    await api('workspace',save(doc,1),400);
  }
  for(const bad of [{n:''},{n:'11'},{n:'3.004'},{n:'NaN'},{x:20},{a:false},{c:'C'},{m:['X','X']},{y:1},{b:[['wrong']]},{t:'2029-02-29T08:00'}])
    await send({values:{...answers,...bad}},400);
  await send({action:'mark',done:true},400);
  assert.equal((await history()).history.length,0);
  await send({status:'open',values:{}});
  assert.equal((await overview()).items[0].done,false);
  await send();
  assert.deepEqual((await history()).history[0].values,answers);
});

test('immutable versions survive restart and rollback, with revision conflict protection',async t=>{
  const {f,api,send,history,overview,a,b}=await setup(t);
  const before=await overview();
  await send();
  await send({version:before.version},409);
  await send({note:'change'},400);
  await send({reason:'revise',values:{...answers,n:'5.3'}});
  await send({action:'restoreRecord',target:1,reason:'original'});
  await f.lab.close();f.start();
  const {history:h}=await history();
  assert.deepEqual(h.map(r=>r.version),[3,2,1]);
  assert.deepEqual(h.map(r=>r.values.n),['0.20','5.3','0.20']);
  assert.equal(h[0].actor,'owner');
  assert.match(h[0].reason,/original/);
  assert.equal((await history(b.key)).history.length,0);
  const result=await overview();
  assert(result.items[0].done&&result.items[0].flagged&&!result.items[1].done);
  assert(!JSON.stringify(result).includes('secret'));
  const updated=structuredClone(workflow);
  updated.nodes[0].recordFields[0].unit='cm';
  await api('workspace',save(updated,1));
  await send({reason:'stale'},409);
  await send({draftVersion:2,action:'restoreRecord',target:2,reason:'different fields'},409);
  await api('workspace',save({...updated,nodes:[]},2));
  await send({draftVersion:3,key:a.key},409);
  assert.equal((await history()).history.length,3);
});

test('one-round deferral and skip change the subscribed timeline, no form data or stale alarms leak',async t=>{
  const {f,api,send,overview,a,b}=await setup(t);
  const url=(await api('calendar',{...await api('calendar'),action:'enable',includeDraft:true,showNames:true})).url;
  const feed=async()=> (await f.raw(null,url)).text();
  const original=await feed();
  await send({status:'open',defer:t0},400);
  await send({status:'open',defer:'2028-01-01T11:00'});
  const rows=(await overview()).items;
  assert.equal(rows[0].key,b.key);
  assert.equal(rows[0].start,b.start);
  assert.equal(rows[1].start,a.start+10800000);
  assert.equal(rows[1].end,a.end+10800000);
  const moved=await feed();
  assert.match(moved,/DTSTART:20280101T030000Z/);
  assert.doesNotMatch(moved,/secret|private|读数/);
  assert.deepEqual(moved.match(/^UID:.+/gm).sort(),original.match(/^UID:.+/gm).sort());
  await send({status:'skip'},400);
  await send({status:'skip',reason:'取消'});
  assert.equal((await feed()).match(/BEGIN:VEVENT/g).length,1);
  await send({key:b.key});
  assert.doesNotMatch(await feed(),/BEGIN:VALARM/);
});

test('template copies carry definitions only, other accounts cannot read or edit snapshots',async t=>{
  const {f,api,send,request}=await setup(t);
  await send();
  await api('workspace',save([workflow],0,'templates'));
  for(const extra of [{},{template:0}]){
    const {id}=await api('experiments',{action:'create',source:'owner',name:'copy',...extra});
    const copy=(await api('experiments')).runs.find(x=>x.id===id);
    assert(copy.items.filter(i=>i.step).every(i=>!i.done&&!i.flagged&&i.fieldCount===8));
    assert.equal((await api('experiments?records='+id)).history.length,0);
  }
  const guest=await api('accounts',{action:'create',username:'guest'});
  const user=await f.login('guest',guest.generated);
  await f.api(user,'experiments?records=owner',undefined,404);
  await f.api(user,'experiments',{...request,version:2},404);
});

test('lock, restore with reason and paginated activity journal',async t=>{
  const {api,send,history,overview}=await setup(t);
  const state=async(action,reason,status)=>api('experiments',{action,id:'owner',reason,version:(await overview()).version},status);
  for(let i=0;i<12;i++)await send({status:'open',note:String(i)});
  const page=await history();
  assert(page.more&&page.history.length===10);
  const rest=await api('experiments?records=owner&before='+page.history.at(-1).id);
  assert.deepEqual(rest.history.map(r=>r.note),['1','0']);
  await state('finished');
  await send({},409);
  await state('active','',400);
  await state('active','复核');
  assert.equal((await api('experiments?records=owner')).history[0].reason,'复核');
  await state('trash');
  await api('experiments?records=owner',undefined,404);
  await state('restore');
  assert.equal((await history()).history[0].version,12);
});

test('v5.4 layout requires a verified snapshot, preserves documents, timer, marks and feed, runs only once',async t=>{
  const {f,api,a,send,history,overview}=await setup(t);
  const task=timer();
  await api('timers',task);
  const url=await f.enable(await f.login());
  const before=await api('workspace');
  await f.lab.close();
  const db=new DatabaseSync(f.options.filename);
  db.exec('DROP TABLE lab_execution');
  db.prepare('INSERT INTO lab_task_marks VALUES(?,?,?)').run('owner',a.key,1234);
  db.close();
  const folder=join(f.dir,'backups');
  writeFileSync(folder,'blocked');assert.throws(f.start);rmSync(folder);
  f.start();
  const files=readdirSync(folder);
  assert.equal(files.length,1);assert.match(files[0],/^pre-5.5-/);
  const snapshot=new DatabaseSync(join(folder,files[0]),{readOnly:true});
  assert.equal(snapshot.prepare("SELECT count(*) n FROM sqlite_master WHERE name='lab_execution'").get().n,0);
  assert.equal(snapshot.prepare('SELECT completed FROM lab_task_marks').get().completed,1234);
  snapshot.close();
  assert.deepEqual(await api('workspace'),before);
  assert.equal((await api('calendar')).url,url);
  assert.equal((await api('timers')).list[0].id,task.id);
  assert((await overview()).items.find(i=>i.key===a.key).done);
  await send({reason:'补录'});
  assert.equal((await history()).history[1].stamp,1234);
  await f.lab.close();f.start();
  assert.deepEqual(readdirSync(folder),files);
});

test('data center projects the latest structured revision once, without editing raw records',async t=>{
 const {api,send,f}=await setup(t);
 await send();
 await send({values:{...answers,n:'0.00'},reason:'correct'});
 const read=()=>api('datasets?source=owner');
 const {columns,rows,source}=await read();
 assert.ok(source);assert.equal(rows.length,1);
 const n=columns.findIndex(c=>c.name==='读数');
 assert.equal(columns[n].unit,'mm');assert.equal(rows[0][n],'0.00');
 assert.ok(rows[0].includes('v2'));
 const {generated}=await api('accounts',{action:'create',username:'reader'});
 const v=await f.login('reader',generated);
 assert.deepEqual((await f.api(v,'datasets?source=owner')).rows,[]);
 await api('datasets',{action:'create',name:'copy',version:0,description:'',links:['owner'],columns,rows});
 assert.deepEqual((await read()).rows,rows);
 assert.equal((await api('experiments?records=owner')).history.length,2)
});
