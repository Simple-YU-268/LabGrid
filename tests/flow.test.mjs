import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {randomUUID} from 'node:crypto';
import {Schedule as S} from '../server/schedule.mjs';
import {agenda} from '../server/ical-feed.ts';
import {valid} from '../server/workspace.mjs';
import {fixture} from './lab-fixture.mjs';

const start='2027-02-01T09:00';
const node=(key,opt={})=>({key,name:key,mode:'relative',base:'',kind:1,offset:0,len:10,
  details:'',alerts:[5],count:1,gap:30,fixed:start,...opt});
const after=(key,base,opt={})=>node(key,{mode:'after',base,...opt});
const doc=(...nodes)=>({id:'project',title:'Test',revision:1,t0:start,nodes});
const condition=(value=null)=>({label:'Private question',op:'manual',value});
const fork=(value=null)=>doc(
  node('initial',{flow:{condition:condition(value)}}),
  after('accept','initial',{len:20,flow:{path:'yes'}}),
  after('reject','initial',{len:60,flow:{path:'no'}}),
  after('join','accept',{flow:{wait:['reject']}}),
  after('review','join'));
const byKey=(x,k)=>S.calc(x).blocks.find(b=>b.key===k);
const visible=d=>S.calc(d).list.map(x=>x.key);
const scripts=name=>readFileSync(new URL('../public/'+name,import.meta.url),'utf8');
const merge=runInNewContext(scripts('schedule.js')+'\n'+scripts('workspace-merge.js')+'\nLabMerge.merge;');
const exportICS=runInNewContext(scripts('editor-ics.js')+'\neditorICS;',{TextEncoder});
const save=(value,version=0)=>({value,key:'draft',version,mutation:randomUUID()});

test('unresolved and excluded routes do not leak tasks, alerts or local calendar events',()=>{
  const plan=fork();
  assert.deepEqual(visible(plan),['initial']);
  assert.equal(S.calc(plan).pending.length,1);
  assert.equal(S.calc(plan).alerts.length,1);
  assert.equal(agenda(null,plan).length,1);
  assert.equal(byKey(plan,'review').state,'pending');
  for(const [v,branch,omitted,t] of [['yes','accept','reject','09:30'],['no','reject','accept','10:10']]){
    const next=fork(v),p=S.calc(next);
    assert.deepEqual(visible(next),['initial',branch,'join','review']);
    assert.equal(byKey(next,omitted).state,'skipped');
    assert.equal(S.time(byKey(next,'join').begin).slice(-5),t);
    const text=exportICS(p.list,next.title,next.id,next.revision);
    assert.ok(text.includes(branch)&&!text.includes(omitted));
    assert.equal(p.alerts.length,4);
  }
});

test('nested routes, numeric comparisons including zero and deterministic order',()=>{
  for(const [op,value,expected] of [['eq',0,'yes'],['gte',0,'yes'],['lte',0,'yes'],['gt',0,'no'],['lt',-1,'yes'],['lt',1,'no']]){
    const c={op,value,threshold:0,label:'input'};
    assert.equal(S.outcome(c),expected);
    const d=fork('yes');
    d.nodes[1].flow.condition=c;
    d.nodes.push(after('nested','accept',{flow:{path:'yes'}}));
    assert.equal(visible(d).includes('nested'),expected==='yes');
    d.nodes.reverse();assert.equal(visible(d).includes('nested'),expected==='yes');
    d.nodes.find(n=>n.key==='initial').flow.condition.value='no';
    assert.equal(byKey(d,'nested').state,'skipped');
  }
});

test('parallel tasks start with their anchor, wait for the last repetition, recompute dependencies only',()=>{
  const d=doc(node('base'),node('peer',{mode:'parallel',base:'base',count:2}),
    after('join','base',{flow:{wait:['peer']},offset:5}),after('end','join'),
    node('fixed',{mode:'fixed',fixed:'2027-02-01T20:00'}));
  const before=S.calc(d);
  assert.equal(before.pairs.length,0);
  assert.equal(byKey(d,'peer').begin,byKey(d,'base').begin);
  assert.equal(byKey(d,'join').begin-before.t0,45);
  const edited=S.adjustment(d,'base','2027-02-01T09:30',60);
  assert.equal(byKey(edited,'join').begin-before.t0,95);
  assert.equal(byKey(edited,'fixed').begin,byKey(d,'fixed').begin);
  assert.equal(S.changes(before,S.calc(edited)).length,5);
  assert.equal(d.nodes[0].len,10);
  assert.throws(()=>S.adjustment(d,'peer','2027-02-01T08:00',5));
  const id=S.independent(d,'peer',1);
  assert.deepEqual(d.nodes.find(x=>x.key==='join').flow.wait,[id]);
  assert.equal(byKey(d,'join').begin-before.t0,45);
  S.detach(d,id);
  assert.equal(byKey(d,'join').begin-before.t0,15);
});

test('invalid graph edits, dangling branches, cycles, invalid numeric input and repeated join keys fail closed',()=>{
  const bad=[
    d=>d.nodes[0].mode='parallel',
    d=>d.nodes[0].flow.condition.op='script',
    d=>d.nodes[0].flow.condition.value='untrusted',
    d=>d.nodes[0].flow.condition={label:'bad',op:'eq',threshold:Infinity,value:2},
    d=>delete d.nodes[0].flow.condition,
    d=>d.nodes[3].flow.wait=['accept'],
    d=>d.nodes[3].flow.wait=['missing'],
    d=>d.nodes[3].flow.wait=['reject','review'],
    d=>Object.assign(d.nodes[0],{mode:'parallel',base:'review'}),
    d=>d.nodes[1].flow.path='other',
    d=>d.nodes[1].flow.wait=['reject']
  ];
  for(const mutate of bad){
    const d=fork();mutate(d);
    assert.throws(()=>S.calc(d));
    assert.equal(valid('draft',d),false);
    assert.equal(valid('templates',[d]),false);
  }
  assert.throws(()=>S.detach(fork(),'initial'));
});

test('two-device edits preserve independent changes but never guess between competing decisions',()=>{
  const base=fork(),a=fork('yes'),b=fork('no');a.revision=b.revision=2;
  assert.equal(merge('draft',base,a,b).ok,false);
  const c=fork();c.nodes.at(-1).name='New';c.revision++;
  const combined=merge('draft',base,a,c);
  assert(combined.ok);
  assert.equal(combined.value.nodes[0].flow.condition.value,'yes');
  assert.equal(combined.value.nodes.at(-1).name,'New');
});

test('dashboard, history, trial, copied experiments and subscribed iCal use the same active route',async t=>{
  const f=fixture(t),u=await f.login();
  const post=(key,value,version=0,status=200)=>f.api(u,'workspace',{...save(value,version),key},status);
  await post('draft',fork());
  const info=await f.api(u,'calendar',{...await f.api(u,'calendar'),action:'enable',includeDraft:true,showNames:true});
  const read=async()=>await (await f.raw(null,info.url)).text();
  const overview=async()=>(await f.api(u,'experiments')).runs.find(x=>x.id==='owner');
  assert.equal((await overview()).pending,1);
  assert.doesNotMatch(await read(),/accept|reject|Private question/);
  await post('draft',fork('yes'),1);
  const items=(await overview()).items;
  assert.equal(items.length,4);assert(items.some(i=>i.title==='accept'));
  const first=await read();
  assert.match(first,/SUMMARY:accept/);assert.doesNotMatch(first,/reject|Private question/);
  await post('trial',{doc:fork('no'),results:{'initial-0':'完成'},seen:[],at:0});
  await post('templates',[fork('yes')]);
  const copy=await f.api(u,'experiments',{action:'create',source:'owner',template:0,name:'copy'});
  const data=await f.api({...u,run:copy.id},'workspace');
  assert.equal(data.docs.draft.nodes[0].flow.condition.value,null);
  await post('draft',fork('no'),2);
  const invalid=fork();invalid.nodes[3].flow.wait=['review'];
  await post('draft',invalid,3,400);
  await f.lab.close();f.start();
  const ws=await f.api(u,'workspace');
  assert.equal(ws.versions.draft,3);
  assert.equal(ws.docs.trial.results['initial-0'],'完成');
  assert.equal(ws.docs.trial.doc.nodes[0].flow.condition.value,'no');
  const history=await f.api(u,'workspace?history=draft&version=2');
  assert.equal(history.value.nodes[0].flow.condition.value,'yes');
  const second=await read();
  assert.match(second,/SUMMARY:reject/);assert.doesNotMatch(second,/accept|Private question/);
});
