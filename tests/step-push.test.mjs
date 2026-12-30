import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {readdirSync,rmSync,writeFileSync} from 'node:fs';
import {generateRequestDetails} from 'web-push';
import {device,fixture,timer} from './lab-fixture.mjs';
import {createPush} from '../server/push.mjs';

const minute=60_000;
const start=Date.parse('2028-01-02T16:00:00+08:00');
const time=n=>start+n*minute;
const wall=n=>new Date(time(n)+480*minute).toISOString().slice(0,16);
const node={key:'step',name:'私有步骤',kind:1,details:'私有说明',mode:'relative',base:'',
  offset:0,fixed:wall(0),count:1,gap:60,len:10,alerts:[15,0]};
const draft=nodes=>({title:'私有实验',id:'sample',revision:1,t0:wall(0),nodes});
const stepsOnly={steps:true,timers:false};

async function setup(t,nodes=[node],deliver=()=>{}){
  t.mock.timers.enable({apis:['Date'],now:time(-20)});
  const calls=[];
  const f=fixture(t,{send:async(sub,payload,options)=>{
    const details=generateRequestDetails(sub,payload,options);
    assert.match(details.headers.Authorization,/^vapid /);
    calls.push({endpoint:sub.endpoint,data:JSON.parse(payload),ttl:options.TTL});
    await deliver(calls.length)
  }});
  const u=await f.login();
  const api=(...args)=>f.api(u,...args);
  const save=(nodes,version=0)=>api('workspace',{key:'draft',value:draft(nodes),version,mutation:randomUUID()});
  await save(nodes);
  const read=async()=> (await api('experiments')).runs.find(r=>r.id==='owner');
  const edit=async(body)=>{
    const {id,version,draftVersion,items}=await read();
    return api('experiments',{id,version,draftVersion,key:items?.find(item=>item.step)?.key,...body})
  };
  const record=(status,extra={})=>edit({action:'record',status,values:{},note:'私有记录',flagged:false,reason:'已核对',...extra});
  const enroll=(extra=stepsOnly)=>api('push',{...device(),...extra});
  const resolve=(data,status)=>api('push',{action:'resolve',token:data.token},status);
  async function tick(n){
    const ms=time(n)-Date.now();
    assert(ms>=0);
    t.mock.timers.tick(ms);
    await f.lab.push.tick()
  }
  return {f,u,calls,api,read,save,edit,record,resolve,enroll,tick}
}

test('step and timer choices are independent on each device, opt-in only, and survive restarts',async t=>{
  const {f,api,calls,tick,enroll}=await setup(t);
  const a=device(),b=device(),c=device();
  await api('push',a);
  const endpoint=a.subscription.endpoint;
  assert(!(await api('push',{action:'status',endpoint})).steps);
  for(const channels of [{steps:'true',timers:false},{steps:false,timers:false},{steps:true}])
    await api('push',{action:'channels',endpoint,...channels},400);
  await api('push',{...b,...stepsOnly});
  await api('push',{...c,steps:true,timers:true});
  await api('timers',timer());
  await tick(-19);
  assert.deepEqual(calls.map(c=>c.endpoint).sort(),[endpoint,c.subscription.endpoint].sort());
  await f.lab.close();f.start();
  await tick(-15);
  assert.deepEqual(calls.slice(2).map(c=>c.endpoint).sort(),[b.subscription.endpoint,c.subscription.endpoint].sort());
  await tick(-14);
  await enroll();
  await api('push',{action:'channels',endpoint,steps:true,timers:true});
  await api('push',{action:'channels',endpoint:c.subscription.endpoint,steps:false,timers:true});
  await tick(-13);
  assert.equal(calls.length,4,'no replay on late enrollment or channel changes');
  await tick(0);
  assert.equal(calls.length,7);
  assert(!calls.slice(4).some(call=>call.endpoint===c.subscription.endpoint));
  assert(calls.slice(2).every(c=>c.data.type==='step'&&c.ttl<=300));
});

test('an opaque push locates exactly the third round, without exposing names, or bypassing account checks',async t=>{
  const {f,u,api,read,tick,resolve,record,edit,enroll,calls}=await setup(t,[{...node,count:3}]);
  const member=await api('accounts',{action:'create',username:'alice'});
  const other=await f.login('alice',member.generated);
  await f.api(other,'push',{...device(),...stepsOnly});
  await enroll();
  const item=(await read()).items[2];
  await tick((item.start-start)/minute-15);
  assert.equal(calls.length,1);
  const {data}=calls[0];
  assert.deepEqual(Object.keys(data).sort(),['body','tag','title','token','type']);
  assert.match(data.token,/^[0-9a-f]{32}$/);
  assert(!JSON.stringify(data).includes('私有'));
  const expected={id:'owner',key:item.key,start:item.start};
  assert.deepEqual(await resolve(data),expected);
  const request={action:'resolve',token:data.token};
  await f.api(other,'push',request,404);
  await f.api({...u,scope:other.scope},'push',request,403);
  await f.api(null,'push',request,401);
  await resolve({token:'not-a-link'},404);
  await record('open',{key:item.key,defer:wall(180)});
  assert.deepEqual(await resolve(data),expected,'original start supports changed-time feedback');
  await record('done',{key:item.key});
  assert.deepEqual(await resolve(data),expected);
  await tick(180);
  assert.equal(calls.length,1);
  await edit({action:'trash'});
  await resolve(data,404);
});

test('move before lead time, restart, multiple workers, then save: only the effective reminder is sent',async t=>{
  const {f,api,calls,tick,read,edit,enroll,record}=await setup(t);
  await enroll();
  await tick(-18);
  const preview=await edit({action:'previewShift',start:time(20),mode:'avoid'});
  await edit({action:'applyShift',start:time(20),mode:'avoid',token:preview.token});
  assert.equal((await read()).items[0].start,time(20));
  await tick(-15);await tick(0);
  assert.equal(calls.length,0);
  const second=createPush(f.lab.db,f.options);
  try{
    await Promise.all([tick(5),second.tick()]);
  }finally{await second.close()}
  assert.equal(calls.length,1);
  await f.lab.close();f.start();
  await tick(6);
  assert.equal(calls.length,1);
  await record('done');
  await tick(20);
  assert.equal(calls.length,1);
  assert.equal((await api('experiments?records=owner')).history.length,1)
});

test('retries keep one tag after restart, drop superseded times, and obey a short expiry window',async t=>{
  const {f,enroll,tick,calls,record}=await setup(t,[node],n=>{if(n<3)throw {statusCode:503}});
  await enroll();
  await tick(-15);
  await f.lab.close();f.start();
  await tick(-14.9);
  assert.equal(calls.length,1);
  await tick(-14.5);
  assert.equal(calls.length,2);
  assert.deepEqual(calls[0].data,calls[1].data);
  assert(calls[1].ttl<calls[0].ttl);
  await record('open',{defer:wall(20)});
  await tick(-13);await tick(0);
  assert.equal(calls.length,2);
  await tick(5);
  assert.equal(calls.length,3);
  assert.notEqual(calls[0].data.token,calls[2].data.token);
  await tick(25);
  assert.equal(calls.length,3,'no burst on late recovery');
});

test('paused, skipped, disabled branches, deleted, unbound or expired devices cannot receive retries',async t=>{
  const condition=value=>[{...node,alerts:[],flow:{condition:{label:'Q',op:'manual',value}}},
    {...node,mode:'after',key:'next',base:'step',flow:{path:'yes'}}];
  const {f,u,calls,tick,edit,save,record,enroll}=await setup(t,condition('yes'),()=>{throw {statusCode:503}});
  await enroll();
  await tick(-5);
  assert.equal(calls.length,1);
  await save(condition('no'),1);
  await tick(-4);
  assert.equal(calls.length,1);
  await save([{...node,alerts:[0]}],2);
  await edit({action:'paused'});
  await tick(0);
  await tick(1);await edit({action:'active'});await tick(2);
  assert.equal(calls.length,1);
  await save([{...node,alerts:[0],offset:5}],3);
  await record('skip');
  await tick(5);
  assert.equal(calls.length,1);
  await save([{...node,key:'again',offset:25}],4);
  await tick(10);
  assert.equal(calls.length,2);
  await edit({action:'trash'});
  await tick(11);
  assert.equal(calls.length,2);
  await edit({action:'restore'});
  const endpoint=calls[0].endpoint;
  await f.raw(u,'/api/session',{endpoint},'logout');
  await tick(12);
  assert.equal(calls.length,2);
  assert.equal(f.lab.db.prepare('SELECT count(*) n FROM step_delivery').get().n,0);
  assert.equal(f.lab.db.prepare('SELECT count(*) n FROM push_channels').get().n,0)
});

test('expired or rejected devices are removed, disabled channels cannot retry',async t=>{
  const {api,tick,calls}=await setup(t,[node],n=>{throw {statusCode:n===1?410:503}});
  const d=device();
  d.subscription.expirationTime=time(-16);
  for(const item of [d,device(),device()])await api('push',{...item,...stepsOnly});
  await tick(-15);
  assert.equal(calls.length,2);
  assert.equal((await api('push')).count,1);
  await api('push',{action:'channels',endpoint:calls[1].endpoint,steps:false,timers:true});
  await tick(-14);
  assert.equal(calls.length,2)
});

test('upgrade refuses missing backup space and preserves pre-5.12.0 subscriptions and all prior tables',async t=>{
  const {f,api,record}=await setup(t);
  const d=device();
  const identity=await api('push',d);
  await api('timers',timer());
  await record('done');
  await f.lab.close();
  const db=new DatabaseSync(f.options.filename);
  db.exec('DROP TABLE step_delivery; DROP TABLE push_channels');db.close();
  const dir=join(f.dir,'backups');
  writeFileSync(dir,'blocked');assert.throws(f.start);rmSync(dir);
  f.start();
  const files=readdirSync(dir);
  assert.equal(files.length,1);assert.match(files[0],/^pre-5\.12\.0-/);
  const old=new DatabaseSync(join(dir,files[0]),{readOnly:true});
  try{
    assert.equal(old.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
    const tables=old.prepare("SELECT name FROM sqlite_master WHERE type='table'").all();
    assert(!tables.some(x=>['push_channels','step_delivery'].includes(x.name)));
    for(const {name} of tables){
      const sql='SELECT * FROM '+name+' ORDER BY rowid';
      assert.deepEqual(f.lab.db.prepare(sql).all(),old.prepare(sql).all(),name)
    }
  }finally{old.close()}
  await f.lab.close();f.start();
  assert.deepEqual(readdirSync(dir),files);
  const status=await api('push',{action:'status',endpoint:d.subscription.endpoint});
  assert.equal(status.publicKey,identity.publicKey);
  assert(status.subscribed&&!status.steps);
  assert.deepEqual(f.lab.db.prepare('PRAGMA foreign_key_check').all(),[])
});
