import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync} from 'node:fs';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {fixture,timer} from './lab-fixture.mjs';
import '../public/data-model.js';

const {valid,fromTable,csv,stats}=LabData;
const doc={action:'create',version:0,name:'A',description:'test',links:['owner'],
 columns:[{name:'ID',type:'sample',unit:''},{name:'读数',type:'number',unit:'mm'}],rows:[['001','0.00'],['002','-1.20'],['003','']]};

test('CSV, TSV and Excel paste preserve quoted values, units, row width and leading zeros',()=>{
 const data=fromTable('\uFEFFID,读数 [mm],note\r\n001,0.00,"a,""b""\nline"\r\n002,-1.20,\r\n');
 assert.deepEqual(data.rows,[['001','0.00','a,"b"\nline'],['002','-1.20','']]);
 assert.equal(data.columns[0].type,'text');
 assert.deepEqual(data.columns[1],doc.columns[1]);
 assert.deepEqual(fromTable(csv(data)),data);
 assert.deepEqual(fromTable('读数 [mm]\tID\n0.00\t001',doc.columns).rows,[doc.rows[0]]);
 assert.deepEqual(fromTable('001\t0.00',doc.columns,false).rows,[doc.rows[0]]);
 assert.throws(()=>fromTable('foo\tbar\n1\t2',doc.columns),/列名/);
 assert.throws(()=>fromTable('a,b\n1,2,3'),/列数/);
 assert.throws(()=>fromTable('a,b\n1,"x'),/引号/);
 assert.throws(()=>fromTable('a,a\n1,2'),/重复/);
 assert.throws(()=>fromTable('bad\tNaN',doc.columns,false),/第 1 行/);
 assert.match(csv({...doc,rows:[[' =A1','-1.2']]}),/"' =A1","-1.2"/)
});
test('finite decimals, calendar dates, missing values and sample statistics',()=>{
 for(const v of ['1e-5','-0.20','0',''])assert.ok(valid(v,'number'));
 for(const v of [' ','Infinity','NaN','1e999','1e-999','0xF'])assert.ok(!valid(v,'number'));
 assert.ok(valid('2028-02-29T00:00','time'));
 assert.ok(!valid('2026-02-29','date'));
 const s=stats([['1'],['2'],['0'],[''],['3']],0);
 assert.deepEqual(s,{n:4,missing:1,mean:1.5,median:1.5,sd:Math.sqrt(5/3),min:0,max:3});
 assert.equal(stats([['1']],0).sd,null);
 assert.deepEqual(stats([['']],0),{n:0,missing:1})
});
test('datasets enforce session, scope, ownership, multi-run links and atomic version checks',async t=>{
 const f=fixture(t),u=await f.login(),otherDevice=await f.login();
 const {generated}=await f.api(u,'accounts',{action:'create',username:'reader'});
 const v=await f.login('reader',generated);
 const run=await f.api(u,'experiments',{action:'create',name:'second'});
 assert.equal((await f.raw(null,'/api/datasets')).status,401);
 assert.equal((await f.raw({...u,scope:''},'/api/datasets')).status,403);
 assert.equal((await f.raw(u,'/api/datasets',doc,'invalid')).status,403);
 await f.api(v,'datasets',doc,404);
 const links=['owner',run.id],{id}=await f.api(u,'datasets',{...doc,links});
 const uri='datasets?id='+id;
 assert.deepEqual((await f.api(otherDevice,uri)).links,links);
 assert.deepEqual((await f.api(v,'datasets')).list,[]);
 assert.deepEqual((await f.api(v,'datasets?metrics')).metrics,[]);
 assert.deepEqual((await f.api(u,'datasets?metrics')).metrics,[{name:'读数',unit:'mm'}]);
 await f.api(v,uri,undefined,404);
 assert.deepEqual((await f.api(v,uri+'&history')).history,[]);
 await f.api(v,'datasets',{id,action:'trash',version:1},404);
 const save={...doc,id,action:'save',version:1};
 for(const change of [{rows:[['1','NaN']]},{columns:[null]},{rows:[[]]},{rows:Array(5001).fill(['',''])},{columns:[{name:'x',unit:'',type:'constructor'}]}])
  await f.api(u,'datasets',{...save,...change},400);
 await f.api(u,'datasets',{...save,name:'new'});
 await f.api(otherDevice,'datasets',save,409);
 assert.equal((await f.api(otherDevice,uri)).name,'new');
 const revert={action:'revert',id,version:2,target:1};
 await f.api(u,'datasets',revert,400);
 await f.api(u,'datasets',{...revert,reason:'recover'});
 assert.deepEqual((await f.api(u,uri)).links,links);
 await f.api(u,'datasets',{action:'trash',id,version:3});
 assert.ok((await f.api(u,'datasets')).list[0].deleted);
 await f.api(u,'datasets',{...save,version:4},409);
 await f.api(u,'datasets',{action:'restore',id,version:4});
 await f.lab.close();f.start();
 const after=await f.login();
 assert.deepEqual((await f.api(after,uri)).rows,doc.rows);
 assert.equal((await f.api(after,uri+'&version=2')).name,'new');
 assert.deepEqual((await f.api(after,uri+'&history')).history.map(r=>r.version),[5,4,3,2,1])
});
test('5.5.5 upgrade verifies one snapshot, retains timers and never overwrites an existing dataset',async t=>{
 const f=fixture(t),u=await f.login(),clock=timer();
 await f.api(u,'timers',clock);
 f.lab.db.exec('DROP TABLE lab_datasets');
 await f.lab.close();f.start();
 const path=join(f.dir,'backups'),[first]=readdirSync(path);
 assert.match(first,/^pre-5\.6\.0-/);
 const db=new DatabaseSync(join(path,first),{readOnly:true});
 try{
  assert.equal(db.prepare('SELECT id FROM lab_timers').get().id,clock.id);
  assert.equal(db.prepare("SELECT name FROM sqlite_master WHERE name='lab_datasets'").get(),undefined)
 }finally{db.close()}
 assert.equal((await f.api(u,'timers')).list[0].id,clock.id);
 await f.api(u,'datasets',doc);await f.lab.close();f.start();
 assert.deepEqual(readdirSync(path),[first]);
 assert.equal((await f.api(u,'datasets')).list.length,1)
});
