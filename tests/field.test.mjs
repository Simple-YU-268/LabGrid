import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {readFileSync,readdirSync,writeFileSync,rmSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {fixture,origin,timer} from './lab-fixture.mjs';
import '../public/field-store.js';

const t0='2027-01-01T11:30';
const draft={id:'qa',title:'QA',t0,revision:1,nodes:[{key:'rev',name:'复核',kind:1,details:'',offset:0,len:10,
 count:2,gap:12,mode:'relative',base:'',alerts:[5],fixed:t0,recordFields:[{type:'text',id:'field',label:'观察',required:true}]}]};
const guide={ver:1,id:'batch',owner:'owner',plan:t0,pos:0,n:2,rep:1,groups:['A','B'],dates:{},checks:{},samples:{},log:[]};
const put=(key,value,version=0)=>({key,value,version,mutation:randomUUID()});
async function setup(t){
 const f=fixture(t),u=await f.login();
 const api=(path,data,status)=>f.api(u,path,data,status);
 await api('workspace',put('draft',draft));
 await api('workspace',put('guide',guide));
 const pack=()=>api('field?id=owner');
 const p=await pack();
 const body={id:'owner',key:p.items[0].key,action:'record',status:'done',note:'my note',flagged:false,values:{field:'A'},
  draftVersion:p.draftVersion,base:0,captured:Date.now()-60000,mutation:randomUUID()};
 return {f,u,api,p,body,pack}
}

test('anonymous shell, scoped offline copies and separate per-round conflicts',async t=>{
 const {f,u,api,p,body,pack}=await setup(t);
 const shell=await f.raw(u,'/offline.html');
 assert.ok(!(await shell.text()).includes(u.scope));
 const privatePage=await f.raw(u,'/field.html');
 assert.match(privatePage.headers.get('cache-control'),/no-store/);
 assert.ok((await privatePage.text()).includes(u.scope));
 await f.api(null,'field?id=owner',undefined,401);
 await f.api({...u,scope:'other'},'field',body,403);
 const {generated}=await api('accounts',{action:'create',username:'other'});
 const other=await f.login('other',generated);
 await f.api(other,'field?id=owner',undefined,404);
 await f.api(other,'field',body,404);
 assert.equal(p.items.length,2);
 assert.equal(p.nodes[0].fields[0].id,'field');
 assert.equal(p.canNote,true);
 const second=await f.login();
 await api('field',{...body,base:undefined},400);
 await api('field',{...body,values:{}},400);
 await api('field',body);
 await f.api(second,'experiments',{...body,key:p.items[1].key,version:p.version});
 await f.api(second,'field',{...body,mutation:randomUUID(),values:{field:'B'}},409);
 await api('experiments',{...body,version:(await pack()).version},409);
 assert.equal((await pack()).answers[0].values.field,'A');
 await api('field',{...body,base:1,mutation:randomUUID(),values:{field:'B'},reason:'复核'});
 const history=(await api('experiments?records=owner&task='+encodeURIComponent(body.key))).history;
 assert.deepEqual(history.map(r=>r.values.field),['B','A']);
 assert.equal(history[1].captured,body.captured);
 await api('workspace',put('draft',{...draft,title:'new'},1));
 await api('field',{...body,base:2,reason:'旧表单',mutation:randomUUID()},409);
 assert.equal((await pack()).items[0].revision,2)
});

test('offline actual times survive retries, legacy edits and conflicts independently of entry time',async t=>{
 const {f,u,api,body,pack}=await setup(t);
 const actualStart='2027-01-01T09:05',actualEnd='2027-01-01T09:30';
 const captured=Date.parse('2027-01-01T11:00:00+08:00');
 const submit={...body,captured,actualStart,actualEnd};
 const review=async()=>(await f.api({...u,run:body.id},'report?review=1')).batches[0];
 for(const invalid of [
  {actualEnd:undefined},{actualStart:''},{actualEnd:actualStart},{actualEnd:'2027-01-01T09:04'},
  {actualEnd:'2028-01-01T09:06'},{actualStart:'2026-02-30T09:05'},{status:'open'},{status:'skip',reason:'未完成'}
 ])await api('field',{...submit,...invalid,mutation:randomUUID()},400);
 assert.equal((await pack()).items[0].revision,0);
 await api('field',submit);
 await f.lab.close();f.start();
 assert.ok((await api('field',submit)).replayed);
 await api('field',{...submit,actualEnd:'2027-01-01T09:35'},409);
 const {items:[task],answers:[saved]}=await pack();
 assert.deepEqual([task.revision,task.actualMinutes,task.recorded],[1,25,captured]);
 assert.deepEqual([saved.actualStart,saved.actualEnd],[actualStart,actualEnd]);
 const summary=await review();
 assert.deepEqual([summary.timed,summary.actualMinutes,summary.steps[0].median],[1,25,25]);
 // An old client correcting a note has no time fields in its queued body.
 const legacy={...body,base:1,reason:'补充备注',note:'新备注',mutation:randomUUID()};
 await api('field',legacy);
 const clear={...legacy,actualStart:'',actualEnd:'',reason:'撤销计时',mutation:randomUUID()};
 await api('field',clear,409);
 assert.equal((await pack()).answers[0].actualStart,actualStart);
 assert.equal((await review()).actualMinutes,25);
 await api('field',{...clear,base:2,mutation:randomUUID()});
 assert.equal((await pack()).answers[0].actualStart,undefined);
 assert.equal((await review()).timed,0);
 const history=(await api('experiments?records=owner&task='+encodeURIComponent(body.key))).history;
 assert.deepEqual(history.map(row=>row.actualEnd),[undefined,actualEnd,actualEnd]);
 assert.equal(history.at(-1).captured,captured)
});

test('lost acknowledgements across restart do not duplicate photos, records or batch notes',async t=>{
 const {f,u,api,p,body,pack}=await setup(t);
 const note={action:'note',batch:p.record,id:p.id,text:'memo',mutation:randomUUID(),captured:body.captured};
 await api('field',{...note,batch:'wrong'},409);
 await api('field',note);
 await api('field',body);
 const token=randomUUID();
 const photo=(caption='picture',mutation=token,draftVersion=1)=>{
  const form=new FormData();
  form.set('file',new File([readFileSync(new URL('../public/icon-192.png',import.meta.url))],'test.png'));
  form.set('task',body.key);form.set('caption',caption);form.set('mutation',mutation);form.set('draftVersion',draftVersion);
  return f.lab.handle(new Request(origin+'/api/attachments',{method:'POST',headers:{
    cookie:u.cookie,origin,'X-Lab-Scope':u.scope,'X-Lab-Experiment':p.id,'X-Lab-Action':'upload'
  },body:form}),'loop')
 };
 assert.equal((await photo('stale',randomUUID(),5)).status,409);
 assert.equal((await photo()).status,200);
 await f.lab.close();f.start();
 assert.ok((await api('field',body)).replayed);
 assert.ok((await api('field',note)).replayed);
 assert.ok((await (await photo()).json()).replayed);
 await api('field',{...body,note:'different'},409);
 assert.equal((await photo('different')).status,409);
 const result=await pack();
 assert.equal(result.logs.length,1);
 assert.equal(result.logs[0].when,new Date(body.captured+28800000).toISOString().slice(0,16));
 assert.equal(result.items[0].revision,1);
 assert.equal(f.lab.db.prepare('SELECT count(*) n FROM lab_attachments').get().n,1);
 assert.equal(f.lab.db.prepare('SELECT count(*) n FROM lab_sync_receipts').get().n,3);
 await api('experiments',{id:p.id,version:result.version,action:'paused'});
 await api('field',{...note,mutation:randomUUID()},423);
 await api('field?id=owner',undefined,423)
});

test('upgrade from schema without receipts requires a verified original snapshot',async t=>{
 const {f,api,body,pack}=await setup(t);
 await api('timers',timer());await api('field',body);
 f.lab.db.exec('DROP TABLE lab_sync_receipts');
 await f.lab.close();
 const dir=join(f.dir,'backups');
 writeFileSync(dir,'blocked');
 assert.throws(f.start);
 rmSync(dir);f.start();
 const files=readdirSync(dir);
 assert.equal(files.length,1);assert.match(files[0],/^pre-5\.5\.2-/);
 const old=new DatabaseSync(join(dir,files[0]),{readOnly:true});
 try{
  assert.equal(old.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
  assert.equal(old.prepare("SELECT name FROM sqlite_master WHERE name='lab_sync_receipts'").get(),undefined);
  assert.equal(old.prepare('SELECT count(*) n FROM lab_execution').get().n,1)
 }finally{old.close()}
 assert.equal((await pack()).answers[0].note,body.note);
 assert.equal(f.lab.db.prepare('SELECT count(*) n FROM lab_timers').get().n,1);
 await f.lab.close();f.start();assert.deepEqual(readdirSync(dir),files)
});

test('local queue uses authenticated encryption bound to account and revision',async()=>{
 const {keyFor,seal,unseal}=globalThis.FieldStore,salt=crypto.getRandomValues(new Uint8Array(16));
 const key=await keyFor('test passphrase',salt);
 assert.equal(key.extractable,false);
 const state={jobs:[{note:'private note'}]},row=await seal(key,'one',salt,state,'r1');
 assert.ok(!Buffer.from(row.bytes).includes('private note'));
 assert.deepEqual(await unseal(key,'one',row),state);
 await assert.rejects(unseal(await keyFor('different phrase',salt),'one',row));
 await assert.rejects(unseal(key,'two',row));
 await assert.rejects(unseal(key,'one',{...row,revision:'r2'}))
});

test('device storage rejects stale tabs, wrong workspace and clearing pending writes',async t=>{
 const rows=new Map();
 // Model the get and compare-and-write operations in one synchronous transaction.
 globalThis.indexedDB={open(){
  const open={result:{close(){},transaction(){
   const tx={abort(){this.aborted=true},objectStore(){return {
    get(id){
     const req={result:rows.get(id)};
     queueMicrotask(()=>{req.onsuccess();if(!tx.aborted)tx.oncomplete()});
     return req
    },
    put(v,id){rows.set(id,v)},delete(id){rows.delete(id)}
   }}};
   return tx
  }}};
  queueMicrotask(()=>open.onsuccess());return open
 }};
 t.after(()=>{delete globalThis.indexedDB});
 const open=(scope,create)=>globalThis.FieldStore.open('local','test passphrase',scope,create);
 const tab=await open('scope',true),stale=await open('scope');
 await tab.save({...tab.state,jobs:[{note:'pending'}]});
 await assert.rejects(tab.clear(),/待同步/);
 await assert.rejects(stale.assertCurrent(),/重新解锁/);
 await assert.rejects(stale.save(stale.state),/其他页面/);
 await assert.rejects(open('wrong'),/工作区/);
 const resumed=await open();
 assert.deepEqual(resumed.state.jobs,[{note:'pending'}]);
 await resumed.save({...resumed.state,jobs:[]});await resumed.clear();
 assert.equal(rows.size,0)
});
