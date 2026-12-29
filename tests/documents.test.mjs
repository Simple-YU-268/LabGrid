import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './lab-fixture.mjs';

const doc=text=>({id:'report',title:'实验报告',documentStyle:{},
 body:{dataStream:text+'\r\n',textRuns:[{st:0,ed:text.length,ts:{bl:1,fs:14}}],
  paragraphs:[{startIndex:text.length}],sectionBreaks:[{startIndex:text.length+1}]},
 resources:[{name:'DOC_OBJECT_PERMISSION_PLUGIN',data:'[]'},{name:'DOC_WORD_STYLES_PLUGIN',data:''}]});
const create={action:'create',kind:'doc',version:0,name:'示例报告',snapshot:doc('报告内容')};
const template={...create,kind:'template',name:'通用模板'};

test('report edits are independent copies, source attribution is immutable and versions survive restart',async t=>{
 const f=fixture(t),u=await f.login(),api=(path,b,status)=>f.api(u,path,b,status);
 const {id:run}=await api('experiments',{action:'create',name:'纸条长度'});
 const before=await f.api({...u,run},'report');
 const origin={type:'run',id:run,version:before.run.version};
 const first=await api('office',{...create,links:[run],origin});
 const {id}=first,url='office?kind=doc&id='+id;
 assert.deepEqual(await api(url),{...first,snapshot:create.snapshot});
 assert.deepEqual((await api('office?kind=doc')).list,[first]);
 assert.deepEqual((await api('office?kind=sheet')).list,[]);
 assert.deepEqual((await api('office?kind=template')).list,[]);
 await api('office?kind=sheet&id='+id,undefined,404);
 const save={action:'save',id,version:1,name:'补充讨论',snapshot:doc('补充文字')};
 await api('office',{...save,kind:'template'},400);
 await api('office',{...save,origin:null},400);
 await api('office',save);
 await f.api(await f.login(),'office',save,409);
 assert.deepEqual((await api(url)).snapshot,save.snapshot);
 assert.deepEqual((await api(url+'&version=1')).snapshot,create.snapshot);
 await api('office',{action:'revert',id,version:2,target:1});
 await api('office',{action:'trash',id,version:3});
 await api('office',{action:'restore',id,version:4});
 await f.lab.close();f.start();
 const loaded=await api(url);
 assert.deepEqual(loaded.snapshot,create.snapshot);
 assert.deepEqual(loaded.origin,origin);
 assert.deepEqual(loaded.links,[run]);
 assert.deepEqual((await api(url+'&history')).history.map(r=>r.action),['restore','trash','revert','save','create']);
 const after=await f.api({...u,run},'report');
 for(const key of ['records','results','run','draft','guide'])assert.deepEqual(after[key],before[key])
});

test('a template carries no experiment links and only its current active revision may be selected',async t=>{
 const f=fixture(t),u=await f.login(),api=(path,b,status)=>f.api(u,path,b,status);
 const first=await api('office',{...template,origin:{type:'run',id:'owner'},links:['owner']});
 const {id}=first;
 assert.equal(first.origin,null);
 assert.deepEqual(first.links,[]);
 assert.deepEqual((await api('office?kind=template')).list,[first]);
 const origin={type:'template',id};
 const copy=await api('office',{...create,origin});
 assert.deepEqual(copy.origin,{...origin,version:1});
 await api('office',{...template,action:'save',id,version:1,snapshot:doc('新版模板')});
 await api('office',{...create,origin:copy.origin},409);
 const second=await api('office',{...create,origin:{...origin,version:2},snapshot:doc('新版模板')});
 await api('office',{action:'trash',id,version:2});
 await api('office',{...create,origin},404);
 await api('office',{...create,origin:{...origin,id:copy.id}},404);
 const updated=await api('office',{...create,action:'save',id:copy.id,version:1,origin:copy.origin,snapshot:doc('手工说明')});
 assert.equal(updated.origin.version,1);
 assert.equal((await api('office?id='+second.id)).origin.version,2);
 await api('office',{action:'restore',id,version:3});
 assert.deepEqual((await api('office',{...create,origin})).origin,{...origin,version:4})
});

test('documents and templates reject foreign references, edits and reads, including historical payloads',async t=>{
 const f=fixture(t),u=await f.login(),api=(path,b,status)=>f.api(u,path,b,status);
 const {generated}=await api('accounts',{action:'create',username:'another'});
 const v=await f.login('another',generated);
 const {id:dataset}=await api('datasets',{action:'create',version:0,name:'数据',links:['owner'],description:'',
  columns:[{name:'长度',type:'number',unit:'mm'}],rows:[['10.00']]});
 const {id:result}=await api('results',{action:'create',source:'dataset:'+dataset,token:'1',name:'结果',
  config:{x:-1,y:0,group:-1,kind:'bar',aggregate:'mean',error:'none'},include:true});
 const origin={type:'result',id:result};
 const report=await api('office',{...create,origin}),base=await api('office',template);
 assert.deepEqual(report.origin,origin);
 for(const item of [report,base]){
  await f.api(v,'office?id='+item.id+'&version=1',undefined,404);
  assert.deepEqual((await f.api(v,'office?id='+item.id+'&history')).history,[]);
  await f.api(v,'office',{action:'trash',id:item.id,version:1},404)
 }
 for(const ref of [origin,{type:'template',id:base.id},{type:'run',id:'owner'}])
  await f.api(v,'office',{...create,origin:ref},404);
 await api('office',{...create,origin:{type:'dataset',id:dataset}},400);
 assert.deepEqual((await f.api(v,'office')).list,[])
});

test('malformed document bodies and unsafe resources are rejected without writes',async t=>{
 const f=fixture(t),u=await f.login();
 for(const body of [null,{}, {dataStream:9}, {dataStream:'abc'},
  {dataStream:'abc\r\n',paragraphs:[{startIndex:-1}]},
  {dataStream:'abc\r\n',textRuns:[{st:1,ed:7}]}])
  await f.api(u,'office',{...create,snapshot:{id:'foo',body}},400);
 for(const extra of [{styles:JSON.parse('{"__proto__":{}}')},{resources:[{name:'demo',data:'{"constructor":{}}'}]},
  {headers:{bad:{}}},{sheets:{}}])
  await f.api(u,'office',{...template,snapshot:{...template.snapshot,...extra}},400);
 assert.deepEqual((await f.api(u,'office')).list,[])
});
