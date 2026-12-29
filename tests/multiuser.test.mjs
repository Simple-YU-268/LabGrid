import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes,scryptSync} from 'node:crypto';
import {rmSync,readdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {fixture,password,timer,device,draft} from './lab-fixture.mjs';

test('default admin must replace the initial password before receiving a session',async t=>{
  const setupCode=randomBytes(20).toString('hex');
  const f=fixture(t,{password:undefined,setupCode,sessionKey:randomBytes(32).toString('hex')});
  const setup=(extra={})=>f.raw(null,'/api/session',{username:'admin',password:'password',...extra},'login');
  assert.match(await (await f.raw(null,'/')).text(),/name="username" value="admin"/);
  const challenge=await setup();
  assert.equal(challenge.headers.get('set-cookie'),null);
  assert.equal((await challenge.json()).mustChangePassword,true);
  const newPassword=randomUUID();
  assert.equal((await setup({newPassword})).status,403);
  assert.equal((await setup({setupCode,newPassword:'password'})).status,400);
  assert.equal((await setup({setupCode,newPassword})).status,200);
  await f.lab.close();f.start();
  await f.login('admin','password',401);
  const admin=await f.login('admin',newPassword);
  assert.equal((await f.api(admin,'accounts')).admin,true);
});

test('missing configuration cannot reset an existing owner to the public default',async t=>{
  const f=fixture(t);
  await f.lab.close();
  delete f.options.password;
  f.options.setupCode=randomUUID();
  assert.throws(f.start,/LAB_PASSWORD/);
});

for(const role of ['owner','member','admin']){
  test(role+' can change to six characters, revoking only its sessions across restart',async t=>{
    const alias=role==='admin',salt=randomBytes(16);
    const config=alias?{
      password:undefined,sessionKey:randomBytes(32).toString('hex'),
      adminVerifier:salt.toString('hex')+':'+scryptSync(password,salt,64,{N:32768,r:8,p:3,maxmem:64*1024*1024}).toString('hex')
    }:{};
    const f=fixture(t,config),{api,login}=f;
    const admin=await login(alias?'admin':'owner');
    const {generated}=await api(admin,'accounts',{action:'create',username:'member'});
    const member=await login('member',generated);
    const isMember=role==='member',current=isMember?generated:password;
    const user=isMember?member:admin,other=isMember?admin:member;
    const second=await login(role,current);
    const change=(old,next,status)=>api(user,'accounts',{action:'password',current:old,password:next,username:'other'},status);
    const next=randomBytes(3).toString('hex');
    await change(current,next.slice(1),400);
    await change('incorrect',next,400);
    await change(current,next,200);
    for(const session of [user,second])await api(session,'accounts',undefined,401);
    await f.lab.close();f.start();
    await login(role,current,401);
    if(alias)await login('owner',password,401);
    const fresh=await login(role,next);
    assert.equal(fresh.scope,user.scope);
    assert.equal((await api(fresh,'accounts')).admin,!isMember);
    assert.equal((await api(other,'accounts')).admin,isMember);
  });
}

test('separate accounts, old tabs, import, version history, calendars and push delivery',async t=>{
  const {api,login,enable,raw,lab,deliveries}=fixture(t);
  const owner=await login();
  const create=username=>api(owner,'accounts',{action:'create',username});
  const a=await create('Alice'),b=await create('bob');
  await api(owner,'accounts',{action:'create',username:'alice'},409);
  await api(owner,'accounts',{action:'reset',username:'OWNER'},400);
  const alice=await login('alice',a.generated),bob=await login('bob',b.generated);
  assert.equal(new Set([alice.scope,bob.scope,owner.scope]).size,3);
  assert.match(await (await raw(alice,'/editor')).text(),/data-username="alice"/);
  assert.deepEqual(await api(bob,'accounts'),{username:'bob',admin:false});
  await api(bob,'accounts',{action:'reset',username:'alice'},403);
  await api({...alice,cookie:bob.cookie},'timers',timer(),403);
  const {versions}=await api(alice,'workspace');
  await api(alice,'import',{scope:owner.scope,versions,docs:{draft:draft('bad')}},403);
  await api(alice,'import',{scope:alice.scope,versions,docs:{draft:draft('Alice')}});
  await api(bob,'workspace',{owner:'owner',key:'draft',value:draft('Bob'),version:0,mutation:randomUUID()});
  assert.deepEqual((await api(owner,'workspace')).docs,{});
  assert.equal((await api(bob,'workspace?history=draft&version=1&owner=owner')).value.title,'Bob');
  const alice2=await login('Alice',a.generated);
  assert.equal((await api(alice2,'workspace')).docs.draft.title,'Alice');
  const feed=await enable(alice);
  const job=timer();
  await api(alice,'timers',job);
  const tag=(await raw(null,feed)).headers.get('etag');
  await api(bob,'timers',timer());
  await api(bob,'timers',{action:'stop',id:job.id,version:1},409);
  assert.equal((await api(alice,'timers')).list.length,1);
  assert.equal((await api(owner,'timers')).list.length,0);
  assert.equal((await raw(null,feed)).headers.get('etag'),tag);
  assert.equal((await api(bob,'calendar')).url,'');
  assert.equal((await (await raw(null,feed)).text()).match(/BEGIN:VEVENT/g).length,1);
  const d=device();
  await api(alice,'push',d);
  await api(bob,'push',d,409);
  await api(bob,'push',device());
  lab.db.exec('UPDATE push_devices SET registered=registered-120000');
  lab.db.prepare('UPDATE lab_timers SET started=started-61000 WHERE id=?').run(job.id);
  await lab.push.tick();
  assert.deepEqual(deliveries,[d.subscription.endpoint]);
  await api(owner,'accounts',{action:'disable',username:'alice'});
  await api(alice2,'workspace',undefined,401);
  await login('alice',a.generated,401);
  assert.equal((await raw(null,feed)).status,404);
  await api(owner,'accounts',{action:'enable',username:'alice'});
  const again=await login('alice',a.generated);
  assert.equal((await api(again,'workspace')).docs.draft.title,'Alice');
  assert.equal((await api(again,'push')).count,0);
  assert.equal((await api(bob,'push')).count,1);
});

test('password change and admin reset revoke sessions and preserve member data across restart',async t=>{
  const f=fixture(t),{api,login}=f;
  const admin=await login(),username='member';
  const {generated}=await api(admin,'accounts',{action:'create',username});
  const member=await login(username,generated),next=randomUUID();
  await api(member,'timers',timer());
  await api(member,'accounts',{action:'password',current:'wrong',password:next},400);
  await api(member,'accounts',{action:'password',current:generated,password:next});
  await api(member,'accounts',undefined,401);
  await login(username,generated,401);
  const active=await login(username,next);
  const feed=await f.enable(active);
  const reset=await api(admin,'accounts',{action:'reset',username});
  await api(active,'timers',undefined,401);
  assert.equal((await f.raw(null,feed)).status,404);
  await f.lab.close();f.start();
  await login(username,next,401);
  const fresh=await login(username,reset.generated);
  assert.equal((await api(fresh,'timers')).list.length,1);
  assert.equal(fresh.scope,member.scope);
  assert.equal(JSON.stringify(await api(admin,'accounts')).includes(reset.generated),false);
});

test('5.1 migration refuses to proceed without backup, retains data and invalidates shared sessions',async t=>{
  const f=fixture(t),{api,login}=f;
  const old=await login(),before=await api(old,'workspace');
  const when='2026-01-01T09:00';
  const guide={ver:1,id:'demo',owner:'legacy',plan:when,pos:0,n:2,rep:1,groups:['A','B'],
    dates:{},checks:{},samples:{'24-A1':{status:'taken',time:when}},log:[{recorded:when,text:'记录',who:'A'}]};
  const docs={guide,draft:draft('A'),templates:[draft('T')],trial:{doc:draft('test'),at:5,seen:[],results:{}}};
  await api(old,'import',{scope:old.scope,versions:before.versions,docs});
  await api(old,'workspace',{key:'draft',version:1,mutation:randomUUID(),value:draft('B')});
  const original=await api(old,'workspace');
  const job=(await api(old,'timers',timer())).list[0];
  const url=await f.enable(old);
  const push=await api(old,'push',device());
  // Recreate the single-user tables and constraints present in v5.1.
  f.lab.db.exec(`DROP TRIGGER calendar_documents;
    DROP TRIGGER calendar_timer_INSERT;
    DROP TRIGGER calendar_timer_UPDATE;
    DROP TRIGGER calendar_timer_DELETE;
    DROP TABLE lab_held_timers;
    DROP TABLE lab_task_marks;
    DROP TABLE lab_experiments;
    DROP TABLE lab_users;
    ALTER TABLE lab_sessions DROP COLUMN owner;
    ALTER TABLE push_devices DROP COLUMN owner;
    ALTER TABLE lab_calendar RENAME TO prefs;
    CREATE TABLE lab_calendar(id INTEGER PRIMARY KEY CHECK(id=1),token TEXT,namespace TEXT,
      includeTimers INTEGER,includeGuide INTEGER,includeDraft INTEGER,showNames INTEGER,
      generation INTEGER,revision INTEGER,updated INTEGER);
    INSERT INTO lab_calendar SELECT 1,token,namespace,includeTimers,includeGuide,includeDraft,
      showNames,generation,revision,updated FROM prefs;
    DROP TABLE prefs;`);
  await f.lab.close();
  const backups=join(f.dir,'backups');
  writeFileSync(backups,'blocked');
  assert.throws(f.start);
  rmSync(backups);
  f.start();
  const files=readdirSync(backups);
  assert.equal(files.length,1);
  const copy=new DatabaseSync(join(backups,files[0]),{readOnly:true});
  try{
    assert.equal(copy.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
    assert.equal(copy.prepare('SELECT count(*) n FROM lab_sessions').get().n,1);
    assert.equal(copy.prepare("SELECT name FROM sqlite_master WHERE name='lab_users'").get(),undefined);
  }finally{copy.close()}
  await api(old,'workspace',undefined,401);
  const admin=await login();
  assert.deepEqual(await api(admin,'workspace'),original);
  assert.equal((await api(admin,'workspace?history=draft&version=1')).value.title,'A');
  assert.deepEqual((await api(admin,'timers')).list,[job]);
  assert.equal((await api(admin,'calendar')).url,url);
  assert.match(await (await f.raw(null,url)).text(),/BEGIN:VEVENT/);
  assert.deepEqual(await api(admin,'push'),{count:1,publicKey:push.publicKey});
  const {generated}=await api(admin,'accounts',{action:'create',username:'new'});
  const member=await login('new',generated);
  assert.deepEqual((await api(member,'workspace')).docs,{});
  await f.lab.close();f.start();
  assert.deepEqual(readdirSync(backups),files);
  assert.deepEqual(await api(admin,'workspace'),original);
});

test('logout detaches this device only, and closing a tab needs no logout',async t=>{
  const {api,raw,login}=fixture(t);
  const admin=await login(),second=await login(),one=device(),two=device();
  await api(admin,'push',one);
  await api(second,'push',two);
  const r=await raw(admin,'/api/session',{endpoint:one.subscription.endpoint},'logout');
  assert.equal(r.status,200);
  await api(admin,'push',undefined,401);
  assert.equal((await api(second,'push')).count,1);
  assert.equal((await api(second,'push',{action:'status',endpoint:two.subscription.endpoint})).subscribed,true);
});

test('repeated wrong passwords behind the same proxy do not block another member',async t=>{
  const {login,api}=fixture(t);
  const {generated}=await api(await login(),'accounts',{action:'create',username:'teammate'});
  for(let i=0;i<10;i++)await login('owner','wrong',401);
  await login('Owner',password,429);
  await login('teammate',generated);
});
