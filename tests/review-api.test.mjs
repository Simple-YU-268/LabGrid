import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixture} from './lab-fixture.mjs';

const field={id:'width',type:'number',label:'宽度',unit:'mm',required:false,min:0,max:50,precision:1};
async function setup(t){
  const f=fixture(t),user=await f.login();
  const post=body=>f.api(user,'experiments',body);
  const at=id=>({...user,run:id});
  const summary=async id=>(await f.api(user,'experiments')).runs.find(r=>r.id===id);
  async function create(day){
    const plan='2027-04-0'+day+'T09:00';
    const node={key:'read',name:'核对',mode:'relative',kind:1,base:'',offset:0,details:'',
      count:6,len:15,gap:60,fixed:plan,recordFields:[field]};
    const {id}=await post({action:'create',plan,name:'同名批次',project:'测试',customOnly:true,workflow:{nodes:[node]}});
    return id
  }
  const review=(id,others=[],status=200)=>f.api(at(id),'report?review=1'+
    others.map(x=>'&compare='+encodeURIComponent(x)).join(''),undefined,status);
  const write=(run,index,extra={})=>post({action:'record',id:run.id,key:run.items[index].key,base:0,
    draftVersion:run.draftVersion,status:'done',values:{},flagged:false,note:'',...extra});
  return {f,user,summary,post,create,review,write,at}
}

test('review uses current versions, explicit times and one anomaly per affected round',async t=>{
  const {f,create,summary,review,write,at}=await setup(t);
  const id=await create(1),run=await summary(id);
  await write(run,0,{values:{width:'9'},note:'旧版备注',flagged:true,
    actualStart:'2027-04-01T09:04',actualEnd:'2027-04-01T09:24'});
  await write(run,1,{values:{width:'3'},note:'检查数值',flagged:true,
    actualStart:'2027-04-01T10:00',actualEnd:'2027-04-01T10:12'});
  await write(run,2,{values:{width:'7'},flagged:true,status:'open',note:'待复核'});
  await write(run,3,{status:'skip',flagged:true,reason:'跳过本轮'});
  await write(run,4,{status:'skip',reason:'无记录'});
  await write(run,5,{note:'仅报告可见'});
  assert.equal((await review(id)).batches[0].anomalies.length,5);
  await write(run,0,{base:1,reason:'已更正',values:{width:'0'}});
  const before=await f.api(at(id),'report');
  const {generated,batches}=await review(id);
  assert.ok(Number.isSafeInteger(generated));
  assert.equal(batches.length,1);
  const [b]=batches;
  assert.deepEqual([b.total,b.completed,b.skipped,b.timed,b.delayed],[6,3,2,2,1]);
  assert.deepEqual([b.plannedMinutes,b.actualMinutes],[30,32]);
  assert.deepEqual(b.steps,[{key:'read',title:'核对',count:2,median:16,planned:15}]);
  assert.deepEqual(b.anomalies.map(x=>[x.key,x.status,x.flagged,x.note,x.reason]),[
    [run.items[1].key,'done',true,'检查数值',''],
    [run.items[2].key,'open',true,'待复核',''],
    [run.items[3].key,'skip',true,'','跳过本轮'],
    [run.items[4].key,'skip',false,'','无记录']
  ]);
  assert.ok(b.anomalies.every(x=>x.version===1&&x.stamp>0&&x.title));
  assert.deepEqual(b.metrics.map(x=>[x.round,x.label,x.unit,x.mean,x.n]).sort(),[[1,'宽度','mm',0,1],[2,'宽度','mm',3,1]]);
  assert.doesNotMatch(JSON.stringify(b),/旧版备注|仅报告可见|已更正|"values"|"actor"|"files"|"draft"|"timers"|"guide"/);
  const after=await f.api(at(id),'report');
  assert.deepEqual(after.records,before.records);
  assert.deepEqual(after.run,before.run);
  assert.equal(after.batches,undefined)
});

test('retired rounds stay in the original report but leave timing, exceptions and metrics together',async t=>{
  const {f,create,summary,review,write,at}=await setup(t);
  const id=await create(1),run=await summary(id);
  await write(run,0,{status:'open',note:'普通草稿',values:{width:'8'}});
  await write(run,5,{flagged:true,note:'旧步骤',values:{width:'4'},
    actualStart:'2027-04-01T14:00',actualEnd:'2027-04-01T14:08'});
  const workspace=body=>f.api(at(id),'workspace',body);
  const {docs:{draft}}=await workspace();
  draft.nodes[0].count=1;
  await workspace({key:'draft',value:draft,version:run.draftVersion,mutation:randomUUID()});
  const [b]=(await review(id)).batches;
  assert.deepEqual([b.total,b.completed,b.timed,b.plannedMinutes,b.actualMinutes],[1,0,0,0,0]);
  assert.deepEqual([b.anomalies,b.metrics,b.steps],[[],[],[]]);
  assert.doesNotMatch(JSON.stringify(b),/普通草稿|旧步骤/);
  assert.equal((await f.api(at(id),'report')).records.length,2)
});

test('compare preserves ordered IDs and rejects invalid, deleted and foreign batches without partial data',async t=>{
  const {f,user,create,summary,review,post,write,at}=await setup(t);
  const a=await create(1),b=await create(2),c=await create(3),d=await create(4);
  await write(await summary(c),0,{flagged:true,note:'第三个批次'});
  await post({action:'archived',id:c,version:(await summary(c)).version});
  const response=await f.raw(at(b),'/api/report?review=1&compare='+c+'&compare='+a+'&compare='+d);
  assert.match(response.headers.get('cache-control'),/no-store/);
  const {batches}=await response.json();
  assert.deepEqual(batches.map(x=>x.id),[b,c,a,d]);
  assert.deepEqual(batches.map(x=>x.anomalies.length),[0,1,0,0]);
  assert.equal(batches[1].state,'archived');
  assert.equal(batches[1].anomalies[0].note,'第三个批次');
  for(const ids of [[a],[b,b],[''],[' '],[b,c,d,'owner']])
    assert.deepEqual(Object.keys(await review(a,ids,400)),['error']);
  for(const q of ['review=0','review=1&review=1','compare='+a])
    await f.api(at(b),'report?'+q,undefined,400);
  await f.api(at(a),'report?review=1',{},405);
  await post({action:'trash',id:a,version:(await summary(a)).version});
  await review(a,[],404);
  const {generated}=await f.api(user,'accounts',{action:'create',username:'reviewguest'});
  const other=await f.login('reviewguest',generated);
  const foreign=(await f.api(other,'experiments')).runs[0].id;
  for(const bad of [a,foreign,'unknown']){
    const error=await review(c,[b,bad],404);
    assert.deepEqual(Object.keys(error),['error']);
    assert.doesNotMatch(error.error,/同名批次|第三个批次/)
  }
  await f.api({...other,run:c},'report?review=1',undefined,404);
  const empty=await f.api(other,'report?review=1');
  assert.equal(empty.batches[0].id,foreign);
  assert.deepEqual(empty.batches[0].metrics,[])
});

test('renaming a step cannot align old values, even after a correction or a legacy save',async t=>{
  const {f,summary,write,review,at,create,post}=await setup(t);
  const a=await create(1),b=await create(2);
  const rename=async name=>{
    const {docs:{draft}}=await f.api(at(b),'workspace');
    draft.nodes[0].name=name;
    await f.api(at(b),'workspace',{key:'draft',value:draft,version:(await summary(b)).draftVersion,mutation:randomUUID()})
  };
  await rename('测量后');
  await write(await summary(a),0,{values:{width:'10'}});
  await write(await summary(b),0,{values:{width:'14'}});
  const before=await f.api(at(b),'report');
  assert.equal((await review(b)).revision,before.revision);
  assert.deepEqual(await f.api(at(b),'report?known='+before.revision),{revision:before.revision,unchanged:true});
  await rename('核对');
  const check=async()=>{
    const {batches}=await review(a,[b]);
    assert.equal(batches[0].metrics.length,1);
    assert.equal(batches[1].metrics.length,0);
    assert.match(batches[1].unmatched[0].recorded,/测量后/);
    assert.equal(batches[1].unmatched[0].current,'核对')
  };
  await check();
  const after=await f.api(at(b),'report?known='+before.revision);
  assert.notEqual(after.revision,before.revision);
  const item=(await summary(b)).items[0];
  await post({action:'record',id:b,key:item.key,base:item.revision,draftVersion:after.run.draftVersion,
    correction:{fieldId:'width',previous:'14',value:'16',unit:'mm'},reason:'核实读数'});
  await check();
  const current=await f.api(at(b),'report?known='+after.revision);
  assert.equal(current.records[0].values.width,'16');
  assert.equal(current.revision,(await review(b)).revision);
  // Pre-5.14.1 records only have the title stored with their execution.
  f.lab.db.prepare("UPDATE lab_execution SET title=?,snapshot=json_remove(snapshot,'$.sourceTitle','$.stepName','$.sourceDraft') WHERE experiment=?").run('测量后 · 第 1 轮',b);
  await check()
});

test('historical names survive a changed repeat count without conflating a literal round suffix',async t=>{
 const {f,summary,write,review,at,create}=await setup(t);
 const id=await create(1);
 await write(await summary(id),0,{values:{width:'4'}});
 f.lab.db.prepare("UPDATE lab_execution SET snapshot=json_remove(snapshot,'$.sourceTitle','$.stepName','$.sourceDraft') WHERE experiment=?").run(id);
 const workspace=body=>f.api(at(id),'workspace',body);
 const {docs:{draft}}=await workspace();
 draft.nodes[0].count=1;
 const save=async()=>workspace({key:'draft',value:draft,version:(await summary(id)).draftVersion,mutation:randomUUID()});
 await save();
 assert.equal((await review(id)).batches[0].metrics[0].mean,4);
 draft.nodes[0].name='核对 · 第 1 轮';
 await save();
 const {unmatched,metrics}=(await review(id)).batches[0];
 assert.equal(metrics.length,0);
 assert.equal(unmatched[0].recorded,'核对')
});

test('detail decodes only the selected round, while unrelated corrections still invalidate its token',async t=>{
 const {f,user,summary,write,review,create,at}=await setup(t);
 const id=await create(1),run=await summary(id);
 for(let i=0;i<run.items.length;i++)await write(run,i,{values:{width:String(i)},note:'轮次'+i});
 const key=JSON.stringify(['核对',5,'number','宽度','mm','']);
 const detail=(token,status=200)=>f.api(user,'results',{action:'reviewSource',links:[id],key,token},status);
 const {token}=await review(id);
 const parsed=[];
 const parse=JSON.parse;
 const mock=t.mock.method(JSON,'parse',(...args)=>{
  const value=parse(...args);
  if(value?.note?.startsWith('轮次'))parsed.push(value.note);
  return value
 });
 const {batches:[{value}]}=await detail(token);
 mock.mock.restore();
 assert.deepEqual(parsed,['轮次4']);
 assert.deepEqual([value.task,value.mean,value.version],[run.items[4].key,4,1]);
 await write(run,0,{base:1,values:{width:'9'},reason:'复核'});
 await detail(token,409);
 // Even an empty same-name step makes the selected round ambiguous. It
 // participates in name resolution despite having no snapshot to read.
 const {docs:{draft}}=await f.api(at(id),'workspace');
 draft.nodes.push({...draft.nodes[0],key:'another',count:1,offset:480});
 await f.api(at(id),'workspace',{key:'draft',version:run.draftVersion,value:draft,mutation:randomUUID()});
 const updated=await review(id);
 assert.equal(updated.batches[0].ambiguous,6);
 await detail(updated.token,409)
});

test('review preserves legacy completions and the experiment ordering of deferred exceptions',async t=>{
 const {f,summary,write,review,create}=await setup(t);
 const id=await create(1),run=await summary(id);
 f.lab.db.prepare('INSERT INTO lab_task_marks VALUES(?,?,?)').run(id,run.items[5].key,Date.now());
 await write(run,0,{status:'open',flagged:true,defer:'2027-04-01T12:30'});
 await write(run,1,{flagged:true,actualStart:'2027-04-01T10:01',actualEnd:'2027-04-01T10:14'});
 const {items,timing}=await summary(id);
 const {batches:[batch]}=await review(id);
 assert.equal(batch.completed,2);
 assert.equal(batch.drafts,1);
 for(const k of ['timed','completed','plannedMinutes','actualMinutes','delayed'])assert.equal(batch[k],timing[k]);
 assert.deepEqual(batch.anomalies.map(a=>a.key),items.filter(i=>i.flagged).map(i=>i.key));
 assert.deepEqual(batch.anomalies.map(a=>a.key),[run.items[1].key,run.items[0].key])
});
