import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {crc32} from 'node:zlib';
import {join} from 'node:path';
import {readFileSync,writeFileSync,readdirSync,rmSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {fixture,origin,timer} from './lab-fixture.mjs';
import '../public/export.js';
import {Schedule} from '../server/schedule.mjs';

const png=readFileSync(new URL('../public/icon-192.png',import.meta.url));
const t0='2027-01-01T11:30';
const draft={id:'qa',title:'QA',t0,revision:1,nodes:[{key:'rev',name:'复核',kind:1,details:'',offset:0,len:10,
  count:2,gap:12,mode:'relative',base:'',alerts:[5],fixed:t0,recordFields:[{type:'text',id:'field',label:'观察',required:true}]}]};
async function setup(t){
 const f=fixture(t),u=await f.login();
 const call=(path,data,status)=>f.api(u,path,data,status);
 await call('workspace',{key:'draft',value:draft,version:0,mutation:randomUUID()});
 const run=(await call('experiments')).runs[0];
 const task=run.items[1].key;
 const upload=async({user=u,name='照片.png',data=png,version=1,ref=task,draftVersion=1,caption='文件说明',site=origin}={})=>{
  const form=new FormData();
  form.set('file',new File([data],name));form.set('task',ref);form.set('caption',caption);
  form.set('version',version);form.set('draftVersion',draftVersion);
  return f.lab.handle(new Request(origin+'/api/attachments',{method:'POST',headers:{
    cookie:user.cookie,origin:site,'X-Lab-Scope':user.scope,'X-Lab-Experiment':user.run||'owner','X-Lab-Action':'upload'
  },body:form}),'loop');
 };
 const get=(id,user=u)=>f.raw(user,'/api/attachments?file='+id);
 return {f,u,call,task,upload,get};
}

test('attachment metadata, exact original, task and actor survive restart without leaking into iCal, copies or other accounts',async t=>{
 const {f,call,u,task,get,upload}=await setup(t);
 const {id}=await (await upload()).json();assert(id);
 const file=(await call('attachments')).files[0];
 assert.equal(file.task,task);assert.equal(file.name,'照片.png');assert.equal(file.actor,'owner');
 assert.equal(file.title,'复核 · 第 2 轮');assert.equal(file.data,undefined);
 const feed=(await call('calendar',{...await call('calendar'),action:'enable',includeDraft:true,showNames:true})).url;
 assert.doesNotMatch(await (await f.raw(null,feed)).text(),/照片|文件说明/);
 const member=await call('accounts',{action:'create',username:'member'});
 const other=await f.login('member',member.generated);
 for(const path of ['report','attachments'])await f.api({...other,run:'owner'},path,undefined,404);
 assert.equal((await get(id,other)).status,404);
 assert.equal((await upload({user:other})).status,404);
 const copy=await call('experiments',{action:'create',source:'owner',name:'副本'});
 assert.equal((await f.api({...u,run:copy.id},'report')).files.length,0);
 await f.lab.close();f.start();
 const raw=await get(id);assert.equal(raw.status,200);
 assert.match(raw.headers.get('content-disposition'),/^attachment/);
 assert.match(raw.headers.get('cache-control'),/no-store/);
 assert.deepEqual(Buffer.from(await raw.arrayBuffer()),png);
});

test('reject unsupported, oversized, stale, orphan and read-only uploads, retain valid documents',async t=>{
 const {call,upload}=await setup(t);
 for(const arg of [{name:'bad.svg'},{data:'not png'},{data:''},{name:'fake.pdf'},{caption:'A'.repeat(501)},
    {data:Buffer.alloc(12*1024*1024+1)}])assert.equal((await upload(arg)).status,400);
 for(const arg of [{draftVersion:2},{version:3},{ref:'orphan'}])assert.equal((await upload(arg)).status,409);
 assert.equal((await upload({site:'https://other.example'})).status,403);
 assert.equal((await call('attachments')).used,0);
 const file=await upload({name:'a.csv',ref:'',data:'id,name\n1,test'});
 assert.equal(file.status,200);
 await call('experiments',{id:'owner',action:'finished',version:1});
 assert.equal((await upload({version:2})).status,423);
 await call('attachments',{action:'trash',id:(await file.json()).id,version:1},423);
 assert.equal((await call('report')).files.length,1);
});

test('trash is reversible, version guarded and excluded from the report and all downloads',async t=>{
 const {f,call,upload,get}=await setup(t);
 const {id}=await (await upload()).json();
 const act=(action,version,extra={},status)=>call('attachments',{action,version,id,...extra},status);
 await act('purge',1,{confirm:'照片.png'},400);
 await act('caption',1,{caption:'更新说明'});
 await act('trash',1,{},409);
 await act('trash',2);
 assert.equal((await get(id)).status,404);
 assert.equal((await call('report')).files.length,0);
 assert.equal((await call('recycle')).files[0].version,3);
 assert.equal((await call('attachments')).used,png.length);
 await call('experiments',{id:'owner',version:1,action:'trash'});
 await call('report',undefined,404);
 const bin=await call('recycle');assert.equal(bin.experiments.length,1);assert.equal(bin.files.length,0);
 await call('experiments',{id:'owner',version:2,action:'restore'});
 await act('restore',3);
 assert.equal((await call('report')).files[0].caption,'更新说明');
 assert.deepEqual(Buffer.from(await (await get(id)).arrayBuffer()),png);
 await act('trash',4);
 await act('purge',5,{confirm:'wrong'},400);
 await act('purge',5,{confirm:'照片.png'});
 assert.equal((await call('attachments')).used,0);
 assert.equal(f.lab.db.prepare('PRAGMA foreign_key_check').get(),undefined);
});

function unpack(buffer){
 const files=new Map();
 for(let at=0;buffer.readUInt32LE(at)===0x04034b50;){
  const size=buffer.readUInt32LE(at+18),start=at+30+buffer.readUInt16LE(at+26);
  const data=buffer.subarray(start,start+size);
  assert.equal(crc32(data),buffer.readUInt32LE(at+14));
  files.set(buffer.toString('utf8',at+30,start),data);
  at=start+size;
 }
 assert.equal(buffer.readUInt32LE(buffer.length-22),0x06054b50);
 assert.equal(files.size,buffer.readUInt16LE(buffer.length-12));
 return files;
}
test('report uses latest per round, preserves original strings, neutralizes CSV formulas and exports valid ZIP entries',async t=>{
 const {call,task,upload}=await setup(t);
 const value='=1+2 <img src=x> | 001';
 await upload();
 for(const version of [1,2])await call('experiments',{action:'record',id:'owner',key:task,draftVersion:1,version,
   status:'done',values:{field:version===1?'original':value},note:'备注',reason:'更正',flagged:true});
 const report=await call('report');
 assert.equal(report.records.length,1);
 assert.equal(report.records[0].version,2);
 assert(!JSON.stringify(report).includes('scope'));
 const {sections,preview,csv,markdown,spreadsheet,archive}=globalThis.LabExport;
 const diagram=globalThis.LabExport.flow({...draft,title:'<QA> & test'},Schedule);
 assert.match(diagram,/&lt;QA&gt; &amp; test/);
 assert.match(diagram,/复核/);
 const tables=sections(report);
 assert.match(csv(tables.find(x=>x.name==='字段明细')),/"'=1\+2/);
 assert(!preview(tables).includes('<img'));
 assert.match(markdown(tables),/复核 · 第 2 轮/);
 const xlsx=Buffer.from(await spreadsheet(tables).arrayBuffer());
 const sheets=unpack(xlsx);assert.match(sheets.get('xl/workbook.xml').toString(),/执行记录/);
 assert.match(sheets.get('xl/worksheets/sheet5.xml').toString(),/inlineStr.*=1\+2/);
 const bundle=archive();bundle.add('照片.png',png);bundle.add('报告.xlsx',xlsx);
 assert.deepEqual(unpack(Buffer.from(await bundle.finish().arrayBuffer())).get('照片.png'),png);
});

test('migration from 5.5.0 blocks if backup fails, preserves all previous tables and creates only one pre-upgrade snapshot',async t=>{
 const {f,task,call}=await setup(t);
 await call('timers',timer());
 await call('experiments',{action:'record',id:'owner',key:task,draftVersion:1,version:1,status:'done',values:{field:'before'},note:'旧记录',flagged:false});
 const prev=await call('report');
 await f.lab.close();
 const db=new DatabaseSync(f.options.filename);
 db.exec('DROP TABLE lab_attachments');db.close();
 const folder=join(f.dir,'backups');
 writeFileSync(folder,'blocked');assert.throws(f.start);rmSync(folder);
 f.start();
 const files=readdirSync(folder);
 assert.equal(files.length,1);assert.match(files[0],/^pre-5\.5\.1-/);
 const backup=new DatabaseSync(join(folder,files[0]),{readOnly:true});
 const tables=backup.prepare("SELECT name FROM sqlite_master WHERE type='table'").all();
 assert(!tables.some(x=>x.name==='lab_attachments'));
 for(const {name} of tables){
  const sql='SELECT * FROM '+name+' ORDER BY rowid';
  assert.deepEqual(f.lab.db.prepare(sql).all(),backup.prepare(sql).all());
 }
 backup.close();
 const next=await call('report');
 assert.deepEqual(next.records,prev.records);assert.deepEqual(next.timers,prev.timers);
 await f.lab.close();f.start();assert.deepEqual(readdirSync(folder),files);
});
