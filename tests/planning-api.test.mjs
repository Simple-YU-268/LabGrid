import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixture} from './lab-fixture.mjs';

// A future Beijing workday keeps "now" checks independent of the host zone.
const date=n=>new Date(Date.now()+n*86400000+28800000).toISOString().slice(0,10);
const plan=date(4)+'T09:00',newPlan=date(5)+'T09:00';
const step={key:'a',name:'核对编号',kind:1,mode:'relative',base:'',offset:0,fixed:plan,count:1,len:20,gap:60,details:''};
const quick={plan,customOnly:true,workflow:{nodes:[step,{...step,key:'b',name:'登记',mode:'after',base:'a',len:15}]}};
const wall=t=>new Date(t+28800000).toISOString().slice(0,16);
const save=(key,value,version=0)=>({key,value,version,mutation:randomUUID()});

async function setup(t){
 const f=fixture(t),u=await f.login();
 const preview=async(body,status,user=u)=>{
  const count=()=>f.lab.db.prepare('SELECT total_changes() AS n').get().n;
  const before=count();
  const r=await f.api(user,'experiments',{action:'plan',...body},status);
  assert.equal(count(),before,'preview wrote to SQLite');
  return r
 };
 const create=async(body,user=u)=>f.api(user,'experiments',{action:'create',name:'核对',...body});
 const runs=async()=> (await f.api(u,'experiments')).runs;
 return {f,u,preview,create,runs}
}

test('preview is read-only and selecting a suggested T0 creates the same actual workflow',async t=>{
 const {preview,create,runs}=await setup(t);
 const result=await preview({...quick,name:'',preferences:{from:'08:00',to:'18:00',deadline:date(4)+'T16:00'}});
 assert.equal(result.current.start,plan);
 assert.equal(result.current.end,date(4)+'T09:35');
 assert.ok(result.candidates.length>0&&result.candidates.length<=3);
 const suggested=result.candidates[0];
 assert.ok(suggested.end<=date(4)+'T16:00');
 assert.equal((await runs()).length,1);
 const {id}=await create({...quick,plan:suggested.start});
 const x=(await runs()).find(a=>a.id===id);
 assert.deepEqual(x.items.map(i=>[i.title,wall(i.start),wall(i.end)]),
   suggested.events.map(i=>[i.title,i.start,i.end]));
 const guide=await preview({plan});
 assert.ok(guide.current.events.length>2);
 assert.ok(guide.current.end>plan)
});

test('a template or rerun preview resets branch decisions and respects fixed-time shifting and source versions',async t=>{
 const {f,u,preview,create}=await setup(t);
 const {id}=await create({plan,customOnly:true,workflow:{nodes:[
  {...step,flow:{condition:{label:'Q',op:'manual',value:null}}},
  {...step,key:'yes',name:'复核',mode:'after',base:'a',flow:{path:'yes'}},
  {...step,key:'fixed',name:'会议',mode:'fixed',fixed:date(4)+'T12:00'}
 ]}});
 const workspace=(body)=>f.api({...u,run:id},'workspace',body);
 const {docs:{draft}}=await workspace();
 draft.nodes[0].flow.condition.value='yes';
 await workspace(save('draft',draft,1));
 await workspace(save('templates',[draft]));
 const original=await workspace();
 const again={again:true,source:id,sourceVersion:2,sourceGuideVersion:1,plan:newPlan,shiftFixed:true};
 const copy=await preview(again);
 assert.equal(copy.current.events.length,2);
 assert.equal(copy.pending,1);
 assert.equal(copy.current.events.find(e=>e.title==='会议').start,date(5)+'T12:00');
 const template={source:id,template:0,customOnly:true,sourceVersion:1,plan:newPlan,shiftFixed:false};
 for(const source of [again,template]){
  const rejected=await f.api(u,'experiments',{action:'create',name:'复用',...source,deadline:date(5)+'T09:01'},400);
  assert.equal(rejected.field,'deadline')
 }
 const fixed=await preview(template);
 assert.equal(fixed.current.events.find(e=>e.title==='会议').start,date(4)+'T12:00');
 await preview({...again,sourceVersion:1},409);
 await preview({...again,sourceGuideVersion:0},409);
 await preview({...template,sourceVersion:0},409);
 await preview({...template,template:1},400);
 assert.deepEqual(await workspace(),original)
});

test('preview checks conflicts only inside the active account and respects existing access rules',async t=>{
 const {f,u,preview,create,runs}=await setup(t);
 const {generated}=await f.api(u,'accounts',{action:'create',username:'guest'});
 const guest=await f.login('guest',generated);
 const {id:other}=await create({...quick,name:'PRIVATE OTHER RUN'},guest);
 await preview({plan,source:other},404);
 const before=await preview(quick);
 assert.equal(before.current.conflicts,0);
 assert.doesNotMatch(JSON.stringify(before),/PRIVATE OTHER RUN/);
 const {id}=await create({...quick,project:'另一项目'});
 await preview({plan,source:id},404,guest);
 assert.ok((await preview(quick)).current.conflicts>0);
 const active=(await runs()).find(r=>r.id===id);
 await f.api(u,'experiments',{action:'paused',id,version:active.version});
 assert.equal((await preview(quick)).current.conflicts,0);
 await preview({...quick,preferences:{from:'25:00',to:'07:00'}},400);
 await preview({...quick,preferences:{from:'08:00',to:'18:00',deadline:'not-a-date'}},400);
 await preview({...quick,preferences:[]},400);
 await preview({...quick,workflow:{nodes:[{...step,len:-1}]}},400);
 await preview({...quick,plan:'invalid'},400);
 await preview({...quick,workflow:{nodes:[step,step]}},400)
});

test('creation recomputes every enabled occurrence and guide end against the optional deadline before writing',async t=>{
 const {f,u,create,runs}=await setup(t);
 const before=await runs();
 const reject=(body)=>f.api(u,'experiments',{action:'create',name:'核对',...body},400);
 await reject({...quick,deadline:'invalid'});
 assert.equal((await reject({...quick,deadline:date(4)+'T09:34'})).field,'deadline');
 await reject({...quick,workflow:{nodes:[{...step,count:3,gap:60}]},deadline:date(4)+'T11:19'});
 await reject({...quick,workflow:{nodes:[{...step,mode:'fixed',fixed:newPlan}]},deadline:date(4)+'T23:59'});
 await reject({plan,deadline:date(10)+'T08:59'});
 assert.deepEqual(await runs(),before);
 assert.ok((await create({...quick,deadline:date(4)+'T09:35'})).id);
 assert.ok((await create({plan,deadline:date(10)+'T09:00'})).id);
 const branch={...quick,workflow:{nodes:[{...step,flow:{condition:{label:'Q',op:'manual',value:'yes'}}},
  {...step,key:'b',base:'a',mode:'after',flow:{path:'yes'}}]}};
 const checked=await create({...branch,deadline:date(4)+'T09:20'});
 assert.match(checked.notice,/分支判定/);
 assert.ok(checked.id)
});

test('same-account equipment and attendance survive copies and strict constraints cannot be bypassed with a legacy delay',async t=>{
 const {f,u,preview,create,runs}=await setup(t);
 const machine={...step,equipment:'仪器甲',presence:'none',len:60};
 const {id}=await create({plan,customOnly:true,workflow:{nodes:[machine,{...step,key:'b',base:'a',mode:'after',timing:'strict'}]}});
 const source=(await runs()).find(x=>x.id===id);
 assert.equal(source.items[0].presence,'none');
 assert.equal(source.items[0].equipment,'仪器甲');
 assert.equal(source.items[1].timing,'strict');
 const check=equipment=>preview({plan,customOnly:true,workflow:{nodes:[{...step,equipment}]}});
 assert.equal((await check('仪器乙')).current.conflicts,0);
 assert.equal((await check('仪器甲')).current.conflicts,1);
 const again=await create({again:true,source:id,sourceVersion:1,plan:newPlan});
 assert.equal((await runs()).find(x=>x.id===again.id).items[0].equipment,'仪器甲');
 const args={id,version:source.version,draftVersion:source.draftVersion,key:source.items[0].key};
 await f.api(u,'experiments',{...args,action:'record',status:'open',base:0,values:{},flagged:false,note:'',defer:date(4)+'T09:30'},400);
 assert.equal((await runs()).find(x=>x.id===id).version,source.version);
 const r=await f.api(u,'experiments',{...args,action:'previewShift',mode:'follow',start:source.items[0].start+30*60000});
 assert.equal(r.changes.length,2);
 assert.equal(r.changes[1].to,source.items[1].start+30*60000)
});

test('a subset of fixed appointments can move with a new start, including deadline suggestions',async t=>{
 const {f,u,preview,create,runs}=await setup(t);
 const node=(key,hour)=>({...step,key,name:key,mode:'fixed',fixed:date(4)+'T'+hour+':00'});
 const {id}=await create({plan,customOnly:true,workflow:{nodes:[step,node('keep','12'),node('move','15')]}});
 const ref={source:id,again:true,sourceVersion:1,plan:newPlan,shiftKeys:['move']};
 const source=(await runs()).find(r=>r.id===id);
 assert.deepEqual(source.appointments.map(a=>a.key),['keep','move']);
 await f.api(u,'experiments',{action:'paused',id,version:source.version});
 for(const shiftKeys of [['missing'],['a'],['move','move'],'move'])
  await preview({...ref,shiftKeys},Array.isArray(shiftKeys)&&shiftKeys.length===1?409:400);
 await preview({...ref,shiftFixed:true},400);
 const result=await preview({...ref,preferences:{deadline:date(6)+'T16:00'}});
 const check=(items,start)=>{
  assert.equal(items.find(i=>i.title==='keep').start,date(4)+'T12:00');
  assert.equal(Date.parse(items.find(i=>i.title==='move').start+'Z')-Date.parse(start+'Z'),360*60000)
 };
 check(result.current.events,newPlan);
 const chosen=result.candidates[0];
 assert.ok(chosen);check(chosen.events,chosen.start);
 const next=await create({...ref,plan:chosen.start});
 const copied=(await runs()).find(r=>r.id===next.id);
 check(copied.items.map(i=>({...i,start:wall(i.start)})),chosen.start);
 assert.equal((await runs()).find(r=>r.id===id).appointments[1].fixed,date(4)+'T15:00')
});
