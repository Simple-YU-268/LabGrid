import test from 'node:test';
import assert from 'node:assert/strict';
import {Schedule as S} from '../server/schedule.mjs';
import {agenda} from '../server/ical-feed.ts';
import '../public/planner.js';

const plan='2028-01-02T09:00',minute=60000,base=Date.parse(plan+':00+08:00');
const time=n=>S.time(S.minute(plan)+n);
const node=(key,extra={})=>({key,name:key,mode:'relative',base:'',kind:1,offset:0,len:20,
 details:'',alerts:[5],count:1,gap:30,fixed:plan,...extra});
const after=(key,base,extra={})=>node(key,{mode:'after',base,...extra});
const draft=(...nodes)=>({id:'trial',title:'排期',revision:1,t0:plan,nodes});
const appointment=(a,b,extra={})=>({start:base+a*minute,end:base+b*minute,runName:'其他实验',title:'预约',...extra});
const suggest=(doc,opts={})=>LabPlanner.suggest({draft:doc,guide:{plan,customOnly:true},now:base-1440*minute,...opts});
const asWall=t=>S.time(t/minute+480);
function compare(candidate,doc,shiftFixed=false,guide={plan,customOnly:true}){
 const moved=structuredClone(doc);
 if(moved){
  moved.t0=candidate.start;
  if(shiftFixed)for(const s of moved.nodes)if(s.mode==='fixed')
   s.fixed=S.time(S.minute(s.fixed)+S.minute(candidate.start)-S.minute(plan))
 }
 const key=t=>t.join(' ');
 const expected=agenda({...guide,plan:candidate.start},moved).map(i=>key([i.title,asWall(i.start),asWall(i.end)])).sort();
 assert.deepEqual(candidate.events.map(e=>key([e.title,e.start,e.end])).sort(),expected)
}

test('deadline chooses an exact latest minute without shifting the original, respecting prep before T0',()=>{
 const d=draft(node('prep',{offset:-30}),node('review',{count:3,gap:33}),after('archive','review',{offset:4,len:13}));
 const before=structuredClone(d),opts={preferences:{deadline:time(83)}};
 const {current,candidates}=suggest(d,opts);
 assert.equal(current.end,time(103));
 assert.equal(candidates[0].start,time(-20));
 assert.equal(candidates[0].end,opts.preferences.deadline);
 for(const c of [current,...candidates])compare(c,d);
 assert.deepEqual(d,before);
 const later=suggest(d,{now:base+1});
 assert.equal(later.candidates[0].start,time(31));
 const none=suggest(d,{...opts,now:base});
 assert.equal(none.candidates.length,0);
 assert.ok(none.notice)
});

test('mixed joins, parallel tasks and locked events match the canonical calendar in both modes',()=>{
 const d=draft(after('join','A',{flow:{wait:['B','peer']},offset:6}),
  node('B',{mode:'fixed',fixed:time(40),len:10}),
  node('A'),node('peer',{mode:'parallel',base:'A',len:23}));
 const items=[appointment(-30,23)];
 for(const shiftFixed of [true,false]){
  const {current,candidates}=suggest(d,{items,shiftFixed});
  assert.equal(current.end,time(76));
  assert.equal(current.events.find(e=>e.title==='B').fixed,true);
  assert.equal(candidates[0].start,time(shiftFixed?23:50));
  for(const c of candidates){
   assert.equal(c.conflicts,0);compare(c,d,shiftFixed);
   assert.equal(c.events.find(e=>e.title==='B').start,shiftFixed?time(40+S.minute(c.start)-S.minute(plan)):time(40))
  }
 }
 const only=suggest(draft(node('fixed',{mode:'fixed',fixed:time(120)})));
 assert.equal(only.candidates.length,0);
 assert.match(only.notice,/固定/)
});

test('overnight conflicts, nesting, adjacency and a clear buffer use only unfinished work',()=>{
 const d=draft(node('A'));
 const items=[appointment(-600,25),appointment(-45,-15),appointment(-30,15),
  appointment(25,200,{group:'倒计时'}),appointment(25,200,{status:'skip'}),appointment(25,200,{done:true})];
 const {current,candidates}=suggest(d,{items});
 assert.match(current.events[0].conflict,/其他实验 · 预约/);
 assert.equal(current.conflicts,1);
 assert.deepEqual(candidates.map(c=>c.start),[time(25),time(40)]);
 const back=suggest(d,{items:[appointment(41,60)],preferences:{deadline:time(61)}});
 assert.equal(back.candidates[0].start,time(21));
 assert.equal(back.candidates[0].end,time(41));
 const busy=suggest(d,{items:[appointment(-60,8*1440)]});
 assert.equal(busy.candidates.length,0);
 assert.match(busy.notice,/7 天/)
});

test('selected working window scores the entire interval and supports overnight hours',()=>{
 const d=draft(node('A'));
 const p=suggest(d,{preferences:{from:'19:00',to:'06:00'}});
 assert.equal(p.current.night,1);
 assert.deepEqual(p.candidates.map(c=>[c.start,c.night]),[[plan,1],[time(600),0]]);
 assert.equal(suggest(d,{preferences:{from:'08:00',to:'09:20'}}).current.night,0);
 assert.equal(suggest(d,{preferences:{from:'08:00',to:'09:19'}}).current.night,1);
 assert.equal(suggest(draft(node('night',{offset:890})),{preferences:{from:'20:00',to:'04:00'}}).current.night,0);
 for(const preferences of [{from:'20:00',to:'20:00'},{from:'00:76'},{deadline:'2028-02-30T09:00'},false])
  assert.throws(()=>suggest(d,{preferences}))
});

test('unresolved branches and joins stay out of previews, internal conflicts never become recommended slots',()=>{
 const d=draft(node('A',{flow:{condition:{label:'选择',op:'manual',value:null}}}),
  after('excluded','A',{flow:{path:'no'}}));
 const r=suggest(d);
 assert.equal(r.pending,1);assert.match(r.notice,/待判定/);
 assert.deepEqual(r.current.events.map(x=>x.title),['A']);
 const conflict=suggest(draft(node('repeat',{gap:10,count:2})));
 assert.equal(conflict.current.conflicts,2);
 assert.deepEqual(conflict.candidates,[]);
 assert.match(conflict.notice,/repeat/);
 const empty=suggest(undefined);
 assert.equal(empty.current.events.length,0);
 assert.equal(empty.candidates.length,0)
});

test('guide-only milestones, absolute bookings and coincident final markers match the live feed',()=>{
 for(const guide of [{plan},{plan,hplc:time(500)},{plan,seed:time(50),zero:time(120),end:time(8000)}]){
  const r=suggest(undefined,{guide});
  compare(r.current,undefined,false,guide);
  assert.equal(r.current.conflicts,0);
  for(const c of r.candidates)compare(c,undefined,false,guide)
 }
 const deadline=time(7*1440+17),r=suggest(undefined,{guide:{plan},preferences:{deadline}});
 assert.equal(r.candidates[0].end,deadline);
 assert.equal(r.candidates[0].start,time(1440+17))
});

test('bounded seven-day search handles all 500 occurrences and returns unique conflict-free choices',()=>{
 const d=draft(...Array.from({length:10},(_,i)=>node('n'+i,{offset:i*1000,count:50,gap:20,len:10})));
 const items=Array.from({length:750},(_,i)=>appointment(-i*20,-i*20+5));
 const result=suggest(d,{items});
 assert.equal(result.current.events.length,500);
 assert.ok(result.candidates.length>0&&result.candidates.length<=3);
 assert.equal(new Set(result.candidates.map(c=>c.start)).size,result.candidates.length);
 for(const c of result.candidates){
  assert.equal(c.conflicts,0);compare(c,d)
 }
});
