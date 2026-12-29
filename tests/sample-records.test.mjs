import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixture} from './lab-fixture.mjs';
import {Schedule} from '../server/schedule.mjs';

const plan='2027-01-01T09:00';
const field={id:'paper',label:'长度',unit:'mm',type:'samples',required:false};
const step=fields=>({key:'measure',name:'测量长度',kind:3,mode:'relative',offset:0,base:'',fixed:plan,
  details:'',count:3,gap:30,len:15,recordFields:fields});
const readings=['0','1.00','2','3','4','5'].map((value,i)=>({
 id:'row-'+i,group:i<3?'甲':'乙',sample:'00'+i,repeat:'1',value,observed:'2027-01-01T09:03'
}));
async function setup(t,fields=[field]){
 const f=fixture(t),user=await f.login();
 const api=(p,b,status)=>f.api(user,p,b,status);
 const {id}=await api('experiments',{action:'create',plan,name:'测量',customOnly:true,workflow:{nodes:[step(fields)]}});
 const run=async(key=id)=>(await api('experiments')).runs.find(r=>r.id===key);
 const {draftVersion,items}=await run();
 const keys=items.map(i=>i.key);
 const form=(task=keys[0],run=id)=>api('experiments?records='+run+'&form&task='+encodeURIComponent(task));
 const table=(run=id)=>api('datasets?source='+run);
 const write=(paper,extra={},status=200)=>api('experiments',{action:'record',id,key:keys[0],base:0,draftVersion,
  values:{paper},note:'',flagged:false,status:'done',...extra},status);
 return {id,run,form,write,keys,draftVersion,table,api,f,user}
}

test('sample readings project once from the latest version, with stable origin and zero distinct from missing',async t=>{
 const {id,run,write,keys,table,api,form}=await setup(t);
 const before=await table();
 assert.equal((await run()).hasSamples,true);
 assert.equal(before.rows.length,0);
 const {sample,group,repeat,observed,metrics:[y]}=before.samples;
 assert.deepEqual([sample,group,repeat,observed,y].map(i=>before.columns[i].type),['sample','category','repeat','time','number']);
 assert.deepEqual(before.columns[y],{name:'长度',type:'number',unit:'mm'});
 await write(readings);
 const data=await table();
 assert.deepEqual(data.columns,before.columns);
 assert.equal(data.rows.length,6);
 for(const [i,r] of data.rows.entries()){
  const m=readings[i];
  assert.deepEqual([sample,group,repeat,y,observed,6,7,8].map(k=>r[k]),[m.sample,m.group,m.repeat,m.value,m.observed,'v1',id,keys[0]]);
  assert.equal(data.sources[i].rowId,m.id);
  assert.equal(data.sources[i].metric,y);
  assert.equal(data.sources[i].observed,m.observed);
  assert.equal(data.sources[i].planned,plan)
 }
 const edited=readings.map(r=>({...r}));
 edited[0].value='8';edited[2].value='';edited.reverse();
 await write(edited,{base:1,reason:'复核'});
 const next=await table();
 assert.equal(next.rows.length,6);
 assert.equal(next.rows.find(row=>row[sample]==='000')[y],'8');
 assert.equal(next.rows.find(row=>row[sample]==='002')[y],'');
 assert.equal(next.sources[next.rows.findIndex(row=>row[sample]==='002')].metric,y);
 assert.equal(next.sources.at(-1).rowId,readings[0].id);
 assert.equal(next.sources.at(-1).recorded,data.sources[0].recorded);
 assert.equal(next.sources.at(-1).observed,data.sources[0].observed);
 assert.deepEqual((await form()).history[1].values.paper,readings);
 await api('experiments',{action:'restoreRecord',id,key:keys[0],version:(await run()).version,draftVersion:1,target:1,reason:'核对'});
 const restored=await table();
 assert.equal(restored.rows.length,6);assert.equal(restored.rows[0][y],'0');assert.equal(restored.rows[0][6],'v3');
 assert.deepEqual((await table('')).rows,restored.rows)
});

test('repeat, later rounds and offline copies inherit only the applicable roster; replay cannot duplicate measurements',async t=>{
 const {id,form,write,keys,draftVersion,table,api,f,user}=await setup(t);
 await write(readings);
 const blank=readings.map(r=>({...r,value:'',observed:''}));
 assert.deepEqual((await form(keys[1])).roster,blank);
 assert.deepEqual((await api('field?id='+id)).items[1].roster,blank);
 const second=[{...readings[0],sample:'other',repeat:'02',value:'-3e-5',observed:''}];
 const request={action:'record',id,key:keys[1],base:0,draftVersion,status:'done',flagged:false,
  note:'',values:{paper:second},mutation:randomUUID(),captured:Date.now()-60000};
 await api('field',request);
 assert.equal((await api('field',request)).replayed,true);
 await api('field',{...request,mutation:randomUUID()},409);
 assert.equal((await table()).rows.length,7);
 await write(readings.slice(1),{base:1,reason:'修订第一轮'});
 const expected=second.map(row=>({...row,value:'',observed:''}));
 assert.deepEqual((await form(keys[2])).roster,expected);
 const copy=await api('experiments',{action:'create',name:'再做一次',source:id,sourceVersion:draftVersion,again:true});
 const pack=await api('field?id='+copy.id);
 assert.deepEqual(pack.answers,[]);
 assert.deepEqual(pack.items[0].roster,expected);
 assert.deepEqual((await form(pack.items[0].key,copy.id)).roster,expected);
 assert.deepEqual((await table(copy.id)).rows,[]);
 const {draft}=(await f.api({...user,run:copy.id},'workspace')).docs;
 assert.deepEqual(draft.nodes[0].sampleRoster.rows,[{id:'row-0',sample:'other',repeat:'02',group:'甲'}]);
 assert.equal(Schedule.resetDecisions(draft).nodes[0].sampleRoster,undefined);
 const {generated}=await api('accounts',{action:'create',username:'reader'});
 const other=await f.login('reader',generated);
 await f.api(other,'experiments?records='+id+'&form&task='+encodeURIComponent(keys[1]),undefined,404);
 assert.deepEqual((await f.api(other,'datasets?source='+id)).rows,[]);
 await f.api(other,'experiments',{action:'create',name:'copy',source:id,sourceVersion:1,again:true},404)
});

test('scalar and table fields stay independent of the sample rows and similarly named columns',async t=>{
 const scalar={id:'v',type:'number',label:'温度',unit:'°C',required:true,min:null,max:null,precision:2};
 const group={id:'g',label:'组别',type:'choice',options:['对照'],required:false};
 const tableField={id:'t',label:'备注表',type:'table',options:['编号'],required:false};
 const {write,table,api}=await setup(t,[field,scalar,group,tableField]);
 await write(readings,{values:{paper:readings,v:'20',g:'对照',t:[['001']]}});
 const {rows,columns,samples,sources}=await table();
 assert.equal(rows.length,7);assert.equal(rows.filter(row=>row[9]).length,1);
 assert.deepEqual(rows[0].slice(9,12),['20','对照','[["001"]]']);
 assert.equal(sources[0].rowId,undefined);
 assert.equal(rows[0][samples.group],'');
 assert.equal(rows[1][samples.group],'甲');
 assert.equal(new Set(columns.map(LabData.label)).size,columns.length);
 assert.equal(columns[10].name,'组别');
 assert.equal(rows.filter(row=>row[samples.metrics[0]]!=='').length,6);
 const config={kind:'bar',aggregate:'mean',x:null,y:columns[samples.metrics[0]],group:columns[samples.group],error:'sd'};
 const {config:saved}=await api('charts',{action:'create',version:0,datasetId:'run:'+rows[1][7],name:'按组',config});
 assert.deepEqual(saved,config)
});

test('one typed sample series per step; reject malformed IDs, dates, units and missing required answers',async t=>{
 const {api,write,table}=await setup(t,[{...field,required:true}]);
 for(const fields of [[field,{...field,label:'宽度',id:'width'}],[{...field,unit:'x'.repeat(17)}],[{...field,roster:readings}]]){
  await api('experiments',{action:'create',name:'无效',workflow:{nodes:[step(fields)]}},400)
 }
 const one=readings[0];
 for(const bad of [undefined,[],{},'',[one,one],Array.from({length:51},(_,i)=>({...one,id:String(i)})),
   ...[{id:'/'},{sample:''},{sample:4},{value:''},{value:null},{value:'NaN'},{value:'1e500'},
    {observed:'2027-02-29T00:00'},{group:'x'.repeat(41)},{extra:'x'}].map(v=>[{...one,...v}])]){
  await write(bad,{},400)
 }
 assert.equal((await table()).rows.length,0);
 await write([{...one,value:''}],{status:'open'});
 assert.equal((await table()).rows[0][3],'草稿')
});

test('sample columns cannot shadow a same-name scalar chart, and missing readings identify their own metric',async t=>{
 const {api,table}=await setup(t);
 const scalar={id:'v',type:'number',label:field.label,unit:field.unit,required:true,min:null,max:null,precision:2};
 const nodes=[step([field]),{...step([scalar]),key:'single'},{...step([{...field,unit:'cm'}]),key:'another'}];
 const {id}=await api('experiments',{action:'create',plan,name:'同名读数',customOnly:true,workflow:{nodes}});
 const {items,draftVersion}=(await api('experiments')).runs.find(r=>r.id===id);
 const save=(key,values)=>api('experiments',{action:'record',id,key,base:0,draftVersion,values,note:'',flagged:false,status:'done'});
 const key=step=>items.find(i=>JSON.parse(i.key)[1]===step).key;
 await save(key('single'),{v:'32'});
 const before=await table(id);
 const y={name:field.label,type:'number',unit:field.unit};
 assert.deepEqual(before.columns[9],y);
 await save(key('another'),{paper:[{...readings[0],value:''}]});
 await save(key('measure'),{paper:[readings[0]]});
 const {sources,columns,rows,samples}=await table(id);
 assert.deepEqual(columns[9],y);
 assert.equal(rows[0][9],'32');
 assert.deepEqual(sources.slice(1).map(s=>columns[s.metric].unit),['cm','mm']);
 assert.notEqual(columns[sources[2].metric].name,y.name);
 assert.equal(samples.metrics.length,2);
 assert.equal(rows[2][sources[2].metric],'0');
 assert.equal(rows[2][9],'')
});
