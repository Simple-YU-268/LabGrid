import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readdirSync} from 'node:fs';
import {join} from 'node:path';
import {fixture} from './lab-fixture.mjs';

const sheet={id:'a',name:'原始记录',rowCount:100,columnCount:12,cellData:{
 0:{0:{t:4,v:'001'},1:{t:4,v:'10.00'},2:{f:'=B1/10',v:1,s:{n:{pattern:'0.00'}}}},
 1:{0:{t:4,v:'002'},1:{t:2,v:0},2:{f:'=B2/10',v:0}}
}};
const snapshot={id:'trial',sheetOrder:['a','b'],sheets:{a:sheet,b:{...sheet,id:'b',name:'副本'}},
 styles:{},resources:[{name:'SHEET_RANGE_PROTECTION_PLUGIN',data:''},{name:'SHEET_EXTERNAL_DATA_PLUGIN',data:'{"links":[]}'}]};
const create={action:'create',version:0,kind:'sheet',name:'表格',links:['owner'],snapshot};

test('native workbooks round trip, reject conflicts and preserve earlier snapshots after revert, trash and restart',async t=>{
 const f=fixture(t),u=await f.login(),another=await f.login();
 const api=(path,b,status)=>f.api(u,path,b,status);
 const first=await api('office',create);
 const {id}=first,url='office?id='+id;
 assert.deepEqual((await api('office?kind=sheet')).list,[first]);
 assert.deepEqual(await api(url),{...first,snapshot});
 const edited={...snapshot,name:'新版本',sheets:{...snapshot.sheets,a:{...sheet,cellData:{}}}};
 const save={action:'save',name:'更正',id,version:1,snapshot:edited};
 await api('office',save);
 await f.api(another,'office',save,409);
 assert.deepEqual((await api(url)).snapshot,edited);
 assert.deepEqual((await api(url+'&version=1')).snapshot,snapshot);
 await api('office',{action:'revert',id,version:2,target:1});
 assert.deepEqual((await api(url)).snapshot,snapshot);
 const trash=await api('office',{action:'trash',id,version:3});
 assert.ok(trash.deleted);
 await api('office',{...save,version:4},409);
 await api('office',{action:'restore',id,version:4});
 await f.lab.close();f.start();
 const loaded=await api(url);
 assert.equal(loaded.version,5);
 assert.equal(loaded.deleted,null);
 assert.deepEqual(loaded.snapshot,snapshot);
 assert.deepEqual((await api(url+'&history')).history.map(r=>r.action),['restore','trash','revert','save','create'])
});

test('workbooks respect scope, ownership, provenance and unavailable sources',async t=>{
 const f=fixture(t),u=await f.login();
 const {generated}=await f.api(u,'accounts',{action:'create',username:'reader'});
 const other=await f.login('reader',generated);
 const {id:dataset}=await f.api(u,'datasets',{action:'create',version:0,name:'数据',description:'',links:['owner'],
  columns:[{name:'长度',type:'number',unit:'mm'}],rows:[['10.00']]});
 const origin={type:'dataset',id:dataset,version:1};
 const {id}=await f.api(u,'office',{...create,origin});
 const url='office?id='+id;
 assert.equal((await f.raw(null,'/api/office')).status,401);
 assert.equal((await f.raw({...u,scope:''},'/api/office')).status,403);
 assert.equal((await f.raw(u,'/api/office',create,'wrong')).status,403);
 await f.api(other,url,undefined,404);
 assert.deepEqual((await f.api(other,url+'&history')).history,[]);
 assert.deepEqual((await f.api(other,'office')).list,[]);
 await f.api(other,'office',{action:'trash',id,version:1},404);
 await f.api(other,'office',{...create,links:[],origin},404);
 await f.api(other,'office',{...create,links:[],origin:{type:'run',id:'owner'}},404);
 await f.api(other,'office',create,404);
 const save={...create,action:'save',version:1,id};
 await f.api(u,'office',{...save,origin:null},400);
 await f.api(u,'office',{...save,origin:{...origin,version:2}},400);
 await f.api(u,'datasets',{action:'trash',id:dataset,version:1});
 await f.api(u,'office',{...create,origin},404);
 await f.api(u,'office',save);
 assert.deepEqual((await f.api(u,url)).origin,origin)
});

test('invalid or oversized editor snapshots do not create a revision',async t=>{
 const f=fixture(t),u=await f.login();
 const bad=async changed=>f.api(u,'office',{...create,...changed},400);
 for(const v of [{kind:'unknown'},{name:''},{links:['owner','owner']},{snapshot:null},
  {snapshot:{...snapshot,sheetOrder:['a','a']}},{snapshot:{...snapshot,styles:JSON.parse('{"__proto__":{}}')}},
  {snapshot:{...snapshot,resources:[{name:'demo',data:'{"constructor":{}}'}]}}])await bad(v);
 for(const shape of [{rowCount:0},{columnCount:513},{rowCount:100000,columnCount:512},
  {cellData:{100:{0:{v:1}}}},{cellData:{0:{12:{v:2}}}},{cellData:{0:{0:{f:[]}}}},
  {rowData:{'-1':{}}},{mergeData:[{startRow:0,endRow:200,startColumn:0,endColumn:0}]}])
  await bad({snapshot:{...snapshot,sheets:{...snapshot.sheets,a:{...sheet,...shape}}}});
 await f.api(u,'office',{...create,snapshot:{...snapshot,custom:{payload:'x'.repeat(8*1024*1024)}}},413);
 assert.deepEqual((await f.api(u,'office')).list,[])
});

test('5.8.1 upgrade backs up previous records before adding native editors',async t=>{
 const f=fixture(t),u=await f.login();
 const {id}=await f.api(u,'experiments',{action:'create',name:'已有实验'});
 f.lab.db.exec('DROP TABLE lab_office');
 await f.lab.close();f.start();
 const dir=join(f.dir,'backups'),[file]=readdirSync(dir);
 assert.match(file,/^pre-5\.9\.0-/);
 const db=new DatabaseSync(join(dir,file),{readOnly:true});
 try{
  assert.equal(db.prepare('SELECT name FROM lab_experiments WHERE id=?').get(id).name,'已有实验');
  assert.equal(db.prepare("SELECT name FROM sqlite_master WHERE name='lab_office'").get(),undefined)
 }finally{db.close()}
 assert.ok((await f.api(u,'experiments')).runs.some(r=>r.id===id));
 await f.lab.close();f.start();
 assert.deepEqual(readdirSync(dir),[file])
});
