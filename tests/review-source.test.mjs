import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {fixture} from './lab-fixture.mjs';
import '../public/export.js';

const code=readFileSync(new URL('../public/review-source.js',import.meta.url),'utf8');
const safe=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const component=labFetch=>runInNewContext(code+'\nLabReviewSource',{LabExport,safe,icon:()=>'',URLSearchParams,labFetch});
const batch={id:'exp',name:'试验 <甲>',project:'测试',version:5,draftVersion:2};
const metric={type:'samples',label:'长度',unit:'mm',group:'甲',step:'测量',round:2};
const value={mean:15,n:2,rows:3,task:'["a","b",1]',version:3,stamp:1,flagged:true,fieldId:'len',
 readings:[
  {id:'a',group:'甲',sample:'01',repeat:'a',observed:'2027-05-02T10:03',value:'10.00'},
  {id:'b',group:'甲',sample:'01',repeat:'b',observed:'',value:'14'},
  {id:'c',group:'甲',sample:'1',repeat:'',observed:'',value:'18'}
 ]};

test('review source retains text sample IDs, original decimals and observation times within a group',()=>{
 const input=structuredClone(value);
 input.readings.push({...input.readings[0],value:'999',group:'乙'},{...input.readings[1],value:''});
 const before=structuredClone(input);
 const body=component().details(batch,metric,input);
 assert.deepEqual(input,before);
 assert.match(body,/试验 &lt;甲&gt;/);
 assert.match(body,/样品等权均值 · 2 个样品 · 3 行/);
 assert.match(body,/15 mm/);
 assert.match(body,/样品 01.*均值 12 mm.*10\.00 mm.*14 mm.*样品 1.*均值 18 mm/s);
 assert.match(body,/2027-05-02 10:03/);
 assert.match(body,/记录 v3.*异常/);
 assert.doesNotMatch(body,/999|<甲>|NaN/)
});

test('scalar zero stays visible without a fictitious sample or observation time',()=>{
 const body=component().details(batch,{...metric,type:'number'},{...value,mean:0,readings:[{value:'0.000'}]});
 assert.match(body,/单值/);
 assert.match(body,/原始读数.*0\.000 mm/s);
 assert.doesNotMatch(body,/样品|重复|观测时间/)
});

test('source history reads only the selected task and seeks past ten newer revisions using the real cursor',async t=>{
 const f=fixture(t),user=await f.login();
 const post=body=>f.api(user,'experiments',body);
 const plan='2027-05-02T08:00';
 const field={type:'number',id:'len',label:'长度',unit:'mm',required:false,min:null,max:null,precision:null};
 const node={name:'观察',key:'read',mode:'relative',kind:1,base:'',offset:0,details:'',
  count:2,len:15,gap:60,fixed:plan,recordFields:[field]};
 const {id}=await post({action:'create',plan,name:'测试',customOnly:true,workflow:{nodes:[node]}});
 const run=(await f.api(user,'experiments')).runs.find(r=>r.id===id);
 const task=run.items[1].key;
 const save=(key,base,len,reason='')=>post({action:'record',id,key,base,draftVersion:run.draftVersion,
  status:'done',values:{len},flagged:false,note:'',reason});
 await save(task,0,'0.00');
 await save(run.items[0].key,0,'999');
 await save(task,1,'10.00','<更正>');
 const path='experiments?records='+id+'&task='+encodeURIComponent(task);
 const original=(await f.api(user,path)).history[0];
 for(let i=2;i<13;i++)await save(task,i,String(i),'更正 '+i);
 const calls=[];
 const ui=component((url,options)=>{
  calls.push(new URL(url,'https://lab.example.org').searchParams);
  assert.equal(options.cache,'no-store');
  assert.equal(options.body,undefined);
  return f.raw(user,url)
 });
 const target={...value,task,version:original.version,stamp:original.stamp};
 const {records,before,found}=await ui.historyPage(run,target,new AbortController().signal);
 assert.equal(calls.length,2);
 assert.equal(calls[1].get('before'),String(records[9].id));
 assert.equal(before,null);
 assert.ok(found);
 assert.equal(records.length,13);
 assert.ok(records.every(r=>r.task===task&&r.experiment===id));
 const html=records.map(r=>ui.revision(r,target)).join('');
 assert.equal(html.match(/data-rs-origin/g).length,1);
 assert.match(html,/v2 · 已完成 · 本次采用.*&lt;更正&gt;.*10\.00 mm/s);
 assert.doesNotMatch(html,/<更正>|999 mm/);
 assert.doesNotMatch(ui.revision(original,{...target,stamp:target.stamp+1}),/data-rs-origin/);
 assert.doesNotMatch(ui.revision(original,{...target,fieldId:'another'}),/10\.00 mm/);
 const current={...target,version:records[0].version,stamp:records[0].stamp};
 const first=await ui.historyPage(run,current);
 assert.equal(first.records.length,10);
 const rest=await ui.historyPage(run,current,undefined,first.before,first.found);
 assert.equal(rest.records.length,3);
 assert.equal(rest.before,null);
 assert.equal(rest.found,true)
});

test('history rejects stale cursors, wrong tasks or batches and deleted experiments',async()=>{
 const row={...value,experiment:batch.id,id:10};
 for(const other of [{...row,task:'wrong'},{...row,experiment:'wrong'},row]){
  const ui=component(async()=>({ok:true,json:async()=>({history:[other],more:true})}));
  await assert.rejects(ui.historyPage(batch,value,undefined,10),/无法核对/)
 }
 await assert.rejects(component(async()=>({status:404})).historyPage(batch,value),/原实验已移除/)
});
