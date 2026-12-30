import test from 'node:test';
import assert from 'node:assert/strict';
import {Schedule as S} from '../server/schedule.mjs';
import {agenda} from '../server/ical-feed.ts';
import '../public/planner.js';

const plan='2029-05-08T09:00',unit=60000;
const ms=n=>Date.parse(plan+':00+08:00')+n*unit;
const time=n=>S.time(S.minute(plan)+n);
const node=(key,extra={})=>({key,name:key,mode:'relative',base:'',kind:1,offset:0,len:20,
 details:'',alerts:[5],count:1,gap:30,fixed:plan,...extra});
const draft=(...nodes)=>({id:'example',title:'流程',revision:1,t0:plan,nodes});
const event=(a,b,extra={})=>({start:ms(a),end:ms(b),title:'其他实验',runId:'other',...extra});
const conflict=S.occupancyConflict;
function shift(d,mode='avoid',items=[],delay=30,j=0){
 return S.reschedule(d,[...agenda(null,d),...items],{key:JSON.stringify([d.id,'A',j]),start:ms(delay),mode})
}
const suggest=(d,items=[],preferences={})=>LabPlanner.suggest({draft:d,items,preferences,guide:{plan,customOnly:true},now:ms(-120)});

test('full, split and unattended work use the same half-open spans, including cross-day clipping',()=>{
 const split=event(0,60,{presence:'edges'});
 assert.deepEqual(S.occupancy(split),[{start:ms(0),end:ms(5),equipment:''},{start:ms(55),end:ms(60),equipment:''}]);
 assert.equal(conflict(split,event(5,55)),'');
 assert.equal(conflict(split,event(54,56)),'到场时间重叠');
 assert.equal(conflict(split,event(0,10),ms(5),ms(10)),'');
 assert.equal(conflict(event(0,60),event(0,10)),'到场时间重叠');
 assert.equal(conflict(event(0,60,{presence:'none'}),event(0,10)),'');
 assert.equal(S.occupancy(event(0,8,{presence:'edges'})).length,1);
 assert.equal(conflict(event(0,60),event(60,61)),'');
 assert.equal(conflict(event(0,60),event(5,7,{done:true})),'');
 assert.equal(conflict(event(0,60),event(5,7,{group:'倒计时'})),'');
 const overnight=event(870,960,{presence:'edges'});
 assert.equal(conflict(overnight,event(870,925),ms(900),ms(1200)),'');
 assert.equal(conflict(overnight,event(905,960),ms(900),ms(1200)),'到场时间重叠')
});

test('a device remains occupied throughout unattended time and even in a parallel lane',()=>{
 const shared={equipment:'仪器 A',presence:'none',lane:'x',runId:'one'};
 const first=event(0,30,{...shared,step:'A'});
 assert.match(conflict(first,event(10,20,{...shared,step:'B'})),/设备.*仪器 A/);
 assert.equal(conflict(first,event(10,20,{...shared,equipment:'仪器 B'})),'');
 const a={...first,presence:'full'};
 const b={...a,step:'B',equipment:'仪器 B'};
 assert.equal(conflict(a,b),'');
 assert.match(conflict(a,{...b,runId:'two'}),/到场/);
 const d=draft(node('A',{...shared}),node('B',{...shared,base:'A',mode:'parallel'}));
 assert.equal(S.calc(d).pairs.length,1);
 assert.equal(suggest(d).current.conflicts,2);
 assert.match(suggest(d).current.events[1].conflict,/仪器 A/);
 assert.equal(suggest(d).candidates.length,0);
 d.nodes[1].equipment='仪器 B';
 assert.equal(S.calc(d).pairs.length,0);
 assert.equal(suggest(d).current.conflicts,0)
});

test('presence-only windows score attendance, while independent device reservations block the entire duration',()=>{
 const d=draft(node('A',{presence:'edges',len:1440,equipment:'仪器 X'}));
 const middle=event(20,1430);
 assert.equal(suggest(d,[middle]).current.conflicts,0);
 assert.equal(suggest(d,[middle]).current.night,0);
 d.nodes[0].presence='full';
 assert.equal(suggest(d,[middle]).current.night,1);
 d.nodes[0].presence='none';
 const occupied=suggest(d,[{...middle,presence:'none',equipment:'仪器 X'}]);
 assert.equal(occupied.current.night,0);
 assert.equal(occupied.current.conflicts,1);
 assert.equal(occupied.candidates[0].start,time(1430));
 const free=suggest(d,[{...middle,equipment:'仪器 Y'}]);
 assert.equal(free.candidates[0].start,plan)
});

test('avoid searches the two edge windows together without shifting past a free interval',()=>{
 const d=draft(node('A',{len:60,presence:'edges'}));
 const items=[event(70,80),event(25,30)];
 // Requested first 15–20, last 70–75. Moving last to 80 makes first 25–30 busy.
 const r=shift(d,'avoid',items,15);
 assert.equal(r.changes[0].to,ms(30));
 assert.equal(r.changes[0].end,ms(90));
 assert.equal(suggest(d,[event(0,15),...items]).candidates[0].start,time(30));
 d.nodes[0].presence='none';
 assert.equal(shift(d,'avoid',items,15).changes[0].to,ms(15));
 d.nodes[0].equipment='设备';
 assert.equal(shift(d,'avoid',[event(20,50,{equipment:'设备'})],15).changes[0].to,ms(50))
});

test('clock preserves other rounds, strict gaps prevent partial or stretched changes',()=>{
 const series=draft(node('A',{timing:'clock',count:3}));
 const clock=shift(series,'follow',[],15);
 assert.equal(clock.changes.length,1);
 assert.match(clock.warnings.join(),/原时刻/);
 series.nodes[0].timing='strict';
 assert.equal(shift(series,'single',[],15).blocked,true);
 assert.deepEqual(shift(series,'follow',[],15).changes.map(c=>c.to),[ms(15),ms(45),ms(75)]);
 assert.equal(shift(series,'follow',[],45,1).blocked,true);
 const d=draft(node('A'),node('B',{timing:'strict',mode:'after',base:'A',offset:5}));
 const rejected=shift(d,'avoid',[event(60,80)]);
 assert.equal(rejected.blocked,true);
 assert.deepEqual(rejected.changes,[]);
 assert.match(rejected.warnings.join(),/严格间隔/);
 assert.equal(shift(d,'follow').changes.at(-1).to,ms(55))
});

test('only known resource settings and trimmed equipment names are allowed',()=>{
 for(const invalid of [{presence:'maybe'},{presence:null},{timing:'unbounded'},{equipment:' X'},{equipment:'X\nY'},
   {equipment:'a'.repeat(41)},{equipment:123}])assert.throws(()=>S.calc(draft(node('A',invalid))));
 assert.doesNotThrow(()=>S.calc(draft(node('A',{equipment:'',timing:'flexible',presence:'full'}))))
});

test('avoiding a sibling clash must not stretch a strict gap after a stationary join',()=>{
 const step=(k,opt={})=>node(k,{len:10,...opt});
 const d=draft(step('A'),step('L',{offset:20}),step('E',{mode:'after',base:'A',offset:20}),
   step('C',{mode:'after',base:'A',flow:{wait:['L']},presence:'none'}),
   step('D',{mode:'after',base:'C',timing:'strict'}));
 const r=shift(d,'avoid',[],10);
 assert.equal(r.blocked,true);
 assert.deepEqual(r.changes,[]);
 assert.match(r.warnings.join(),/严格间隔/)
});

test('minimise visits by joining adjacent tasks and exclude equipment-only occupancy',()=>{
 const d=draft(node('A'),node('B',{mode:'fixed',fixed:time(60)}),node('C',{offset:120,equipment:'A',presence:'none'}));
 const {current,candidates}=suggest(d);
 assert.equal(current.visits,2);
 assert.equal(candidates[1].label,'减少到场');
 assert.equal(candidates[1].start,time(40));
 assert.equal(candidates[1].visits,1);
 assert.equal(suggest(draft(node('A',{len:80,presence:'edges'}))).current.visits,2);
 assert.equal(suggest(draft(node('A',{presence:'none'}))).current.visits,0)
});
