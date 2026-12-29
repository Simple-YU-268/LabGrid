import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {readdirSync,writeFileSync,rmSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {fixture,timer,device,draft} from './lab-fixture.mjs';

const plan='2027-01-02T10:00';
const workflow={...draft('source'),nodes:[
  {key:'task',name:'Review',details:'',kind:1,count:2,gap:20,len:5,mode:'relative',offset:0,base:'',fixed:plan,alerts:[10]}]};
const save=(key,value,version=0)=>({key,value,version,mutation:randomUUID()});
async function setup(t){
  const f=fixture(t),user=await f.login();
  const post=(body,status)=>f.api(user,'experiments',body,status);
  const runs=async()=>(await f.api(user,'experiments')).runs;
  const create=async(name,extra={})=>({...user,run:(await post({action:'create',project:'Team',name,plan,...extra})).id});
  const get=async u=>(await runs()).find(x=>x.id===u.run);
  const action=async(u,action,params={},status)=>post({id:u.run,version:(await get(u)).version,action,...params},status);
  return {f,user,post,runs,create,get,action};
}

test('a new blank document can be saved as a template and reused independently',async t=>{
  const {f,post,create,get}=await setup(t);
  const a=await create('资料整理',{blankDraft:true});
  const doc=(await f.api(a,'workspace')).docs.draft;
  assert.equal(doc.title,'资料整理');
  assert.deepEqual(doc.nodes,[]);
  await f.api(a,'workspace',save('templates',[{...doc,title:'归档模板'}]));
  const {library,libraryVersion}=await get(a);
  assert.deepEqual(library,['归档模板']);
  const source={source:a.run,template:0,sourceVersion:libraryVersion};
  await post({action:'create',name:'冲突',blankDraft:true,...source},400);
  const b=await create('资料复核',source);
  const copy=(await f.api(b,'workspace')).docs.draft;
  assert.notEqual(copy.id,doc.id);
  assert.equal(copy.title,'归档模板');
  assert.deepEqual((await f.api(a,'workspace')).docs.draft,doc);
});

test('simultaneous workspaces, isolated versions, quick notes, clean copies and templates',async t=>{
  const {f,user,post,create,get,action}=await setup(t);
  const a=await create('alpha'),b=await create('beta');
  const wa=await f.api(a,'workspace'),wb=await f.api(b,'workspace');
  assert.equal(new Set([wa.scope,wb.scope,user.scope]).size,3);
  assert.notEqual(wa.docs.guide.id,wb.docs.guide.id);
  await f.api(b,'workspace',{...save('draft',workflow),scope:wa.scope},403);
  await f.api(a,'workspace',save('draft',workflow));
  await f.api(a,'workspace',save('templates',[workflow]));
  await action(a,'note',{text:'only A',docsVersion:1});
  await action(a,'note',{text:'stale',docsVersion:1},409);
  await post({id:a.run,action:'edit',version:1,name:'stale'},409);
  assert.equal((await f.api(a,'workspace')).docs.guide.log[0].text,'only A');
  assert.deepEqual((await f.api(b,'workspace')).docs.guide.log,[]);
  assert.deepEqual((await f.api(user,'workspace')).docs,{});
  assert.equal((await f.api(a,'workspace?history=guide&version=1')).value.log.length,0);
  await f.api(b,'workspace?history=guide&version=2',undefined,404);
  await f.api(b,'import',{scope:wa.scope,versions:wb.versions,docs:{draft:workflow}},403);
  const step=(await get(a)).items.find(x=>x.group==='步骤');
  await action(a,'mark',{key:step.key,done:true,draftVersion:1});
  assert((await get(a)).items.find(x=>x.key===step.key).done);
  for(const extra of [{source:a.run},{source:a.run,template:0}]){
    const c=await create('copy',extra);
    const copy=(await f.api(c,'workspace')).docs;
    assert.equal(copy.draft.t0,plan);
    assert.notEqual(copy.draft.id,workflow.id);
    assert.equal(copy.guide.log.length,0);
    assert.deepEqual(copy.guide.samples,{});
    assert(!(await get(c)).items.some(i=>i.done));
  }
  await f.lab.close();f.start();
  assert.equal((await get(a)).notes,1);
  assert.equal((await f.api(a,'workspace')).scope,wa.scope);
});

test('same labels in parallel, pause respects manual pauses, state and recycling are reversible',async t=>{
  const {f,user,create,action,get}=await setup(t);
  const a=await create('alpha'),b=await create('beta');
  const x=timer(),y=timer(),z={...timer(),label:'manual'};
  await f.api(a,'timers',x);await f.api(b,'timers',y);await f.api(a,'timers',z);
  await f.api(a,'timers',{action:'pause',id:z.id,version:1});
  const all=async()=>(await f.api(user,'timers?all=1')).list;
  assert.equal((await all()).length,3);
  await action(a,'archived',{},409);
  await action(a,'trash',{},409);
  await action(a,'paused');
  assert((await all()).filter(v=>v.paused).length===2);
  assert.equal((await f.api(b,'timers')).list[0].paused,null);
  await f.api(a,'workspace',save('draft',workflow),423);
  await f.api(a,'timers',timer(),409);
  await action(a,'active');
  assert.equal((await all()).find(v=>v.paused).id,z.id);
  for(const row of (await all()).filter(v=>v.experiment===a.run)){
    await f.api(user,'timers?all=1',{experiment:a.run,id:row.id,version:row.version,action:'stop'});
  }
  await action(a,'finished');
  await action(a,'archived');
  const data=await f.api(a,'workspace');
  await f.api(a,'import',{scope:data.scope,versions:data.versions,docs:{draft:workflow}},423);
  await action(a,'trash');
  await f.api(a,'workspace',undefined,404);
  await action(a,'restore');
  assert.equal((await get(a)).state,'archived');
  assert.deepEqual(await f.api(a,'workspace'),data);
  await action(a,'active',{},400);
  await action(a,'active',{reason:'继续记录'});
  assert.equal((await f.api(a,'timers')).recent.length,2);
  assert.equal((await all()).length,1);
});

test('experiment identifiers never grant a second account access, even to feeds and timers',async t=>{
  const {f,user,create}=await setup(t);
  const a=await create('secret');
  const {generated}=await f.api(user,'accounts',{action:'create',username:'other'});
  const other=await f.login('other',generated),foreign={...other,run:a.run};
  await f.api(foreign,'workspace',undefined,404);
  await f.api(foreign,'timers',timer(),404);
  await f.api(other,'timers?all=1',{...timer(),experiment:a.run},404);
  await f.api(other,'experiments',{action:'create',name:'copy',source:a.run},404);
  await f.api(other,'experiments',{action:'trash',id:a.run,version:1},404);
  await f.api(other,'calendar',{...await f.api(other,'calendar'),action:'enable',experiment:a.run},400);
  assert(!(await f.api(other,'experiments')).runs.some(x=>x.id===a.run));
  const d=device();await f.api(other,'push',device());await f.api(user,'push',d);
  const job=timer();await f.api(a,'timers',job);
  f.lab.db.exec('UPDATE push_devices SET registered=registered-120000');
  f.lab.db.prepare('UPDATE lab_timers SET started=started-61000 WHERE id=?').run(job.id);
  await f.lab.push.tick();
  assert.deepEqual(f.deliveries,[d.subscription.endpoint]);
});

test('aggregate iCal separates identical workflows, filters by experiment and updates on pause',async t=>{
  const {f,user,create,action}=await setup(t);
  const a=await create('alpha'),b=await create('beta');
  for(const u of [a,b])await f.api(u,'workspace',save('draft',workflow));
  const settings=await f.api(user,'calendar');
  const feed=await f.api(user,'calendar',{...settings,action:'enable',includeDraft:true,showNames:false,experiment:null});
  const read=async()=>await (await f.raw(null,feed.url)).text();
  const all=await read();
  assert.doesNotMatch(all,/alpha|beta|Review/);
  assert.equal(new Set(all.match(/^UID:.+$/gm)).size,4);
  await f.api(user,'calendar',{...feed,action:'save',experiment:a.run,showNames:true});
  assert.match(await read(),/alpha/);assert.doesNotMatch(await read(),/beta/);
  await action(a,'paused');
  assert.doesNotMatch(await read(),/BEGIN:VEVENT/);
  await action(a,'active');
  assert.equal((await read()).match(/BEGIN:VEVENT/g).length,2);
});

test('5.2 backup before migration preserves every account, token, history and running clock',async t=>{
  const f=fixture(t),admin=await f.login();
  const {generated}=await f.api(admin,'accounts',{action:'create',username:'old'});
  const member=await f.login('old',generated);
  const snapshots=[];
  for(const u of [admin,member]){
    await f.api(u,'workspace',save('draft',workflow));
    await f.api(u,'workspace',save('draft',draft('version 2'),1));
    const clock=(await f.api(u,'timers',timer())).list[0];
    const url=await f.enable(u);
    snapshots.push({u,clock,url,text:await (await f.raw(null,url)).text()});
  }
  // Remove only 5.3 additions to reproduce the 5.2 schema.
  f.lab.db.exec(`DROP TRIGGER calendar_documents;DROP TRIGGER calendar_timer_INSERT;
    DROP TRIGGER calendar_timer_UPDATE;DROP TRIGGER calendar_timer_DELETE;
    DROP TRIGGER initial_experiment;
    DROP TABLE lab_held_timers;DROP TABLE lab_task_marks;DROP TABLE lab_experiments;
    ALTER TABLE lab_calendar DROP COLUMN experiment;`);
  await f.lab.close();
  const backups=join(f.dir,'backups');writeFileSync(backups,'blocked');
  assert.throws(f.start);rmSync(backups);f.start();
  const files=readdirSync(backups);
  assert.equal(files.length,1);assert.match(files[0],/^pre-experiments-/);
  const copy=new DatabaseSync(join(backups,files[0]),{readOnly:true});
  try{
    assert.equal(copy.prepare('SELECT count(*) n FROM lab_users').get().n,2);
    assert.equal(copy.prepare("SELECT name FROM sqlite_master WHERE name='lab_experiments'").get(),undefined);
    assert.equal(copy.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
  }finally{copy.close()}
  for(const {u,clock,url,text} of snapshots){
    const data=await f.api(u,'workspace');
    assert.equal(data.scope,u.scope);assert.equal(data.versions.draft,2);
    assert.deepEqual((await f.api(u,'workspace?history=draft&version=1')).value,workflow);
    assert.deepEqual((await f.api(u,'timers')).list,[clock]);
    await f.api(u,'experiments',{action:'create',name:'new'});
    const subscription=await f.api(u,'calendar');
    assert.equal(subscription.experiment,data.experiment.id);
    assert.equal(subscription.url,url);
    assert.equal(await (await f.raw(null,url)).text(),text);
  }
  await f.lab.close();f.start();
  assert.deepEqual(readdirSync(backups),files);
});
