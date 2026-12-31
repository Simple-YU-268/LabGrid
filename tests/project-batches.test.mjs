import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixture,timer} from './lab-fixture.mjs';

const plan='2030-01-01T09:00';
const field={id:'metric',type:'number',label:'长度',unit:'mm',min:null,max:null,precision:1,required:true};
const workflow={nodes:[{key:'first',kind:1,name:'测量尺寸',len:10,mode:'relative',offset:0,
 count:1,gap:60,base:'',fixed:plan,details:'',recordFields:[field]}]};

async function setup(t){
 const f=fixture(t),user=await f.login();
 const api=(path,data,status)=>f.api(user,path,data,status);
 const at=(id,path,data,status)=>f.api({...user,run:id},path,data,status);
 const run=async id=>(await api('experiments')).runs.find(r=>r.id===id);
 const create=(project,options,status)=>api('experiments',{
  action:'create',name:'同名',project,customOnly:true,plan,...options
 },status);
 async function batch(project,value,state){
  const {id}=await create(project,{workflow}),r=await run(id);
  await api('experiments',{action:'record',id,draftVersion:r.draftVersion,base:0,key:r.items[0].key,
   status:'done',flagged:false,values:{metric:value},note:'仅原实验可见'});
  if(state)await api('experiments',{action:state,id,version:(await run(id)).version});
  return id
 }
 return {api,at,run,create,batch}
}

test('cross-project reuse preserves the destination and copies no readings, progress or timers',async t=>{
 const {api,at,run,batch,create}=await setup(t);
 const source=await batch('原始','0');
 await at(source,'timers',timer());
 const {docs:{draft}}=await at(source,'workspace');
 await at(source,'workspace',{key:'templates',version:0,mutation:randomUUID(),
  value:[{...draft,title:'模板 A'},{...draft,title:'模板 B'}]});
 const before=await run(source);
 assert.equal(before.clockCount,1);
 const experiment={again:true,source,sourceVersion:before.draftVersion,sourceGuideVersion:before.docsVersion};
 const template={template:0,source,sourceVersion:before.libraryVersion};
 for(const options of [experiment,template]){
  const {id}=await create('  目标 B  ',options);
  const copy=await run(id);
  assert.equal(copy.project,'目标 B');
  assert.equal(copy.clockCount,0);
  assert.equal(copy.items.length,1);
  assert.ok(copy.items.every(i=>!i.done&&!i.revision));
  assert.deepEqual((await api('experiments?records='+id)).history,[]);
  const {docs}=await at(id,'workspace');
  assert.deepEqual(docs.draft.nodes[0].recordFields,[field]);
  assert.deepEqual(docs.guide.log,[]);
  assert.deepEqual(docs.guide.samples,{});
  if('template' in options)assert.equal(docs.draft.title,'模板 A')
 }
 assert.deepEqual(await run(source),before);
 const total=(await api('experiments')).runs.length;
 await create('目标 C',{...template,sourceVersion:0},409);
 await create('目标 C',{...experiment,sourceGuideVersion:0},409);
 assert.equal((await api('experiments')).runs.length,total)
});

test('four same-name batches keep the chosen baseline, order and zero across projects and states',async t=>{
 const {api,at,run,batch}=await setup(t);
 const a=await batch('甲','0'),b=await batch('甲','5','finished');
 const c=await batch('乙','9','paused'),d=await batch('乙','4','archived');
 const review=([base,...peers],status)=>at(base,'report?review=1&compare='+peers.join('&compare='),undefined,status);
 const links=[d,c,a,b],r=await review(links);
 assert.deepEqual(r.batches.map(x=>[x.id,x.metrics[0].mean]),[[d,4],[c,9],[a,0],[b,5]]);
 const key=JSON.stringify(['测量尺寸',1,'number','长度','mm','']);
 const request={action:'review',links,key,token:r.token,mutation:randomUUID()};
 const snapshot=await api('results',request);
 assert.deepEqual(snapshot.links,links);
 const reordered=[a,c,d,b],swapped=await review(reordered);
 assert.equal(swapped.batches[0].metrics[0].mean,0);
 assert.notEqual(swapped.token,r.token);
 await api('results',{...request,links:reordered,mutation:randomUUID()},409);
 await review([a,a],400);
 await review([a,b,c,d,'other'],400);
 await api('experiments',{action:'trash',id:c,version:(await run(c)).version});
 await review(links,404);
 const old=await api('results?reviews=1&id='+snapshot.id);
 assert.equal(old.sourceState,'unavailable');
 assert.deepEqual(old.links,links);
 assert.deepEqual(old.batches.map(x=>x.value.mean),[4,9,0,5])
});
