// Reproducible synthetic benchmark, no account or production data.
// Run from a Git checkout: node scripts/benchmark-performance.mjs <baseline-commit>
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {runInNewContext} from 'node:vm';
import {DatabaseSync} from 'node:sqlite';
import {executionRows} from '../server/execution-projection.mjs';
const ref=process.argv[2]||'HEAD^';
const source=(path,baseline)=>baseline?execFileSync('git',['show',ref+':'+path],{encoding:'utf8'}):readFileSync(new URL('../'+path,import.meta.url),'utf8');
function engines(baseline){
 const context={};
 for(const path of ['public/schedule.js','public/calendar-model.js','public/result-model.js'])runInNewContext(source(path,baseline),context);
 return {schedule:context.LabSchedule,calendar:context.LabCalendar,results:context.LabResults}
}
function median(fn,n=9){
 fn();fn();const times=[];
 for(let i=0;i<n;i++){const start=performance.now();fn();times.push(performance.now()-start)}
 return +times.sort((a,b)=>a-b)[Math.floor(n/2)].toFixed(3)
}
function compare(name,a,b,parity=JSON.stringify){
 assert.equal(parity(a()),parity(b()),name+' result changed');
 const before=median(a),after=median(b);
 console.log(JSON.stringify({name,beforeMs:before,afterMs:after,speedup:+(before/after).toFixed(2)}))
}
const old=engines(true),next=engines(false),m=60000;
const draft=old.schedule.base('2027-01-01T08:00');
draft.id='bench';
draft.nodes=Array.from({length:10},(_,i)=>({...draft.nodes[0],key:'s'+i,name:'任务 '+i,mode:'relative',offset:i,
 fixed:draft.t0,len:720,count:50,gap:3,presence:['full','edges','none'][i%3],equipment:i%2?'A':''}));
const planDigest=result=>JSON.stringify({list:result.list,alerts:result.alerts,pairs:result.pairs.map(p=>p.map(x=>x.uid)),overlap:[...result.overlap]});
compare('workflow: 500 densely overlapping scheduled tasks',()=>old.schedule.calc(draft),()=>next.schedule.calc(draft),planDigest);
const all=Array.from({length:1200},(_,i)=>({start:i%100*m,end:(i%100+720)*m,step:'s'+i,
 run:{id:'r'+i%50},lane:'lane'+i%5,presence:['full','edges','none'][i%3],equipment:i%4?'':'A'}));
const digest=map=>JSON.stringify([...map].map(([a,b])=>[a.step,b.step]));
compare('calendar: 1200 overlapping account-wide tasks',()=>old.calendar.conflicts(all,0,1440*m),()=>next.calendar.conflicts(all,0,1440*m),digest);
const data={columns:Array.from({length:14},(_,i)=>({type:i===13?'number':'text'})),
 rows:Array.from({length:20000},(_,i)=>Array.from({length:14},(_,j)=>j===13?String((i*131)%20001):j===0?'甲项目':'读数 '+(i+j)))};
const filter={query:'甲',matchColumn:0,matchValue:'甲项目',sort:13,asc:true};
compare('data: initial filter and sort of 280000 cells',()=>old.results.subset(data,filter),()=>next.results.subset(data,filter));
const cache=next.results.createSubsetCache();
compare('data: 20 redraws with unchanged filter and sort',
 ()=>Array.from({length:20},()=>old.results.subset(data,filter)),()=>{cache.clear();return Array.from({length:20},()=>cache.get(data,filter))});
const db=new DatabaseSync(':memory:');
try{
 db.exec(`CREATE TABLE lab_experiments(id TEXT PRIMARY KEY,account TEXT,project TEXT,deleted INTEGER,name TEXT,state TEXT);
 CREATE INDEX experiments_account ON lab_experiments(account,deleted,state);
 CREATE TABLE lab_execution(id INTEGER PRIMARY KEY,experiment TEXT,task TEXT,version INTEGER,stamp INTEGER,snapshot TEXT,
 UNIQUE(experiment,task,version));CREATE INDEX execution_log ON lab_execution(experiment,id);`);
 const record=db.prepare('INSERT INTO lab_execution(experiment,task,version,stamp,snapshot) VALUES(?,?,?,?,?)');
 const insert=db.prepare('INSERT INTO lab_experiments VALUES(?,?,?,?,?,?)');
 const snapshot=JSON.stringify({captured:1234,fields:[{id:'val',label:'OD600',type:'number',unit:''}],values:{val:'1.25'},note:''});
 const legacy=db.prepare(`SELECT e.*,r.name,r.project,first.stamp AS entered,json_extract(first.snapshot,'$.captured') AS captured
 FROM lab_execution e JOIN lab_experiments r ON r.id=e.experiment
 JOIN lab_execution first ON first.experiment=e.experiment AND first.task=e.task AND first.version=(
 SELECT min(v.version) FROM lab_execution v WHERE v.experiment=e.experiment AND v.task=e.task)
 WHERE r.account=? AND r.deleted IS NULL AND (?='' OR r.id=?) AND (? IS NULL OR r.project=?) AND e.task<>''
 AND e.version=(SELECT max(v.version) FROM lab_execution v WHERE v.experiment=e.experiment AND v.task=e.task) ORDER BY e.id`);
 for(const versions of [1,5,20]){
  db.exec('DELETE FROM lab_execution; DELETE FROM lab_experiments; BEGIN');
  for(let i=0;i<100;i++){
   const id='r'+i;insert.run(id,i<80?'owner':'other','p'+i%10,i%17===0?1234:null,id,'active');
   for(let t=0;t<100;t++)for(let v=1;v<=versions;v++)record.run(id,'t'+t,v,v,snapshot)
  }
  db.exec('COMMIT');
  for(const [name,run,project] of [['account','',null],['project','','p3'],['single','r3',null]]){
   const before=[...legacy.iterate('owner',run,run,project,project)];
   const after=[...executionRows(db,'owner',run,project)];
   assert.deepEqual(after,before,'SQL '+name+': '+versions+' versions per task');
   console.log(JSON.stringify({name:'SQL '+name+': '+versions+' versions per task',rows:after.length,parity:true}))
  }
 }
}finally{db.close()}
