import test from 'node:test';
import assert from 'node:assert/strict';
import '../public/schedule.js';
import '../public/calendar-model.js';
const C=globalThis.LabCalendar,day=86400000,m=60000;
const task=(id,start,end)=>({start:start*m,end:end*m,run:{id},step:id});
test('day boundaries, hidden calendars and persistent event identities',()=>{
 const a=task('one',1410,1500),b=task('two',1470,1500),c=task('three',1500,1510);
 const groups=C.slices([a,b,c],0,2*day,t=>Math.floor(t/day)*day);
 assert.deepEqual(groups.get(0),[a]);
 assert.equal(groups.get(day)[0],a);
 assert.equal(C.conflicts([b,c,a],day,day*2).get(a),b);
 assert.equal(C.conflicts([a,b,c],0,day).size,0);
 assert.equal(C.conflicts([a,c],day,day*2).size,0);
 assert.equal(C.late(a,day),false);assert.equal(C.late(a,1500*m),true);
 assert.equal(C.intersects(task('event',1440,1440),0,day),false)
});
test('same-lane parallels and completed tasks do not block appointments',()=>{
 const a={...task('x',0,10),lane:'a'};
 assert.equal(C.conflicts([a,{...a,step:'parallel'},{...a,done:true},{...a,group:'倒计时'}],0,day).size,0);
 assert.equal(C.conflicts([a,{...a,run:{id:'another'}}],0,day).size,2)
});
test('overnight waiting blocks only edge attendance and the named equipment, even in parallel',()=>{
 const waiting={...task('x',1410,1500),presence:'edges',equipment:'A',lane:'a'};
 const next={...task('y',1470,1480),equipment:'B'};
 const overlap=other=>C.conflicts([waiting,other],day,day*2).size;
 assert.equal(overlap(next),0);
 assert.equal(overlap({...next,start:1498*m,end:1505*m}),2);
 assert.equal(overlap({...next,equipment:'A',presence:'none'}),2);
 assert.equal(overlap({...next,run:waiting.run,lane:'a',equipment:'A'}),2);
 assert.equal(overlap({...next,start:1500*m,end:1520*m,equipment:'A'}),0)
});
