// node tests/review-benchmark.mjs [path to another checkout with dependencies]
// Uses only a disposable fixture. Timings include request handling and response
// parsing; setup, assertions, and two warm-ups per endpoint are not timed.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const {fixture}=await import(process.argv[2]
 ?pathToFileURL(resolve(process.argv[2],'tests/lab-fixture.mjs')):'./lab-fixture.mjs');

async function median(call){
 await call();
 await call();
 const times=[];
 for(let n=0;n<9;n++){
  const start=performance.now();
  await call();
  times.push(performance.now()-start)
 }
 return Number(times.sort((a,b)=>a-b)[4].toFixed(2))
}

async function benchmark(f){
 const user=await f.login(),db=f.lab.db;
 const plan='2028-01-01T09:00',links=[];
 const fields=[{id:'length',type:'samples',label:'长度',unit:'mm',required:false}];
 const nodes=Array.from({length:8},(_,i)=>({key:'step'+i,name:'测量 '+i,kind:1,mode:'relative',
  base:'',offset:i*3000,count:50,gap:60,len:10,fixed:plan,details:'',recordFields:fields}));
 for(let i=0;i<4;i++){
  const {id}=await f.api(user,'experiments',{action:'create',name:'测试 '+i,
   plan,customOnly:true,workflow:{nodes}});
  links.push(id)
 }
 // Batch insert deterministic synthetic snapshots so setup is independent
 // of the speed of the record editor and experiment list.
 const insert=db.prepare(`INSERT INTO lab_execution
  (experiment,task,version,stamp,actor,action,reason,title,status,deferred,flagged,snapshot)
  VALUES(?,?,1,?,'owner','record','',?,'done',NULL,0,?)`);
 const mark=db.prepare('INSERT INTO lab_task_marks(experiment,task,completed) VALUES(?,?,?)');
 const {runs}=await f.api(user,'experiments');
 db.exec('BEGIN');
 for(const [i,id] of links.entries()){
  const {items,draftVersion}=runs.find(run=>run.id===id);
  assert.equal(items.length,400);
  for(const [j,item] of items.entries()){
   const length=Array.from({length:40},(_,r)=>({id:'r'+r,group:'组'+Math.floor(r/10),
    sample:'S'+Math.floor(r/2),repeat:String(r%2+1),value:String(i+j+r),observed:plan}));
   const snapshot={fields,values:{length},note:'',flagged:false,planned:item.start,
    effective:item.start,plannedMinutes:10,captured:item.end,sourceTitle:item.title,
    stepName:nodes.find(n=>n.key===item.step).name,sourceDraft:draftVersion,draftVersion};
   insert.run(id,item.key,item.end,item.title,JSON.stringify(snapshot));
   mark.run(id,item.key,item.end)
  }
 }
 db.exec('COMMIT');
 const review=()=>f.api({...user,run:links[0]},'report?review=1'+links.slice(1).map(id=>'&compare='+id).join(''));
 const {token,batches}=await review();
 assert.deepEqual(batches.map(b=>[b.completed,b.metrics.length]),links.map(()=>[400,1600]));
 const key=JSON.stringify(['测量 7',50,'samples','长度','mm','组3']);
 const source=()=>f.api(user,'results',{action:'reviewSource',links,token,key});
 const detail=await source();
 assert.deepEqual(detail.batches.map(b=>[b.value.mean,b.value.rows,b.value.n]),
  links.map((_,i)=>[433.5+i,10,5]));
 const stable={summary:batches.map(({id,...data})=>data),
  source:detail.batches.map(({value:{task,...data}})=>data)};
 const digest=createHash('sha256').update(JSON.stringify(stable)).digest('hex');
 console.log({node:process.version,batches:links.length,records:1600,readings:64000,digest,
  medianReviewMs:await median(review),medianSourceMs:await median(source)})
}
let cleanup;
const f=fixture({after:fn=>{cleanup=fn}});
try{await benchmark(f)}finally{await cleanup()}
