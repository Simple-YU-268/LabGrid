import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixture,timer} from './lab-fixture.mjs';

const wall=clock=>'2030-04-24T'+clock;
const ms=clock=>Date.parse(wall(clock)+':00+08:00');
const step={key:'a',name:'测量',kind:1,mode:'relative',base:'',offset:0,fixed:wall('09:00'),count:1,len:20,
 gap:60,details:'',equipment:'仪器 A',presence:'none'};
const edit=(value,version=1)=>({key:'draft',value,version,mutation:randomUUID()});
const request=(name,clock,nodes=[step])=>({action:'create',name,customOnly:true,plan:wall(clock),workflow:{nodes}});
const record={action:'record',status:'open',values:{},note:'核对',flagged:false};
async function setup(t,nodes=[step]){
 const f=fixture(t),u=await f.login(),db=f.lab.db;
 const post=(body,status)=>f.api(u,'experiments',body,status);
 const {id}=await post(request('甲','09:00',nodes));
 const workspace=(body,status)=>f.api({...u,run:id},'workspace',body,status);
 const run=async()=> (await f.api(u,'experiments')).runs.find(r=>r.id===id);
 const ref=async()=>{const {version,draftVersion,items}=await run();return {id,version,draftVersion,key:items?.[0]?.key}};
 const change=async(body,status)=>post({...await ref(),...body},status);
 return {f,u,db,id,post,workspace,run,change,ref}
}

test('single and follow refuse overlapping equipment, avoid picks the adjacent minute, undo rechecks the old slot',async t=>{
 const {post,run,change}=await setup(t);
 await post(request('乙','10:00'));
 const before=await run();
 for(const mode of ['single','follow']){
  const body={mode,start:ms('10:00')};
  const preview=await change({...body,action:'previewShift'});
  assert.equal(preview.blocked,true);
  assert.match(preview.warnings.join(),/仪器 A.*10:00.*10:20/);
  assert.deepEqual(preview.changes,[]);
  const conflict=await change({...body,action:'applyShift',token:preview.token},409);
  assert.match(conflict.error,/仪器 A/);
  assert.deepEqual(await run(),before)
 }
 const body={mode:'avoid',start:ms('10:00')};
 const preview=await change({...body,action:'previewShift'});
 assert.equal(preview.changes[0].to,ms('10:20'));
 await change({...body,action:'applyShift',token:preview.token});
 const shifted=await run();
 await post(request('丙','09:00'));
 assert.match((await change({action:'undoShift'},409)).error,/仪器 A/);
 assert.deepEqual(await run(),shifted)
});

test('online and offline inline deferrals cannot bypass equipment checks or consume a retry',async t=>{
 const {f,u,db,post,ref,change,run}=await setup(t);
 await post(request('乙','10:00'));
 const before=await run();
 const body={...record,defer:wall('10:00')};
 await change(body,409);
 const job={...await ref(),...body,base:0,captured:Date.now(),mutation:randomUUID()};
 await f.api(u,'field',job,409);
 assert.deepEqual(await run(),before);
 assert.equal(db.prepare('SELECT count(*) n FROM lab_sync_receipts').get().n,0);
 await f.api(u,'field',{...job,defer:wall('10:20')});
 assert.equal((await run()).items[0].start,ms('10:20'))
});

test('reopening via mark and restoring a previous open record both reacquire the reservation',async t=>{
 const {post,change,run}=await setup(t);
 await change(record);
 await change({action:'mark',done:true});
 await post(request('乙','09:00'));
 const completed=await run();
 await change({action:'mark',done:false,reason:'复核'},409);
 await change({action:'restoreRecord',target:1,reason:'复核'},409);
 assert.deepEqual(await run(),completed);
 await change({...record,status:'done',reason:'更正备注'});
 assert.equal((await run()).items[0].done,true)
});

test('failed resume rolls back timers, experiment and calendar; restoring from trash also rechecks the slot',async t=>{
 const {f,u,id,db,post,change,run}=await setup(t);
 await f.enable(u);
 const clock=timer();
 await f.api({...u,run:id},'timers',clock);
 await change({action:'paused'});
 const {id:other}=await post(request('乙','09:00'));
 const snapshot=()=>['lab_timers','lab_held_timers','lab_execution','lab_calendar'].map(table=>db.prepare('SELECT * FROM '+table).all());
 const before=snapshot();
 await change({action:'active'},409);
 assert.deepEqual(snapshot(),before);
 assert.equal((await run()).state,'paused');
 await post({id:other,action:'trash',version:1});
 await change({action:'active'});
 await post({id:other,action:'restore',version:2},409)
});

test('workflow edits and imports cannot introduce an internal or external collision; drafts remain intact',async t=>{
 const {f,u,id,post,workspace}=await setup(t);
 await post(request('乙','10:00'));
 const before=await workspace();
 const {scope,versions,docs:{draft,guide}}=before;
 const moved={...draft,t0:wall('10:00')};
 const result=await workspace(edit(moved),422);
 assert.match(result.error,/仪器 A.*10:00.*10:20/);
 await workspace(edit({...draft,nodes:[...draft.nodes,{...draft.nodes[0],key:'b'}]}),422);
 await f.api({...u,run:id},'import',{scope,versions,docs:{guide:{...guide,notes:'新'},draft:moved}},409);
 assert.deepEqual(await workspace(),before);
 await workspace(edit({...draft,t0:wall('10:20')}))
});

test('activating a conditional step checks only the branch that becomes live',async t=>{
 const {workspace,post}=await setup(t,[{...step,equipment:'',flow:{condition:{label:'判定',op:'manual',value:null}}},
   {...step,key:'b',mode:'after',base:'a',flow:{path:'yes'}}]);
 await post(request('乙','09:20'));
 const {docs:{draft}}=await workspace();
 draft.nodes[0].flow.condition.value='yes';
 await workspace(edit(draft),422);
 draft.nodes[0].flow.condition.value='no';
 await workspace(edit(draft))
});

test('existing overlaps permit unchanged or smaller intersections but cannot expand or move into new minutes',async t=>{
 const {db,id,post,workspace,change}=await setup(t);
 await post(request('乙','09:10',[{...step,equipment:'仪器 B'}]));
 // Model legacy data written before the new guard.
 db.prepare("UPDATE lab_revision_parts SET payload=replace(payload,'仪器 A','仪器 B') WHERE owner=? AND kind='draft'").run(id);
 const {docs:{draft}}=await workspace();
 await change(record);
 await workspace(edit({...draft,title:'更名'}));
 const withLength=len=>({...draft,nodes:[{...draft.nodes[0],len}]});
 await workspace(edit(withLength(15),2));
 await workspace(edit(withLength(16),3),422);
 await workspace(edit({...withLength(5),t0:wall('09:15')},3),422);
 await workspace(edit(withLength(10),3))
});

test('concurrent moves into a free slot have one winner even when confirmations were previewed together',async t=>{
 const {f,u,id,post,ref}=await setup(t);
 const {id:other}=await post(request('乙','09:30'));
 const second=(await f.api(u,'experiments')).runs.find(x=>x.id===other);
 const jobs=await Promise.all([await ref(),{id:other,version:second.version,draftVersion:second.draftVersion,key:second.items[0].key}]
  .map(async x=>{
   const base={...x,mode:'single',start:ms('10:00')};
   const {token}=await post({...base,action:'previewShift'});
   return {...base,action:'applyShift',token}
  }));
 const responses=await Promise.all(jobs.map(b=>f.raw(u,'/api/experiments',b,'experiments')));
 assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]);
 const runs=(await f.api(u,'experiments')).runs.filter(r=>[id,other].includes(r.id));
 assert.equal(runs.filter(x=>x.items[0].start===ms('10:00')).length,1)
});
