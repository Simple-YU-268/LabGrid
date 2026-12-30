import test from 'node:test';
import assert from 'node:assert/strict';
import {Schedule as S} from '../server/schedule.mjs';
import {agenda} from '../server/ical-feed.ts';

const t0='2027-01-05T09:00';
const ms=n=>Date.parse(t0+':00+08:00')+n*60000;
const id=(step,j=0)=>JSON.stringify(['trial',step,j]);
const node=(key,extra={})=>({key,name:key,mode:'relative',base:'',kind:1,offset:0,len:20,
 details:'',alerts:[5],count:1,gap:30,fixed:t0,...extra});
const after=(key,base,extra={})=>node(key,{mode:'after',base,...extra});
const draft=(...nodes)=>({id:'trial',title:'延期演示',revision:1,t0,nodes});
const booking=node('booking',{name:'会议',mode:'fixed',fixed:'2027-01-05T10:00'});
function plan(doc,items,mode,d=30,key=id('A')){
 return S.reschedule(doc,items,{key,start:ms(d),mode})
}
const starts=r=>r.changes.map(c=>[c.title,(c.to-ms(0))/60000]);

test('single delay flags dependency inversion even without overlap, follow preserves appointments, avoid finds a free interval',()=>{
 const d=draft(node('A'),after('B','A',{len:15}),booking),items=agenda(null,d);
 const before=structuredClone({d,items});
 const single=plan(d,items,'single',90);
 assert.deepEqual(starts(single),[['A',90]]);
 assert.match(single.warnings.join(),/早于/);
 const follow=plan(d,items,'follow');
 assert.deepEqual(starts(follow),[['A',30],['B',50]]);
 assert.match(follow.warnings.join(),/会议/);
 const avoid=plan(d,items,'avoid');
 assert.equal(avoid.blocked,false);
 assert.deepEqual(avoid.changes,[
  {key:id('A'),title:'A',from:ms(0),to:ms(30),end:ms(50)},
  {key:id('B'),title:'B',from:ms(20),to:ms(80),end:ms(95)}
 ]);
 assert.deepEqual(starts(plan(d,items,'avoid',25)),[['A',25],['B',45]]);
 assert.deepEqual(starts(plan(d,items,'avoid',50)),[['A',80],['B',100]]);
 assert.deepEqual({d,items},before)
});

test('the latest active predecessor controls a join, parallel lanes overlap, and existing slack is retained',()=>{
 const d=draft(after('join','A',{flow:{wait:['peer','other']},offset:5}),node('other',{len:120}),
  node('peer',{mode:'parallel',base:'A',offset:5,len:45}),node('A'));
 const items=agenda(null,d);
 assert.deepEqual(starts(plan(d,items,'follow')), [['A',30],['peer',35]]);
 assert.deepEqual(starts(plan(d,items,'follow',90)), [['A',90],['peer',95],['join',145]]);
 Object.assign(items.find(x=>x.step==='join'),{start:ms(200),end:ms(220)});
 assert.deepEqual(starts(plan(d,items,'follow',90)),[['A',90],['peer',95]]);
 assert.deepEqual(starts(plan(d,items,'avoid',120)),[['A',120],['peer',125]])
});

test('later rounds preserve minimum gaps across skipped occurrences, no writes to completed records',()=>{
 const d=draft(node('A',{count:4}),after('B','A',{offset:7}),after('C','B'));
 const items=agenda(null,d);
 items[2].status='skip';
 items.at(-1).done=true;
 const r=plan(d,items,'follow',45,id('A',1));
 assert.deepEqual(starts(r),[['A · 第 2 轮',45],['A · 第 4 轮',105],['B',132]]);
 assert.match(r.warnings.join(),/已完成/);
 assert.throws(()=>plan(d,items,'single',150,id('A',2)));
 assert.throws(()=>plan(d,items,'follow',180,id('C')));
 assert.deepEqual(starts(plan(d,items,'single',45,id('A',1))),[['A · 第 2 轮',45]])
});

test('pending paths stay pending; only active paths and their joins are moved',()=>{
 const d=draft(node('A',{flow:{condition:{op:'manual',label:'复核',value:null}}}),
  after('yes','A',{flow:{path:'yes'}}),after('no','A',{flow:{path:'no'}}),
  after('join','yes',{flow:{wait:['no']},len:0}),after('end','join'));
 assert.deepEqual(starts(plan(d,agenda(null,d),'follow')),[['A',30]]);
 d.nodes[0].flow.condition.value='no';
 assert.deepEqual(starts(plan(d,agenda(null,d),'avoid')),[['A',30],['no',50],['join',70],['end',70]])
});

test('other experiments with duplicate step and lane IDs occupy time without receiving changes, including overnight',()=>{
 const d=draft(node('A'),after('B','A',{len:15}));
 const items=agenda(null,d);
 items.push({...items[0],runId:'other',start:ms(20),end:ms(45)},
  {...items[0],runId:'other',start:ms(35),end:ms(70)},
  {group:'倒计时',start:ms(72),end:ms(73)},
  {...items[1],runId:'other',done:true,start:ms(75),end:ms(90)},
  {...items[1],runId:'other',start:ms(870),end:ms(960)});
 assert.deepEqual(starts(plan(d,items,'avoid')), [['A',70],['B',90]]);
 assert.deepEqual(starts(plan(d,items,'avoid',930)), [['A',960],['B',980]])
});

test('reject invalid targets and dates; an out-of-range chain never offers a partial commit',()=>{
 const d=draft(node('A'),after('B','A'),booking),items=agenda(null,d);
 for(const [key,mode,delay] of [[id('booking'),'single',70],[id('missing'),'follow',30],
   [id('A'),'wrong',30],[id('A'),'avoid',0],[id('A'),'single',0.5],[id('A'),'single',NaN]]){
  assert.throws(()=>plan(d,items,mode,delay,key))
 }
 const r=S.reschedule(d,items,{key:id('A'),start:Date.parse('2100-12-31T23:30+08:00'),mode:'follow'});
 assert.equal(r.blocked,true);
 assert.deepEqual(r.changes,[])
});

test('a previously deferred sibling with slack must not collide with a newly shifted task',()=>{
 const d=draft(node('A'),after('B','A'),after('C','A'));
 const items=agenda(null,d);
 Object.assign(items.find(x=>x.step==='C'),{start:ms(40),end:ms(60)});
 const avoid=plan(d,items,'avoid',10);
 assert.deepEqual(starts(avoid),[['A',10],['B',30],['C',50]]);
 assert.equal(avoid.warnings.length,0);
 assert.match(avoid.notices.join(),/已避开/);
 assert.match(plan(d,items,'follow',10).warnings.join(),/重叠/)
});
