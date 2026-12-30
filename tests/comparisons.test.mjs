import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {readdirSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {fixture} from './lab-fixture.mjs';

const plan='2028-06-12T09:00',group='甲 & 乙';
const metric={step:'测量',round:1,type:'samples',label:'长度',unit:'mm',group};
const sampleKey=name=>JSON.stringify(['测量',1,'samples','长度','mm',name]);
const key=sampleKey(group);
const row=(id,sample,repeat,value,category=group)=>({id,group:category,sample,repeat,value,observed:plan});
const included=[row('first','01','1','10'),row('second','01','2','14'),row('third','02','1','18')];
const savedPath=id=>'results?reviews=1&id='+id;

async function setup(t){
 const f=fixture(t),user=await f.login();
 const api=(...args)=>f.api(user,...args);
 const run=async id=>(await api('experiments')).runs.find(r=>r.id===id);
 async function batch(rows,flagged=false){
  const recordFields=[{id:'length',label:metric.label,type:'samples',unit:'mm',required:false},
   {id:'width',label:'宽度',type:'number',unit:'mm',min:null,max:null,precision:1,required:false}];
  const node={key:'measure',name:metric.step,kind:1,mode:'relative',base:'',offset:0,fixed:plan,count:1,
   len:10,gap:60,details:'',recordFields};
  const {id}=await api('experiments',{action:'create',name:'同名批次',plan,customOnly:true,workflow:{nodes:[node]}});
  const {items,draftVersion}=await run(id);
  await api('experiments',{action:'record',id,key:items[0].key,draftVersion,base:0,status:'done',
   note:'仅原始表单可见',flagged,values:{width:'86.4',length:rows}});
  return id
 }
 const a=await batch([...included,row('blank','03','1',''),row('other','01','1','99','另组')],true);
 const b=await batch([row('first','01','1','0'),row('second','1','1','20')]);
 const at=id=>({...user,run:id});
 const url='report?review=1&compare='+b;
 const review=()=>f.api(at(a),url);
 const details=(token,status=200,field=key)=>api('results',{action:'reviewSource',links:[a,b],key:field,token},status);
 const {token}=await review();
 const request={action:'review',links:[a,b],key,token,mutation:randomUUID(),note:'  固定对比说明  '};
 return {f,user,api,a,b,at,run,review,details,request}
}

test('comparison follows corrected sample means while a saved selection keeps its original rows and versions',async t=>{
 const {api,a,b,run,review,details,request}=await setup(t);
 const initial=await review();
 assert.doesNotMatch(JSON.stringify(initial),/"readings"|"values"/);
 const detail=await details(initial.token);
 assert.deepEqual(detail.metric,metric);
 assert.deepEqual(detail.batches.map(x=>[x.id,x.value.rows,x.value.n,x.value.mean]),[[a,3,2,15],[b,2,2,10]]);
 const first=detail.batches[0].value;
 assert.deepEqual(first.readings,included);
 assert.equal(first.flagged,true);
 assert.deepEqual([first.version,first.sourceDraft,first.fieldId],[1,1,'length']);
 assert.equal(first.task,(await run(a)).items[0].key);
 assert.doesNotMatch(JSON.stringify(detail),/另组|仅原始表单可见|86\.4/);
 const saved=await api('results',{...request,include:true,name:'忽略名称',batches:[{mean:88}],readings:[]});
 assert.equal(saved.source,'review');
 assert.match(saved.name,/测量.*长度.*mm/);
 assert.deepEqual((await api('results?reviews=1')).results,[saved]);
 const path=savedPath(saved.id),fixed=await api(path);
 assert.deepEqual(fixed,{...saved,...detail,note:'固定对比说明',sourceState:'current'});
 await api('experiments',{action:'record',id:a,key:first.task,draftVersion:first.sourceDraft,base:first.version,
   correction:{rowId:'second',unit:'mm',previous:'14',value:'20'},reason:'复核'});
 await details(initial.token,409);
 await api('results',{...request,mutation:randomUUID()},409);
 const next=await review();
 assert.notEqual(next.token,initial.token);
 assert.equal(next.batches[0].metrics.find(m=>m.group===group).mean,16.5);
 const updated=await details(next.token);
 assert.equal(updated.batches[0].value.version,2);
 assert.equal(updated.batches[0].value.readings[1].value,'20');
 const second=await api('results',{...request,token:next.token,mutation:randomUUID()});
 assert.notEqual(second.id,saved.id);
 assert.deepEqual((await api(savedPath(second.id))).batches,updated.batches);
 assert.deepEqual(await api(path),{...fixed,sourceState:'changed'})
});

test('idempotency survives a restart and history pruning; a retry cannot silently replace a snapshot',async t=>{
 const {f,api,at,b,request,details}=await setup(t);
 const [saved,retry]=await Promise.all([api('results',request),api('results',request)]);
 assert.deepEqual(retry,saved);
 const original=await api(savedPath(saved.id));
 const workspace=body=>f.api(at(b),'workspace',body);
 const {docs:{draft}}=await workspace();
 for(let version=1;version<=13;version++){
  await workspace({key:'draft',version,mutation:randomUUID(),value:{...draft,title:'版本 '+version}})
 }
 await f.api(at(b),'workspace?history=draft&version=1',undefined,404);
 await details(request.token,409);
 await f.lab.close();f.start();
 assert.deepEqual(await api('results',request),saved);
 await api('results',{...request,note:'更改说明'},409);
 await api('results',{...request,links:[...request.links].reverse()},409);
 assert.deepEqual((await api('results?reviews=1')).results,[saved]);
 assert.deepEqual(await api(savedPath(saved.id)),{...original,sourceState:'changed'})
});

test('unavailable or foreign experiments never produce partial results or expose saved comparisons to another account',async t=>{
 const {f,api,request,b,run,details}=await setup(t);
 const saved=await api('results',request),path=savedPath(saved.id);
 const original=await api(path);
 const {generated}=await api('accounts',{action:'create',username:'other'});
 const guest=await f.login('other',generated);
 assert.deepEqual((await f.api(guest,'results?reviews=1')).results,[]);
 await f.api(guest,path,undefined,404);
 await f.api(guest,'results',request,404);
 await api('experiments',{action:'trash',id:b,version:(await run(b)).version});
 const error=await details(request.token,404);
 assert.deepEqual(Object.keys(error),['error']);
 await api('results',{...request,mutation:randomUUID()},404);
 assert.deepEqual(await api('results',request),saved);
 assert.deepEqual(await api(path),{...original,sourceState:'unavailable'})
});

test('ordinary reports and legacy Office result pickers have no access to cross-batch snapshots',async t=>{
 const {api,at,f,a,b,request}=await setup(t);
 const before=await f.api(at(a),'report');
 const {id}=await api('results',{...request,include:true});
 assert.deepEqual((await api('results')).results,[]);
 await api('results?id='+id,undefined,404);
 await api('results',{action:'report',id,include:true},404);
 for(const kind of ['sheet','doc']){
  await api('office',{action:'create',version:0,name:'工作文档',kind,origin:{type:'result',id}},404)
 }
 assert.deepEqual((await api('office')).list,[]);
 for(const link of [a,b]){
  const report=await f.api(at(link),'report');
  assert.deepEqual(report.results,[]);
  assert.doesNotMatch(JSON.stringify(report),/固定对比说明|"batches"|"sourceState"/);
  assert.ok(!JSON.stringify(report).includes(link===a?b:a))
 }
 assert.equal((await f.api(at(a),'report')).revision,before.revision)
});

test('invalid selections fail without storing a comparison and numeric details include only the chosen field',async t=>{
 const {api,a,b,details,request}=await setup(t);
 for(const change of [{links:[a]},{links:[a,a]},{mutation:'bad'},{key:''},{note:'x'.repeat(1001)}])
  await api('results',{...request,...change},400);
 await api('results',{...request,links:[b,a]},409);
 await details(request.token,409,'unknown');
 await api('results',{...request,key:sampleKey('另组')},400);
 const scalar=JSON.stringify([metric.step,1,'number','宽度','mm','']);
 const {batches}=await details(request.token,200,scalar);
 assert.deepEqual(batches.map(x=>[x.value.mean,x.value.readings.map(r=>r.value)]),[[86.4,['86.4']],[86.4,['86.4']]]);
 assert.deepEqual((await api('results?reviews=1')).results,[])
});

test('upgrading an existing database preserves all execution records and creates one pre-upgrade backup',async t=>{
 const {f,request,review,api}=await setup(t);
 const before=await review();
 f.lab.db.exec('DROP TABLE lab_comparisons');
 await f.lab.close();f.start();
 const dir=join(f.dir,'backups'),[file]=readdirSync(dir);
 assert.match(file,/^pre-5\.15\.0-/);
 const backup=new DatabaseSync(join(dir,file),{readOnly:true});
 try{
  assert.equal(backup.prepare("SELECT name FROM sqlite_master WHERE name='lab_comparisons'").get(),undefined);
  assert.equal(backup.prepare('SELECT count(*) AS n FROM lab_execution').get().n,2)
 }finally{backup.close()}
 assert.deepEqual((await review()).batches,before.batches);
 await api('results',request);
 await f.lab.close();f.start();
 assert.deepEqual(readdirSync(dir),[file])
});

test('online backup restores a frozen review and its corrected history without replaying old device edits',async t=>{
 const {f,api,user,a,details,request}=await setup(t);
 const {id}=await api('results',request);
 const {batches}=await details(request.token);
 const {task,version,sourceDraft}=batches[0].value;
 await api('experiments',{action:'record',id:a,key:task,draftVersion:sourceDraft,base:version,
  correction:{rowId:'second',unit:'mm',previous:'14',value:'20'},reason:'复核'});
 const path=savedPath(id),history='experiments?records='+a+'&task='+encodeURIComponent(task);
 const fixed=await api(path),journal=await api(history);
 assert.equal(fixed.sourceState,'changed');
 assert.equal(journal.history.length,2);
 const execute=(script,dir,input)=>execFileSync(process.execPath,
  [fileURLToPath(new URL('../scripts/'+script+'.mjs',import.meta.url))],
  {env:{...process.env,DATA_DIR:dir},input,stdio:'pipe',timeout:12000});
 const backup=readFileSync(execute('backup',f.dir).toString().trim());
 const target=join(f.dir,'restored');
 execute('restore-db',target,backup);
 await f.lab.close();
 f.options.filename=join(target,'lab.sqlite');
 f.start();
 await f.api(user,path,undefined,401);
 const signedIn=await f.login();
 assert.notEqual(signedIn.scope,user.scope);
 await f.api({...signedIn,scope:user.scope},'results',request,403);
 assert.deepEqual(await f.api(signedIn,path),fixed);
 assert.deepEqual(await f.api(signedIn,history),journal);
 assert.equal((await f.api(signedIn,'results',request)).id,id);
 assert.equal((await f.api(signedIn,'results?reviews=1')).results.length,1)
});
