import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readdirSync} from 'node:fs';
import {join} from 'node:path';
import {fixture} from './lab-fixture.mjs';

const dataset={action:'create',version:0,name:'纸条',links:['owner'],description:'',
 columns:['组别','样品编号','长度'].map((name,i)=>({name,type:['category','sample','number'][i],unit:i===2?'mm':''})),
 rows:[['A','01','10.00'],['A','01','12'],['A','02','13'],['A','03',''],['B','01','19']]};
const filter={query:'',matchColumn:-1,matchValue:'',sort:-1,asc:true};
const config={kind:'bar',aggregate:'sample',group:0,y:2,x:-1,error:'sem',groupValues:['A']};
const create=id=>({action:'create',name:'纸条结果',source:'dataset:'+id,token:'1',config,filter,include:true});

test('frozen results use server values and are independent of report toggles, source revisions and restarts',async t=>{
 const f=fixture(t),u=await f.login();
 const api=(path,body,status)=>f.api(u,path,body,status);
 const datasetId=(await api('datasets',dataset)).id;
 const input=create(datasetId);
 const meta=await api('results',{...input,rows:[['client']],links:['intruder'],analysis:{summary:{mean:99}}});
 assert.equal(meta.include,true);
 assert.deepEqual(meta.links,['owner']);
 assert.equal(meta.sourceVersion,1);
 assert.equal(meta.sourceName,dataset.name);
 assert.equal(meta.rows,undefined);
 assert.deepEqual((await api('results')).results,[meta]);
 const url='results?id='+meta.id;
 const saved=await api(url);
 assert.deepEqual(saved.rows,dataset.rows.slice(0,3));
 assert.deepEqual(saved.indices,[0,1,2]);
 assert.equal(saved.analysis.summary.mean,12);
 assert.equal(saved.analysis.summary.n,2);
 assert.equal(saved.analysis.series[0].points[0].n,2);
 assert.equal(saved.columns[2].unit,'mm');
 assert.deepEqual((await api('report')).results,[saved]);
 await api('datasets',{...dataset,action:'save',id:datasetId,version:1,rows:[['A','01','99']]});
 await api('results',input,409);
 assert.deepEqual(await api(url),saved);
 const toggle={action:'report',id:meta.id,include:false};
 await api('results',toggle);
 assert.deepEqual((await api('report')).results,[]);
 await api('results',{...toggle,include:true});
 await api('results',{...toggle,include:true});
 await api('datasets',{action:'trash',version:2,id:datasetId});
 await api('results',{...input,token:'3'},404);
 await f.lab.close();f.start();
 assert.deepEqual((await f.api(await f.login(),'report')).results,[saved])
});

test('results respect login, scope and ownership, validate controls and do not let a client attach arbitrary runs',async t=>{
 const f=fixture(t),u=await f.login();
 const {generated}=await f.api(u,'accounts',{action:'create',username:'guest'});
 const v=await f.login('guest',generated);
 const {id}=await f.api(u,'datasets',{...dataset,links:[]});
 const input={...create(id),include:false};
 assert.equal((await f.raw(null,'/api/results')).status,401);
 assert.equal((await f.raw({...u,scope:''},'/api/results')).status,403);
 assert.equal((await f.raw(u,'/api/results',input,'wrong')).status,403);
 for(const bad of [{config:{...config,y:9}},{filter:{...filter,matchColumn:99}},{name:''},
   {include:true,links:['owner']},{source:'dataset:'},{action:'save'},{include:'yes'}])
  await f.api(u,'results',{...input,...bad},400);
 const saved=await f.api(u,'results',input);
 const toggle={action:'report',include:true,id:saved.id};
 await f.api(u,'results',toggle,404);
 await f.api(v,'results',input,404);
 await f.api(v,'results',toggle,404);
 await f.api(v,'results?id='+saved.id,undefined,404);
 assert.deepEqual((await f.api(v,'results')).results,[]);
 assert.deepEqual((await f.api(v,'report')).results,[]);
 assert.deepEqual((await f.api(u,'report')).results,[])
});

test('run and multi-run snapshots reject stale projections and only reach participating reports',async t=>{
 const f=fixture(t),u=await f.login();
 const api=(path,body,status)=>f.api(u,path,body,status);
 const plan='2027-01-01T10:00';
 const workflow={nodes:[{key:'step',name:'测量',kind:1,details:'',mode:'relative',base:'',offset:0,fixed:plan,
  count:1,len:15,gap:60,recordFields:[{id:'v',type:'number',unit:'mm',label:'长度',min:null,max:null,precision:2,required:true}]}]};
 const add=async()=>(await api('experiments',{action:'create',name:'同名',workflow,plan,customOnly:true})).id;
 const run=async id=>(await api('experiments')).runs.find(r=>r.id===id);
 const write=async(id,v)=>{
  const r=await run(id);
  await api('experiments',{action:'record',id,key:r.items[0].key,status:'done',reason:'复核',version:r.version,
   draftVersion:r.draftVersion,note:'',flagged:false,values:{v}})
 };
 const a=await add(),b=await add();
 await write(a,'0.00');await write(b,'10');
 const save=async id=>({action:'create',source:id?'run:'+id:'all',token:(await api('datasets?source='+id)).resultToken,
  name:'同名批次',filter,config:{kind:'bar',x:-1,y:9,group:7,aggregate:'mean',error:'sd'},include:true});
 const one=await save(a),all=await save('');
 const first=await api('results',one);
 const second=await api('results',{...all,filter:{...filter,matchColumn:7,matchValue:b}});
 const report=async run=>(await f.api({...u,run},'report')).results;
 assert.deepEqual((await report(a)).map(r=>r.id),[first.id]);
 assert.deepEqual((await report(b)).map(r=>r.id),[second.id]);
 assert.deepEqual(second.links,[b]);
 await write(a,'12');
 await api('results',one,409);
 await api('results',all,409);
 const [fixed]=await report(a);
 assert.equal(fixed.analysis.summary.mean,0);
 assert.equal(fixed.rows[0][6],'v1');
 assert.equal(fixed.rows[0][9],'0.00');
 assert.equal((await api('datasets?source='+a)).rows[0][6],'v2');
 await api('experiments',{action:'trash',id:a,version:(await run(a)).version});
 await api('results',one,404);
 await f.api({...u,run:a},'report',undefined,404)
});

test('5.8.0 upgrade backs up data before adding results and keeps the existing dataset unchanged',async t=>{
 const f=fixture(t),u=await f.login();
 const {id}=await f.api(u,'datasets',dataset);
 const uri='datasets?id='+id;
 const before=await f.api(u,uri);
 f.lab.db.exec('DROP TABLE lab_results');
 await f.lab.close();f.start();
 const dir=join(f.dir,'backups'),[file]=readdirSync(dir);
 assert.match(file,/^pre-5\.8\.1-/);
 const db=new DatabaseSync(join(dir,file),{readOnly:true});
 try{
  assert.equal(db.prepare('SELECT id FROM lab_datasets').get().id,id);
  assert.equal(db.prepare("SELECT name FROM sqlite_master WHERE name='lab_results'").get(),undefined)
 }finally{db.close()}
 assert.deepEqual(await f.api(u,uri),before);
 await f.lab.close();f.start();
 assert.deepEqual(readdirSync(dir),[file])
});
