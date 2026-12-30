import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {readdirSync} from 'node:fs';
import {join} from 'node:path';
import {fixture} from './lab-fixture.mjs';

const t0='2028-01-02T09:00';
const root={key:'a',name:'核对编号',kind:1,mode:'relative',base:'',offset:0,fixed:t0,count:1,len:20,gap:60,alerts:[15,0],details:''};
const draft={id:'sample',revision:1,title:'复核',t0,nodes:[
 root,{...root,key:'b',name:'整理表格',mode:'after',base:'a',len:15},
 {...root,key:'c',name:'项目会议',mode:'fixed',fixed:'2028-01-02T10:00'}
]};
const time=min=>Date.parse(t0+':00+08:00')+min*60000;
const at=(run,step)=>run.items.find(i=>i.step===step);
const write=(version=0)=>({key:'draft',value:draft,version,mutation:randomUUID()});
async function setup(t){
 const f=fixture(t),u=await f.login();
 const api=(...args)=>f.api(u,...args);
 const post=(b,status)=>api('experiments',b,status);
 const read=async()=> (await api('experiments')).runs.find(r=>r.id==='owner');
 await api('workspace',write());
 const run=await read(),{id,version,draftVersion}=run;
 const base={id,version,draftVersion,key:at(run,'a').key,start:time(30),mode:'avoid'};
 const preview=(extra={},status)=>post({...base,...extra,action:'previewShift'},status);
 const apply=(token,extra={},status)=>post({...base,...extra,action:'applyShift',token},status);
 const undo=async(status)=>post({id,action:'undoShift',version:(await read()).version,draftVersion},status);
 return {f,u,run,base,api,post,read,preview,apply,undo}
}

test('schedule preview, apply, restart and undo keep calendar UIDs, drafts and measurements independent',async t=>{
 const {f,api,read,run,preview,apply,undo}=await setup(t);
 assert.equal(at(run,'c').fixed,true);
 assert.equal(run.canUndoShift,false);
 const url=(await api('calendar',{...await api('calendar'),action:'enable',includeDraft:true,showNames:true})).url;
 const feed=async()=> (await f.raw(null,url)).text();
 const initial=await feed();
 const before=await api('datasets?source=owner');
 const p=await preview();
 assert.deepEqual(p.changes.map(r=>r.to).sort(),[time(30),time(80)]);
 assert.equal(p.alertCount,4);
 assert.equal((await read()).version,run.version);
 assert.equal(await feed(),initial);
 await apply(p.token,{changes:[],actor:'unknown'});
 const moved=await read();
 assert.equal(moved.canUndoShift,true);
 assert.equal(at(moved,'a').start,time(30));
 assert.equal(at(moved,'b').start,time(80));
 assert.equal(at(moved,'c').start,time(60));
 assert.equal(at(moved,'b').revision,0);
 assert.equal((await api('experiments?records=owner')).history.length,0);
 assert.deepEqual(await api('datasets?source=owner'),before);
 assert.deepEqual((await api('workspace')).docs.draft,draft);
 assert.equal(at(await api('field?id=owner'),'b').start,time(80));
 const updated=await feed();
 assert.match(updated,/DTSTART:20280102T022000Z/);
 assert.deepEqual(updated.match(/^UID:.+/gm).sort(),initial.match(/^UID:.+/gm).sort());
 await f.lab.close();f.start();
 assert.equal(at(await read(),'b').start,time(80));
 await undo();
 assert.equal((await read()).canUndoShift,false);
 assert.deepEqual((await read()).items,run.items);
 assert.match(await feed(),/DTSTART:20280102T012000Z/);
 await undo(409)
});

test('preview locks account and versions, and refuses stale cross-experiment plans',async t=>{
 const {f,base,api,post,preview,apply,run,read}=await setup(t);
 const p=await preview();
 const {generated}=await api('accounts',{action:'create',username:'guest'});
 const guest=await f.login('guest',generated);
 await f.api(guest,'experiments',{...base,action:'previewShift'},404);
 await f.api(guest,'experiments',{...base,action:'applyShift',token:p.token},404);
 await preview({draftVersion:0},409);
 await preview({start:time(0)},400);
 await preview({start:time(10)+1},400);
 await preview({mode:'unsafe'},400);
 await preview({key:at(run,'c').key,start:time(90)},400);
 await apply('wrong',{},409);
 await apply(p.token,{mode:'single'},409);
 await post({action:'create',name:'同账号实验',plan:'2028-01-02T10:25',customOnly:true,workflow:{nodes:[root]}});
 await apply(p.token,{},409);
 assert.deepEqual((await read()).items,run.items);
 const next=await preview();
 assert.equal(next.changes.find(c=>c.key===at(run,'b').key).to,time(105));
 await apply(next.token);
 await apply(next.token,{},409);
 await api('workspace',write(1));
 assert.equal((await read()).canUndoShift,false)
});

test('undo preserves completed records, and later writes inherit effective execution dates',async t=>{
 const {base,post,preview,apply,api,read,undo}=await setup(t);
 const record={action:'record',status:'open',note:'原始备注',flagged:false,values:{},key:base.key,id:base.id,
  draftVersion:base.draftVersion,base:0,version:base.version};
 await post(record);
 const version=(await read()).version;
 const p=await preview({version});
 await apply(p.token,{version});
 await post({...record,version,base:1,defer:null},409);
 await post({...record,status:'done',base:1,version:version+1});
 await undo();
 const restored=await read();
 assert.equal(at(restored,'a').done,true);
 assert.equal(at(restored,'a').start,time(30));
 assert.equal(at(restored,'b').start,time(20));
 const {history}=await api('experiments?records=owner');
 assert.equal(history.length,2);
 assert.equal(history[0].planned,time(0));
 assert.equal(history[0].deferred,time(30));
 assert.equal(history[0].note,'原始备注');
 await preview({version:restored.version},409);
 const {id}=await post({action:'create',again:true,name:'副本',source:'owner',sourceVersion:1,plan:t0});
 const copy=(await api('experiments')).runs.find(x=>x.id===id);
 assert.equal(at(copy,'a').start,time(0));
 assert.equal(copy.canUndoShift,false)
});

test('single shift and undo restore the prior explicit per-round delay',async t=>{
 const {base,post,preview,apply,read,undo}=await setup(t);
 await post({...base,action:'record',status:'open',note:'',flagged:false,values:{},defer:'2028-01-02T09:05'});
 const args={mode:'single',version:(await read()).version};
 const p=await preview(args);
 assert.equal(p.changes.length,1);
 assert.ok(p.warnings.length);
 await apply(p.token,args);
 assert.equal(at(await read(),'a').start,time(30));
 assert.equal(at(await read(),'b').start,time(20));
 await undo();
 assert.equal(at(await read(),'a').start,time(5))
});

test('5.9.1 upgrade snapshots the original database before creating the schedule journal',async t=>{
 const {f}=await setup(t);
 f.lab.db.exec('DROP TABLE lab_schedule_changes');
 await f.lab.close();f.start();
 const path=join(f.dir,'backups'),files=readdirSync(path);
 assert.equal(files.length,1);assert.match(files[0],/^pre-5\.9\.2-/);
 const db=new DatabaseSync(join(path,files[0]),{readOnly:true});
 try{
  assert.equal(db.prepare("SELECT version FROM lab_revisions WHERE kind='draft'").get().version,1);
  assert.equal(db.prepare("SELECT name FROM sqlite_master WHERE name='lab_schedule_changes'").get(),undefined)
 }finally{db.close()}
 await f.lab.close();f.start();assert.deepEqual(readdirSync(path),files)
});
