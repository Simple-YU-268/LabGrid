import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './lab-fixture.mjs';

const plan='2027-01-01T09:00';
const field={id:'length',label:'长度',unit:'mm',type:'samples',required:false};
const node={key:'measure',name:'测量',kind:3,mode:'relative',offset:0,base:'',fixed:plan,
 details:'',count:1,gap:30,len:15,recordFields:[field]};
const project='甲 & 乙';
const uri='datasets?project='+encodeURIComponent(project);
const readings=values=>values.map((value,i)=>({id:'row-'+i,group:'同组',sample:'001',repeat:String(i+1),value,observed:''}));

test('project projection uses exact account/project membership, latest rows, sample identity and immutable result scope',async t=>{
 const f=fixture(t),user=await f.login();
 const api=(p,b,status)=>f.api(user,p,b,status);
 async function run(name,values,owner=user,group=project){
  const req=(p,b,status)=>f.api(owner,p,b,status);
  const {id}=await req('experiments',{action:'create',name,project:group,plan,customOnly:true,workflow:{nodes:[node]}});
  const experiment=(await req('experiments')).runs.find(r=>r.id===id);
  const {draftVersion,items:[item]}=experiment;
  const record={action:'record',id,key:item.key,base:0,draftVersion,values:{length:readings(values)},note:'',flagged:false,status:'done'};
  if(values.length)await req('experiments',record);
  return {id,record}
 }
 const a=await run('同名',['0','2']);
 const b=await run('同名',['9']);
 const c=await run('其他项目',['99'],user,project+'外');
 const removed=await run('已删除',['50']);
 const empty=await run('未记录',[]);
 // Status transitions are not the focus: fixture changes only synthetic metadata.
 f.lab.db.prepare("UPDATE lab_experiments SET state='archived' WHERE id=?").run(b.id);
 f.lab.db.prepare('UPDATE lab_experiments SET deleted=? WHERE id=?').run(Date.now(),removed.id);
 const {generated}=await api('accounts',{action:'create',username:'reader'});
 const other=await f.login('reader',generated);
 const privateRun=await run('不同账号',['500'],other);
 const table=await api(uri);
 assert.equal(table.projectName,project);
 assert.deepEqual(new Set(table.projectMembers),new Set([a.id,b.id,empty.id]));
 assert.deepEqual(new Set(table.links),new Set([a.id,b.id]));
 assert.equal(table.rows.length,3);
 assert.equal(table.rows.some(r=>[c.id,removed.id,privateRun.id].includes(r[7])),false);
 assert.equal(table.rows[0][table.samples.metrics[0]],'0');
 assert.ok(table.sources.every(s=>s.rowId));
 assert.equal((await f.api(other,uri)).rows.length,1);
 await api('datasets?project=',undefined,400);
 await api('datasets?project='+encodeURIComponent('不存在'),undefined,404);
 await api(uri+'&source=',undefined,400);
 const config={x:-1,y:table.samples.metrics[0],group:-1,kind:'bar',aggregate:'sample',error:'sd'};
 const request={action:'create',name:'项目结果',source:'project:'+project,token:table.resultToken,config,
  filter:{matchColumn:3,matchValue:'已完成',query:'',sort:-1,asc:true}};
 const saved=await api('results',request);
 const snapshot=await api('results?id='+saved.id);
 assert.deepEqual(new Set(snapshot.links),new Set([a.id,b.id]));
 assert.equal(snapshot.analysis.summary.n,2);
 assert.equal(snapshot.analysis.summary.mean,5); // sample means 1 and 9, not 11/3
 assert.equal(snapshot.analysis.summary.sd,Math.sqrt(32));
 assert.equal(snapshot.rows.length,3);
 assert.equal(snapshot.sourceName,table.name);
 assert.deepEqual(snapshot.projectMembers,table.projectMembers);
 await f.api(other,'results',request,409);
 await api('experiments',{...a.record,base:1,reason:'复核',values:{length:readings(['4','6'])}});
 await api('results',request,409);
 const latest=await api(uri);
 assert.equal(latest.rows.length,3);
 assert.ok(latest.rows.filter(r=>r[7]===a.id).every(r=>r[6]==='v2'));
 assert.deepEqual(await api('results?id='+saved.id),snapshot);
 // Membership changes even without new readings invalidate the earlier token.
 f.lab.db.prepare('UPDATE lab_experiments SET project=? WHERE id=?').run('另一个项目',empty.id);
 await api('results',{...request,token:latest.resultToken},409);
 assert.equal((await api('datasets?source='+a.id)).runId,a.id);
 assert.ok((await api('datasets?source=')).rows.some(r=>r[7]===c.id));
});

test('large project scope is rejected explicitly, never silently truncated', async t=>{
 const f=fixture(t),u=await f.login();
 const db=f.lab.db;
 const insert=db.prepare("INSERT INTO lab_experiments(id,account,name,project,color) VALUES(?, 'owner', '测试','超限','#097563')");
 db.exec('BEGIN');
 try{
  for(let i=0;i<5001;i++)insert.run('synthetic-'+i);
  db.exec('COMMIT')
 }catch(error){db.exec('ROLLBACK');throw error}
 const r=await f.api(u,'datasets?project='+encodeURIComponent('超限'),undefined,413);
 assert.match(r.error,/5000/)
});
