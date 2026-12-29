import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {fixture} from './lab-fixture.mjs';

const x={name:'时间',type:'number',unit:'h'};
const y={name:'读数',type:'number',unit:'mm'};
const group={name:'条件',type:'category',unit:''};
const doc={action:'create',version:0,name:'测量',description:'',links:[],columns:[x,y,group],rows:[['1','3.00','A'],['1','0.00','A']]};
const config={kind:'bar',x,y,group,aggregate:'mean',error:'sd'};
const create=datasetId=>({action:'create',version:0,name:'组间对比',datasetId,config});

test('charts respect login, scope, action, ownership, dataset identity and optimistic versions',async t=>{
 const f=fixture(t),u=await f.login(),other=await f.login();
 const {generated}=await f.api(u,'accounts',{action:'create',username:'reader'});
 const v=await f.login('reader',generated);
 const {id}=await f.api(u,'datasets',doc);
 const second=await f.api(u,'datasets',doc),foreign=await f.api(v,'datasets',doc);
 const request={...create(id),config:{...config,groupValues:['A','B']}};
 assert.equal((await f.raw(null,'/api/charts')).status,401);
 assert.equal((await f.raw({...u,scope:v.scope},'/api/charts')).status,403);
 assert.equal((await f.raw(u,'/api/charts',request,'datasets')).status,403);
 await f.api(v,'charts',request,404);
 const item=await f.api(u,'charts',request);
 assert.deepEqual(item.config.groupValues,['A','B']);
 assert.deepEqual((await f.api(v,'charts')).charts,[]);
 assert.deepEqual((await f.api(other,'charts')).charts,[item]);
 const save={...item,action:'save',name:'更新',config:{...config,error:'sem',kind:'scatter'}};
 for(const action of ['save','delete']){
  await f.api(v,'charts',{...save,action,datasetId:foreign.id},404);
  await f.api(u,'charts',{...save,action,datasetId:second.id},404)
 }
 const updated=await f.api(u,'charts',save);
 assert.equal(updated.version,2);
 assert.equal(updated.id,item.id);
 assert.deepEqual(updated.config,save.config);
 await f.api(other,'charts',save,409);
 await f.api(other,'charts',{...save,action:'delete'},409);
 assert.deepEqual((await f.api(other,'charts')).charts,[updated]);
 const remove={action:'delete',datasetId:id,id:item.id,version:2};
 assert.deepEqual(await f.api(other,'charts',remove),{id:item.id,version:3});
 assert.deepEqual((await f.api(u,'charts')).charts,[]);
 await f.api(u,'charts',{...updated,action:'save'},404);
 assert.equal((await f.api(u,'datasets?id='+id)).version,1)
});

test('chart group selections retain labels across restarts and can return to all groups',async t=>{
 const f=fixture(t),u=await f.login(),{id}=await f.api(u,'datasets',doc);
 const old=await f.api(u,'charts',create(id));
 assert.deepEqual(old.config,config);
 const groupValues=['A','01','1','1.0','','a','B','absent'];
 const chosen=await f.api(u,'charts',{...old,action:'save',config:{...config,groupValues}});
 assert.deepEqual(chosen.config,{...config,groupValues});
 const numeric={...config,group:x,x:null,groupValues:['','0','1.00','-2']};
 const other=await f.api(u,'charts',{...create(id),config:numeric});
 assert.deepEqual(other.config,numeric);
 await f.lab.close();f.start();
 const charts=(await f.api(u,'charts')).charts;
 assert.deepEqual(charts.find(c=>c.id===chosen.id),chosen);
 assert.deepEqual(charts.find(c=>c.id===other.id),other);
 const all=await f.api(u,'charts',{...chosen,action:'save',config});
 assert.deepEqual(all.config,config);
 assert.deepEqual((await f.api(u,'datasets?id='+id)).rows,doc.rows)
});

test('invalid selections give explicit errors and leave the saved chart intact',async t=>{
 const f=fixture(t),u=await f.login(),{id}=await f.api(u,'datasets',doc);
 const item=await f.api(u,'charts',create(id));
 for(const [column,groupValues,reason,status=400] of [
  [null,['A'],/指定分组列/],[group,[],/1 至 8/],[group,null,/1 至 8/],
  [group,'A',/1 至 8/],[group,Array.from('123456789'),/1 至 8/],
  [group,['A','A'],/重复/],[x,['1','1.0'],/重复/],[x,['-0','0'],/重复/],
  [x,['NaN'],/类型/],[x,[1],/类型/],[group,[{}],/类型/],[group,['a'.repeat(4001)],/4000/],
  [group,['甲','乙','丙'].map(c=>c.repeat(3800)),/32 KiB/,413]
 ]){
  const response=await f.api(u,'charts',{...item,action:'save',config:{...config,group:column,groupValues}},status);
  assert.match(response.error,reason)
 }
 assert.deepEqual((await f.api(u,'charts')).charts,[item])
});

test('only validated column definitions are stored, without input rows or chart samples',async t=>{
 const f=fixture(t),u=await f.login(),{id}=await f.api(u,'datasets',doc);
 const request=create(id);
 for(const patch of [{x:0},{y:group},{group:{}},{y:null},{x:{...x,unit:'s'}},{group:{...group,type:'text'}},
   {y:{...y,name:'missing'}},{kind:'pie'},{aggregate:'sum'},{aggregate:'raw'},{error:'invalid'}])
  await f.api(u,'charts',{...request,config:{...config,...patch}},400);
 for(const patch of [{name:' '},{name:'x'.repeat(101)},{config:null},{datasetId:[]},{action:'other'}])
  await f.api(u,'charts',{...request,...patch},400);
 await f.api(u,'charts',{...request,version:1},409);
 assert.deepEqual((await f.api(u,'charts')).charts,[]);
 const raw={kind:'line',x:null,y,group:null,aggregate:'raw',error:'none'};
 const item=await f.api(u,'charts',{...request,name:'  曲线  ',config:{...raw,rows:doc.rows,y:{...y,samples:[1,2]}}});
 assert.equal(item.name,'曲线');
 assert.deepEqual(item.config,raw);
 assert.deepEqual(JSON.parse(f.lab.db.prepare('SELECT config FROM lab_charts').get().config),raw);
 const revision={...doc,id,action:'save',version:1,columns:[{...x,unit:'min'},y,group]};
 await f.api(u,'datasets',revision);
 await f.api(u,'charts',request,400);
 await f.api(u,'charts',{...request,config:{...config,x:revision.columns[0]}});
 assert.equal((await f.api(u,'charts')).charts.length,2)
});

test('5.6.0 migration backs up old revisions once; restarts and dataset trash/restore retain charts',async t=>{
 const f=fixture(t),u=await f.login(),{id}=await f.api(u,'datasets',doc);
 await f.api(u,'datasets',{...doc,action:'save',id,version:1,name:'新名称'});
 const uri='datasets?id='+id;
 const before=await f.api(u,uri);
 f.lab.db.exec('DROP TABLE lab_charts');
 await f.lab.close();f.start();
 const path=join(f.dir,'backups'),[first]=readdirSync(path);
 assert.match(first,/^pre-5\.6\.1-/);
 const snapshot=new DatabaseSync(join(path,first),{readOnly:true});
 try{
  assert.equal(snapshot.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
  assert.equal(snapshot.prepare("SELECT name FROM sqlite_master WHERE name='lab_charts'").get(),undefined);
  assert.equal(snapshot.prepare('SELECT COUNT(*) AS n FROM lab_datasets').get().n,2)
 }finally{snapshot.close()}
 const item=await f.api(u,'charts',create(id));
 await f.lab.close();f.start();
 assert.deepEqual(readdirSync(path),[first]);
 assert.deepEqual(await f.api(u,uri),before);
 assert.deepEqual((await f.api(u,uri+'&version=1')).rows,doc.rows);
 assert.deepEqual((await f.api(u,'charts')).charts,[item]);
 await f.api(u,'datasets',{id,action:'trash',version:2});
 assert.deepEqual((await f.api(u,'charts')).charts,[]);
 await f.api(u,'charts',create(id),404);
 await f.api(u,'charts',{...item,action:'save'},404);
 await f.api(u,'charts',{...item,action:'delete'},404);
 await f.api(u,'datasets',{id,action:'restore',version:3});
 assert.deepEqual((await f.api(u,'charts')).charts,[item]);
 assert.deepEqual((await f.api(u,uri)).rows,doc.rows)
});

test('a blocked upgrade backup leaves the 5.6.0 schema and data intact',async t=>{
 const f=fixture(t),u=await f.login();
 await f.api(u,'datasets',doc);
 f.lab.db.exec('DROP TABLE lab_charts');
 await f.lab.close();
 writeFileSync(join(f.dir,'backups'),'not a directory');
 assert.throws(f.start,{code:'EEXIST'});
 const db=new DatabaseSync(f.options.filename,{readOnly:true});
 try{
  assert.equal(db.prepare("SELECT name FROM sqlite_master WHERE name='lab_charts'").get(),undefined);
  assert.deepEqual(JSON.parse(db.prepare('SELECT payload FROM lab_datasets').get().payload).rows,doc.rows)
 }finally{db.close()}
});
