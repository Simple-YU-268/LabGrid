import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {executionRows} from '../server/execution-projection.mjs';
import '../public/result-model.js';
import '../public/schedule.js';
import '../public/calendar-model.js';

test('one-entry selection cache invalidates on filtering, sort, source replacement and in-place edits',()=>{
 const data={columns:[{type:'text'},{type:'number'}],rows:[['甲','2'],['甲','0'],['乙','-1'],['甲',''],['甲','1.0']]};
 const settings={query:'甲',matchColumn:-1,matchValue:'',sort:1,asc:true};
 const cache=LabResults.createSubsetCache();
 const first=cache.get(data,settings);
 assert.deepEqual(first,[1,4,0,3]);
 assert.equal(cache.get(data,{...settings}),first);
 assert.ok(Object.isFrozen(first));
 assert.deepEqual(cache.get(data,{...settings,asc:false}),[0,4,1,3]);
 assert.deepEqual(cache.get(data,{...settings,matchColumn:0,matchValue:'乙'}),[]);
 const next=structuredClone(data);
 next.rows[0][1]='-2';
 assert.deepEqual(cache.get(next,settings),[0,1,4,3]);
 next.rows[0][1]='3';cache.clear();
 assert.deepEqual(cache.get(next,settings),[1,4,0,3]);
 assert.deepEqual(LabResults.subset(next,settings),[1,4,0,3])
});

test('cached occupancy retains all conflict pairs and first partner order, including edges, parallel and devices',()=>{
 const S=LabSchedule,C=LabCalendar,m=60000;
 const all=Array.from({length:160},(_,i)=>({start:(i%13)*m,end:(i%13+1+i%9)*m,step:'s'+i,
  lane:'lane'+i%3,run:{id:'r'+i%4},presence:['edges','none','full'][i%3],
  equipment:i%4?'':'A',done:i%11===0,group:i%17===0?'倒计时':'步骤'}));
 const left=3*m,right=15*m;
 const ordered=all.filter(i=>!i.done&&i.group!=='倒计时'&&C.intersects(i,left,right)).sort((a,b)=>a.start-b.start);
 const found=new Map();
 for(const [n,i] of ordered.entries())for(const prev of ordered.slice(0,n)){
  if(C.end(prev)<=i.start||!S.occupancyConflict(i,prev,left,right))continue;
  if(!found.has(i))found.set(i,prev);
  if(!found.has(prev))found.set(prev,i)
 }
 assert.deepEqual([...C.conflicts(all,left,right)],[...found]);
 const draft=S.base('2027-01-01T08:00');
 draft.nodes=Array.from({length:5},(_,i)=>({...draft.nodes[0],key:'s'+i,mode:i===1?'parallel':'relative',base:i===1?'s0':'',
  offset:i===1?0:i*3,len:50,count:10,gap:2,presence:['edges','full','none'][i%3],equipment:i%2?'A':'',fixed:draft.t0}));
 const calc=S.calc(draft),slots=calc.list.map(x=>{
  const {lane,s}=calc.blocks.find(b=>b.key===x.key);
  return {start:x.at*m,end:x.until*m,step:x.key,lane,presence:s.presence,equipment:s.equipment}
 });
 const expected=[];
 for(const [i,a] of calc.list.entries())for(let j=i+1;j<calc.list.length&&calc.list[j].at<Math.max(a.at+1,a.until);j++)
  if(S.occupancyConflict(slots[i],slots[j]))expected.push([a,calc.list[j]]);
 assert.deepEqual(calc.pairs,expected);
 assert.deepEqual(calc.overlap,new Set(expected.flatMap(pair=>pair.map(x=>x.uid))))
});

test('SQL projection reads exact first/latest versions and preserves latest row ID order and account scope',()=>{
 const db=new DatabaseSync(':memory:');
 try{
  db.exec(`CREATE TABLE lab_experiments(id TEXT PRIMARY KEY,account TEXT,project TEXT,deleted INTEGER,name TEXT,state TEXT);
 CREATE INDEX experiments_account ON lab_experiments(account,deleted,state);
 CREATE TABLE lab_execution(id INTEGER PRIMARY KEY,experiment TEXT,task TEXT,version INTEGER,stamp INTEGER,snapshot TEXT,
 UNIQUE(experiment,task,version));CREATE INDEX execution_log ON lab_execution(experiment,id);`);
  const insert=db.prepare('INSERT INTO lab_experiments VALUES(?,?,?,?,?,?)');
  for(const row of [['a','owner','甲',null,'同名','active'],['b','owner','甲',null,'同名','archived'],
   ['c','owner','乙',null,'其他','active'],['d','other','甲',null,'同名','active'],['e','owner','甲',1,'已删除','active']])insert.run(...row);
  const record=db.prepare('INSERT INTO lab_execution VALUES(?,?,?,?,?,?)');
  const rows=[[1,'a','t',2,200],[2,'b','t',1,100],[3,'a','t',1,50],[4,'c','t',1,50],[5,'d','t',1,50],[6,'e','t',1,50],[7,'a','',1,50],[8,'a','z',1,10]];
  for(const row of rows)record.run(...row,JSON.stringify({captured:row[4]-1}));
  const summary=(account,run,project)=>[...executionRows(db,account,run,project)].map(r=>[r.id,r.version,r.entered,r.captured]);
  assert.deepEqual(summary('owner','','甲'),[[1,2,50,49],[2,1,100,99],[8,1,10,9]]);
  assert.deepEqual(summary('owner','a',null),[[1,2,50,49],[8,1,10,9]]);
  assert.deepEqual(summary('owner','',null),[[1,2,50,49],[2,1,100,99],[4,1,50,49],[8,1,10,9]]);
  assert.deepEqual(summary('other','','甲'),[[5,1,50,49]]);
 }finally{db.close()}
});
