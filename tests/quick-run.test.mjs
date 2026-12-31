import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {Schedule} from '../server/schedule.mjs';
import {fixture,timer} from './lab-fixture.mjs';

const {inferQuickKind:infer,projectChoices,reuseSources}=runInNewContext(
  readFileSync(new URL('../public/quick-run.js',import.meta.url),'utf8')+'\n({inferQuickKind,projectChoices,reuseSources})');

test('project picker shows all on open, searches partial names and preserves literal project identities',()=>{
  const names=['默认项目','材料分析','分析 <A&B>','Lab A','Lab B'];
  const open=projectChoices(names,'默认项目',false);
  assert.deepEqual(Array.from(open,o=>o.name),[...names,'']);
  assert.equal(open.at(-1).create,true);
  assert.deepEqual(Array.from(projectChoices(names,'  分析 ',true),o=>o.name),['材料分析','分析 <A&B>','分析']);
  assert.deepEqual(Array.from(projectChoices(names,'lab',true),o=>o.name),['Lab A','Lab B','lab']);
  const exact=projectChoices(names,' Lab A ',true);
  assert.equal(exact.length,1);
  assert.ok(!exact[0].create);
  assert.equal(projectChoices([], '   ',true)[0].name,'')
});
test('reuse searches project, batch and experiment names without changing source identity or template index',()=>{
  const runs=[
    {id:'a',name:'对照',record:'AX-01',project:'甲',stepCount:1,library:['准备记录','导出']},
    {id:'gone',deleted:1},
    {id:'b',name:'对照',record:'BY-02',project:'乙',library:['准备记录','核对报告'],libraryVersion:8},
    {id:'c',name:'前一批次',record:'BY-03',project:'乙',state:'archived',library:[]},
    {id:'blank',name:'空白',project:'乙',stepCount:0,library:[]}
  ];
  const {choices,list}=reuseSources(runs);
  const keys=items=>Array.from(items,item=>item.key);
  assert.deepEqual(keys(list('乙','').recent),['run1','run2']);
  assert.deepEqual(keys(list('乙','对照').templates),['tpl2','tpl3']);
  assert.deepEqual(keys(list('',' by-02 ').recent),['run1']);
  assert.deepEqual(keys(list('乙','AX-01').recent),[]);
  assert.deepEqual(keys(list('','甲').templates),['tpl0','tpl1']);
  assert.deepEqual(keys(list('乙','核对').templates),['tpl3']);
  assert.equal(choices.get('tpl3').run.id,'b');
  assert.equal(choices.get('tpl3').template,1);
  assert.equal(choices.get('tpl3').run.libraryVersion,8);
  assert.equal(choices.get('tpl0').template,0);
  assert.equal(choices.size,7)
});

test('automatic types match the built-in workflow and all six labels, with or without fields',()=>{
  const examples=[
    ...Schedule.base().nodes,
    ...Schedule.types.map((name,kind)=>({name,kind}))
  ];
  for(const {name,kind} of examples){
    assert.equal(infer(name),kind,name);
    assert.equal(infer(name,2),kind,name)
  }
});

test('the main action wins over a mentioned record, qualifier or overlapping word',()=>{
  const examples={
    准备:['材料准备','预处理','准备记录表','01. ＳＥＴＵＰ'],
    核对:['核对记录','检查准备情况','记录表核对','第 2 步 · 核 对 编号','Check labels'],
    操作:['测量长度','执行任务','测量并记录','Run test'],
    登记:['录入读数','操作记录','填写复核记录','2. 记录复核结果','DATA_ENTRY'],
    复核:['复核记录','归档前复核','双人核对','二次检查','Double-check results','ReViEw data'],
    归档:['实验记录归档','归档实验记录','复核后归档','备份数据','Export report']
  };
  for(const [label,names] of Object.entries(examples))for(const name of names){
    for(const fields of [0,1])assert.equal(Schedule.types[infer(name,fields)],label,name)
  }
});

test('unknown steps use the original field fallback and English substrings do not count',()=>{
  for(const name of ['','第二轮','A 组 · 12 h','preview','checkbox','catalog','recording123']){
    assert.equal(infer(name,0),2,name);
    assert.equal(infer(name,1),3,name)
  }
});

const plan='2027-03-20T08:00';
const step=(key,props={})=>({key,name:key,kind:2,details:'',mode:'relative',base:'',fixed:plan,
  offset:0,len:15,count:1,gap:60,...props});
const field={id:'length',type:'number',label:'长度',unit:'mm',min:null,max:null,precision:2,required:true};
const save=(key,value,version=1)=>({key,value,version,mutation:randomUUID()});
async function setup(t){
  const f=fixture(t),user=await f.login();
  const create=(params,status)=>f.api(user,'experiments',{action:'create',name:'核对记录',plan,...params},status);
  const runs=async()=>(await f.api(user,'experiments')).runs;
  const run=async id=>(await runs()).find(x=>x.id===id);
  const workspace=async(id,body,status)=>f.api({...user,run:id},'workspace',body,status);
  return {f,user,create,runs,run,workspace}
}

test('new and reused projects resolve to the same trimmed name without changing other experiments',async t=>{
  const {f,user,create,run,runs}=await setup(t);
  const project='材料分析 <A&B>',initial=(await runs()).length;
  const a=await create({project:' '+project+' '}),b=await create({project});
  const copy=await run(b.id);
  assert.equal(copy.project,project);
  await f.api(user,'experiments',{action:'edit',id:copy.id,version:copy.version,name:copy.name,project:'另一个项目'});
  assert.equal((await run(a.id)).project,project);
  assert.equal((await run(b.id)).project,'另一个项目');
  for(const invalid of ['   ','长'.repeat(41)])await create({project:invalid},400);
  assert.equal((await runs()).length,initial+2)
});

test('a checklist creates its actual tasks and reminders only, with the guide available on demand',async t=>{
  const {f,user,create,run,workspace}=await setup(t);
  const workflow={defaultAlerts:[10],nodes:[
    step('first',{count:2,recordFields:[field]}),
    step('next',{mode:'after',base:'first',alerts:[],alertOverride:true})]};
  const {id}=await create({workflow,customOnly:true});
  const {docs:{draft,guide}}=await workspace(id);
  assert.equal(draft.title,'核对记录');
  assert.equal(draft.t0,plan);
  assert.equal(draft.revision,1);
  assert.deepEqual(draft.nodes.map(n=>n.alerts),[[10],[]]);
  assert.equal(draft.nodes[1].alertOverride,true);
  const x=await run(id);
  assert.equal(x.customOnly,true);
  assert.equal(x.stepCount,2);
  assert.equal(x.fieldCount,1);
  assert.deepEqual(x.items.map(i=>i.step),['first','first','next']);
  assert.equal(x.items[2].start,Date.parse('2027-03-20T09:15+08:00'));
  const prefs=await f.api(user,'calendar');
  const feed=await f.api(user,'calendar',{...prefs,action:'enable',includeDraft:true,includeGuide:true,experiment:id});
  const read=async()=>await (await f.raw(null,feed.url)).text();
  const events=await read();
  assert.equal(events.match(/BEGIN:VEVENT/g).length,3);
  assert.equal(events.match(/TRIGGER:-PT10M/g).length,2);
  await workspace(id,save('guide',{...guide,customOnly:false,pos:1}));
  assert.equal((await run(id)).items.length,11);
  assert.equal((await read()).match(/BEGIN:VEVENT/g).length,11);
  const empty=await create({customOnly:true,workflow:{nodes:[],defaultAlerts:[]}});
  assert.deepEqual((await run(empty.id)).items,[]);
  const legacy=await create({blankDraft:true});
  assert.equal((await run(legacy.id)).items.length,8);
});

test('quick creation, repeat and templates keep all six step types independent of record fields',async t=>{
  const {create,workspace}=await setup(t);
  const kinds=[0,1,2,3,4,5];
  const nodes=kinds.map(kind=>step('s'+kind,{kind,offset:kind*15,recordFields:kind===0?[field]:[]}));
  const {id}=await create({workflow:{nodes},customOnly:true});
  const {docs:{draft}}=await workspace(id);
  assert.deepEqual(draft.nodes.map(n=>n.kind),kinds);
  assert.deepEqual(draft.nodes[0].recordFields,[field]);
  await workspace(id,save('templates',[draft],0));
  for(const source of [{again:true,sourceGuideVersion:1},{template:0}]){
    const copy=await create({source:id,sourceVersion:1,...source});
    assert.deepEqual((await workspace(copy.id)).docs.draft.nodes,draft.nodes)
  }
});

test('invalid checklist definitions and conflicting creation modes leave no partial run',async t=>{
  const {create,runs,workspace}=await setup(t);
  const {id}=await create({customOnly:true,workflow:{nodes:[step('a')]}});
  const original=await runs(),{docs:{draft,guide}}=await workspace(id);
  for(const workflow of [
    null,{}, {nodes:[null]}, {nodes:[step('a'),step('a')]}, {nodes:[step('a',{mode:'after',base:'a'})]},
    {nodes:[step('x',{recordFields:[{...field,value:'5'}]})]}, {nodes:[],results:{x:'完成'}},
    {nodes:[step('a',{done:true})]}, {nodes:[step('a',{alertOverride:'yes'})]},
    ...[-1,6,1.5,'0','auto'].map(kind=>({nodes:[step('first'),step('bad',{kind})]})),
    {nodes:[step('x',{alerts:[]})],defaultAlerts:[5,5]}, {nodes:[],defaultAlerts:[43201]},
    {nodes:[step('a',{flow:{condition:{label:'Q',op:'manual',value:'yes',answer:'extra'}}})]}
  ])await create({workflow},400);
  for(const extra of [{source:id},{template:0},{blankDraft:true},{customOnly:'yes'},{samples:{}}])
    await create({workflow:{nodes:[]},...extra},400);
  await workspace(id,save('draft',{...draft,defaultAlerts:[-1]}),400);
  await workspace(id,save('guide',{...guide,customOnly:1}),400);
  assert.deepEqual(await runs(),original);
});

test('run again copies layout, fields and time rules but leaves all progress on the original',async t=>{
  const {f,user,create,workspace,run}=await setup(t);
  const workflow={defaultAlerts:[5],nodes:[
    step('start',{recordFields:[field],flow:{condition:{label:'Q',op:'manual',value:'yes'}}}),
    step('review',{mode:'after',base:'start',flow:{path:'yes'}}),
    step('fixed',{mode:'fixed',fixed:'2027-03-21T14:30',alerts:[0],alertOverride:true})
  ]};
  const {id}=await create({project:'来源项目',workflow,customOnly:true});
  const {docs:{draft,guide}}=await workspace(id);
  assert.equal(draft.nodes[0].flow.condition.value,null);
  await workspace(id,save('templates',[draft],0));
  assert.deepEqual((await run(id)).libraryInfo,[{stepCount:3,fixedCount:1,appointments:[{key:'fixed',name:'fixed',fixed:'2027-03-21T14:30'}],fieldCount:1,t0:plan}]);
  const groups=['left','right'];
  await workspace(id,save('guide',{...guide,groups,n:2,rep:3,pos:0,
    samples:{'24-A1':{status:'taken'}},log:[{who:'owner',recorded:plan,text:'private'}]}));
  draft.nodes[0].flow.condition.value='yes';
  await workspace(id,save('draft',draft));
  await f.api({...user,run:id},'timers',timer());
  const x=await run(id);
  await f.api(user,'experiments',{action:'record',id,key:x.items.find(i=>i.step==='start').key,draftVersion:x.draftVersion,
    version:x.version,status:'done',values:{length:'2.50'},flagged:true,note:'private'});
  const old=await workspace(id),before=await run(id);
  const repeat={again:true,source:id,sourceVersion:before.draftVersion,sourceGuideVersion:before.docsVersion,
    name:'再做一次',plan:'2027-04-10T09:00'};
  const next=await create({...repeat,project:'目标项目',shiftFixed:true});
  const {docs}=await workspace(next.id);
  assert.deepEqual(docs.guide.groups,groups);
  assert.equal(docs.guide.rep,3);
  assert.equal(docs.guide.customOnly,true);
  assert.deepEqual(docs.guide.samples,{});
  assert.deepEqual(docs.guide.log,[]);
  assert.notEqual(docs.guide.id,guide.id);
  assert.notEqual(docs.draft.id,draft.id);
  assert.equal(docs.draft.t0,repeat.plan);
  assert.equal(docs.draft.nodes[2].fixed,'2027-04-11T15:30');
  assert.deepEqual(docs.draft.defaultAlerts,[5]);
  assert.deepEqual(docs.draft.nodes[0].recordFields,[field]);
  assert.equal(docs.draft.nodes[0].flow.condition.value,null);
  assert.equal(docs.templates,undefined);
  const after=await run(next.id);
  assert.equal(after.project,'目标项目');
  assert.equal(before.project,'来源项目');
  assert.equal(after.pending,1);
  assert.equal(after.clockCount,0);
  assert.deepEqual(after.items.map(i=>i.step),['start','fixed']);
  assert(after.items.every(i=>!i.done&&!i.flagged&&!i.revision));
  assert.deepEqual((await f.api(user,'experiments?records='+next.id)).history,[]);
  const unshifted=await create(repeat);
  assert.equal((await workspace(unshifted.id)).docs.draft.nodes[2].fixed,'2027-03-21T14:30');
  const template=await create({source:id,sourceVersion:1,template:0,plan:repeat.plan,shiftFixed:true,customOnly:true});
  assert.equal((await workspace(template.id)).docs.draft.nodes[2].fixed,'2027-04-11T15:30');
  await f.lab.close();f.start();
  assert.deepEqual(await workspace(id),old);
  assert.deepEqual(await run(id),before);
  assert.deepEqual((await workspace(next.id)).docs,docs);
});

test('repeat checks source account, versions and date bounds before writing anything',async t=>{
  const {f,user,create,runs}=await setup(t);
  const {id}=await create({workflow:{nodes:[step('pin',{mode:'fixed',fixed:'2027-03-24T15:00'})]}});
  const params={again:true,source:id,sourceVersion:1};
  const before=await runs();
  await create({...params,sourceVersion:undefined},400);
  await create({...params,sourceVersion:0},409);
  await create({...params,sourceGuideVersion:0},409);
  await create({...params,template:0},400);
  await create({...params,shiftFixed:true,plan:'2100-12-31T18:00'},400);
  const {generated}=await f.api(user,'accounts',{action:'create',username:'second'});
  const other=await f.login('second',generated);
  await f.api(other,'experiments',{action:'create',name:'foreign',...params},404);
  assert.deepEqual(await runs(),before);
  await f.api(user,'experiments',{action:'trash',id,version:1});
  await create(params,404);
  const legacy=await create({});
  const repeat=await create({again:true,source:legacy.id,sourceVersion:0});
  assert.equal((await runs()).find(x=>x.id===repeat.id).items.length,8);
});
