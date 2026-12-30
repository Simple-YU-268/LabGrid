import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixture} from './lab-fixture.mjs';

const plan='2026-01-12T09:00';
const start=Date.parse(plan+':00+08:00');
const at=n=>start+n*60000;
const wall=n=>new Date(at(n)+28800000).toISOString().slice(0,16);
const actual=(a,b)=>({actualStart:wall(a),actualEnd:wall(b)});
const node={key:'check',name:'核对',kind:1,details:'',mode:'relative',base:'',offset:0,fixed:plan,count:1,len:15,gap:60};
const field={id:'paper',type:'samples',label:'长度',unit:'mm',required:false};
async function setup(t,nodes=[node]){
 const f=fixture(t),u=await f.login();
 const api=(...args)=>f.api(u,...args);
 const post=(b,status)=>api('experiments',b,status);
 const {id}=await post({action:'create',plan,name:'核对',customOnly:true,workflow:{nodes}});
 const run=async(key=id)=>(await api('experiments')).runs.find(x=>x.id===key);
 const workspace=(data,key=id)=>f.api({...u,run:key},'workspace',data);
 const {items}=await run();
 const write=async(n,extra={},status)=>{
   const {version,draftVersion}=await run();
   return post({id,version,draftVersion,key:items[n].key,action:'record',status:'done',values:{},note:'',flagged:false,...extra},status)
 };
 const history=async()=>(await api('experiments?records='+id)).history;
 const again=async()=>{
   const src=await run();
   return {name:'副本',plan:wall(1440),source:id,again:true,sourceGuideVersion:src.docsVersion,
     sourceVersion:src.draftVersion,historyVersion:src.historyVersion,useActual:true}
 };
 return {f,u,api,post,id,run,write,workspace,history,again}
}

test('actual start and finish must be an explicit ordered pair on a completed occurrence',async t=>{
 const {run,history,write}=await setup(t);
 for(const invalid of [
  {actualStart:plan},{actualEnd:plan},{actualStart:null,actualEnd:wall(20)},
  {...actual(0,20),actualStart:'2026-02-30T09:00'},actual(1,0),actual(0,0),actual(0,525601),
  {...actual(0,10),status:'open'},{...actual(0,10),status:'skip',reason:'无数据'}
 ])await write(0,invalid,400);
 assert.deepEqual(await history(),[]);
 await write(0,{planned:123,effective:456,recorded:789});
 const {items:[entry],timing}=await run();
 assert.equal(entry.planned,start);
 assert.equal(entry.effective,start);
 assert.equal(entry.actualStart,null);
 assert.equal(entry.actualEnd,null);
 assert.equal(entry.recorded,(await history())[0].stamp);
 assert.equal(timing.completed,1);
 assert.equal(timing.timed,0);
 assert.equal(timing.reusable,0)
});

test('original, shifted, actual and submitted times remain separate through corrections, undo and restart',async t=>{
 const {f,run,write,history,api}=await setup(t);
 const input={start:at(30),mode:'follow'};
 const {token}=await write(0,{...input,action:'previewShift'});
 await write(0,{...input,action:'applyShift',token});
 let current=await run();
 assert.equal(current.items[0].planned,start);
 assert.equal(current.items[0].effective,at(30));
 assert.equal(current.items[0].recorded,null);
 assert.equal(current.timing.adjusted,1);
 await write(0,actual(35,60));
 const first=(await history())[0];
 assert.deepEqual([first.planned,first.effective,first.actualStart,first.actualEnd],[start,at(30),wall(35),wall(60)]);
 current=await run();
 assert.equal(current.items[0].actualStart,at(35));
 assert.equal(current.items[0].actualEnd,at(60));
 assert.equal(current.items[0].recorded,first.stamp);
 assert.equal(current.items[0].delayMinutes,35);
 assert.deepEqual(current.timing,{completed:1,timed:1,delayed:1,adjusted:1,plannedMinutes:15,actualMinutes:25,
  delayMinutes:35,reusable:1,steps:[{key:'check',title:'核对',count:1,median:25,planned:15,reusable:true}]});
 await write(0,{reason:'补充备注',note:'保留时刻'});
 assert.equal((await run()).items[0].actualMinutes,25);
 await write(0,{...actual(-5,16),reason:'更正实际时间'});
 assert.equal((await run()).timing.delayMinutes,-5);
 await write(0,{actualStart:'',actualEnd:'',reason:'清空'});
 assert.equal((await run()).timing.timed,0);
 await write(0,{action:'restoreRecord',target:1,reason:'恢复'});
 await f.lab.close();f.start();
 const after=(await run()).items[0];
 assert.deepEqual([after.planned,after.effective,after.actualStart,after.actualEnd,after.recorded],
   [start,at(30),at(35),at(60),first.stamp]);
 assert.deepEqual((await history()).at(-1),first);
 const url=(await api('calendar',{...await api('calendar'),action:'enable',experiment:current.id,includeDraft:true})).url;
 const feed=await (await f.raw(null,url)).text();
 assert.match(feed,/DTSTART:20260112T013000Z/);
 assert.doesNotMatch(feed,/20260112T013500Z|actualStart/)
});

test('opt-in rerun and its preview use a matching median, keeping groups and identifiers but no prior readings or times',async t=>{
 const {f,u,api,post,run,write,workspace,history,again}=await setup(t,[{...node,count:4,recordFields:[field]}]);
 const rows=[{id:'s1',group:'A',sample:'001',repeat:'1',value:'10.00',observed:wall(5)}];
 for(const [j,len] of [31,20,60].entries())await write(j,{...actual(j*60,j*60+len),values:{paper:rows}});
 await write(3,{status:'skip',reason:'跳过'});
 await write(2,{...actual(120,145),reason:'更正',values:{paper:rows}});
 const src=await run(),before=await history(),body=await again();
 assert.equal(src.timing.steps[0].count,3);
 assert.equal(src.timing.steps[0].median,25);
 const preview=await post({...body,action:'plan'});
 assert.equal(preview.current.events[0].end,wall(1440+25));
 assert.equal((await api('experiments')).runs.length,2);
 const copy=await post({...body,action:'create'});
 const copied=await run(copy.id);
 assert.equal(copied.items[0].end-copied.items[0].start,25*60000);
 assert.equal(copied.items[1].start-copied.items[0].start,60*60000);
 assert.equal(copied.timing.timed,0);
 assert.ok(copied.items.every(i=>i.actualStart===null&&i.recorded===null));
 const a=(await workspace()).docs,b=(await workspace(undefined,copy.id)).docs;
 assert.deepEqual(a.guide.groups,b.guide.groups);
 assert.deepEqual(a.draft.nodes[0].recordFields,b.draft.nodes[0].recordFields);
 assert.deepEqual(b.draft.nodes[0].sampleRoster.rows,[{id:'s1',group:'A',sample:'001',repeat:'1'}]);
 assert.deepEqual((await api('experiments?records='+copy.id)).history,[]);
 assert.deepEqual(await history(),before);
 assert.deepEqual((await run()).items,src.items);
 const original=await post({...body,action:'create',useActual:false});
 assert.equal((await workspace(undefined,original.id)).docs.draft.nodes[0].len,15);
 const {generated}=await api('accounts',{action:'create',username:'guest'});
 const guest=await f.login('guest',generated);
 await f.api(guest,'experiments',{...body,action:'plan'},404);
 await f.api(guest,'experiments',{...body,action:'create'},404);
 await write(0,{reason:'更新',...actual(0,10)});
 for(const action of ['plan','create'])await post({...body,action},409);
 assert.ok((await f.api(u,'experiments')).runs.every(x=>x.account===undefined))
});

test('fixed, clock and strict constraints and repetition gaps survive median reuse',async t=>{
 const {run,write,workspace,post,again}=await setup(t,[
  {...node,count:2},{...node,key:'fixed',mode:'fixed',fixed:wall(120)},
  {...node,key:'strict',offset:180},{...node,key:'clock',offset:240},
  {...node,key:'repeat',offset:300,count:2,gap:20}
 ]);
 const {docs:{draft}}=await workspace();
 draft.nodes[2].timing='strict';draft.nodes[3].timing='clock';
 await workspace({key:'draft',value:draft,mutation:randomUUID(),version:1});
 for(const [j,len] of [20,21,30,30,30,30,30].entries())await write(j,actual(j*60,j*60+len));
 const {timing}=await run();
 assert.equal(timing.reusable,1);
 assert.equal(timing.steps[0].median,21);
 const copy=await post({...await again(),action:'create'});
 const {docs}=await workspace(undefined,copy.id);
 assert.deepEqual(docs.draft.nodes.map(n=>n.len),[21,15,15,15,15]);
 assert.equal(docs.draft.nodes[1].fixed,wall(120));
 assert.equal(docs.draft.nodes[2].timing,'strict');
 assert.equal(docs.draft.nodes[3].timing,'clock');
 assert.equal(docs.draft.nodes[4].gap,20)
});

test('a partial undo cannot separate a strict successor from its parent',async t=>{
 const {write,run,post}=await setup(t,[node,{...node,key:'follow',mode:'after',base:node.key,timing:'strict'}]);
 const input={start:at(30),mode:'follow'};
 const {token,changes}=await write(0,{...input,action:'previewShift'});
 assert.equal(changes.length,2);
 await write(0,{...input,action:'applyShift',token});
 assert.equal((await run()).canUndoShift,true);
 await write(1,{status:'open',note:'新增备注'});
 const {id,version,draftVersion,canUndoShift}=await run();
 assert.equal(canUndoShift,false);
 await post({action:'undoShift',id,version,draftVersion},409);
 assert.deepEqual((await run()).items.map(i=>i.start),[at(30),at(45)])
});

test('time review counts only matched schedules, preserves zero delay and leaves untimed tasks blank',async t=>{
 await import('../public/export.js');
 const {f,u,id,write}=await setup(t,[node,{...node,key:'second',offset:45}]);
 await write(0,actual(0,20));
 await write(1);
 const view=async()=>LabExport.sections(await f.api({...u,run:id},'report'));
 const groups=await view();
 const totals=groups.find(g=>g.name==='用时复盘').rows;
 assert.deepEqual(totals.map(r=>r[1]),[20,15,5,'1 / 2',0,0]);
 const rows=groups.find(g=>g.name==='计划与实际').rows;
 assert.deepEqual(rows[0].slice(-2),[0,20]);
 assert.deepEqual(rows[1].slice(-2),['','']);
 assert.match(LabExport.markdown(groups),/2026-01-12 09:20/);
 await write(0,{reason:'补录实际开始',...actual(5,25)});
 assert.equal((await view()).find(g=>g.name==='计划与实际').rows[0][5],rows[0][5])
});
