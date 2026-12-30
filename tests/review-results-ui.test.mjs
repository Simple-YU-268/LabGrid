import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import '../public/data-model.js';

const script=readFileSync(new URL('../public/results.js',import.meta.url),'utf8');
const safe=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const stamp=Date.parse('2026-12-02T16:20:00Z');
const name='<核对>',project='=2+3';
const row=(id,sample,value)=>({id,sample,group:'甲',repeat:id,observed:'2026-12-03T08:05',value});
const value={mean:15,n:2,rows:3,task:'record-task',fieldId:'field',stamp,version:9,flagged:true,
 readings:[row('r1','01','10.00'),row('r2','01','14'),row('r3','1','18')]};
const base={name,project,id:'aaaaaaaa1',version:44,draftVersion:11,value};
const peer={...base,id:'aaaaaaaa2',value:{...value,mean:0,rows:1,n:1,flagged:false,
 readings:[row('r4','+SUM(1)','0')]}};
const missing={...base,id:'x',name:'缺测',value:null};
const metric={step:'测量',round:1,label:'宽度',type:'samples',unit:'mm',group:'甲'};
const review={id:'snapshot?1',name:'<已存结果>',stamp,source:'review',sourceName:'跨批次复盘',sourceState:'changed',
 note:'<img src=x>\n复核',metric,batches:[base,peer,missing],links:[base.id,peer.id,missing.id]};

// Open through the actual mixed results list, then follow the detail and CSV buttons.
async function open(data){
 const calls=[],nodes=new Map(),files=[];
 const node=key=>{
  if(!nodes.has(key))nodes.set(key,{insertAdjacentHTML(){}});
  return nodes.get(key)
 };
 const link={dataset:{result:data.id}};
 const box={querySelector:node,querySelectorAll:()=>[link]};
 const dlg={setAttribute(){},isConnected:true,addEventListener(){},showModal(){this.open=true},
  querySelector:q=>q==='section'?box:node(q)};
 const document={body:{append(){}},createElement:tag=>tag==='dialog'?dlg:{click(){}}};
 const ui=runInNewContext(script+'\nresultUI',{document,LabData,safe,icon:()=>'',dataChart:{inspect(){},render:()=>'<svg/>'},
   Blob,URL:{createObjectURL:blob=>files.push(blob)},setTimeout(){},addEventListener(){}});
 await ui.list(async(query,body,target)=>{
  calls.push([query,body,target]);
  const {id,name,stamp,source,sourceName,links}=data;
  return query.includes('&id=')?data:{results:[{id,name,stamp,source,sourceName,links}]}
 });
 const list=box.innerHTML;
 await link.onclick();
 assert.equal(node('[role=alert]').textContent,'');
 return {list,html:box.innerHTML,calls,back:node('[data-list]').onclick,csv:async()=>{
  node('[data-csv]').onclick();return files[0].text()
 }}
}

test('saved reviews are read-only, distinguish duplicate batch names and keep their values after a correction',async()=>{
 const before=structuredClone(review);
 const {list,html,calls,back}=await open(review);
 assert.match(list,/跨批次复盘 · 3 批/);
 assert.match(list,/&lt;已存结果&gt;/);
 assert.deepEqual(calls,[['?reviews=1',null,'results'],['?reviews=1&id=snapshot%3F1',null,'results']]);
 for(const text of ['来源已更新','2026-12-03 00:20','aaaaaaaa1','aaaaaaaa2','<strong>15</strong>','<strong>0</strong>',
  '-15','无对应读数','异常','记录 v9','流程 v11','纳入明细 · 4 行','10.00','01','2026-12-03 08:05',
  'archive.html?experiment=aaaaaaaa1&amp;recompute=snapshot%3F1#report','&lt;img src=x&gt;'])assert.ok(html.includes(text),text);
 assert.doesNotMatch(html,/<img|<核对>|office.html|data-toggle|加入实验报告|NaN|Infinity/);
 await back();assert.equal(calls.length,3);
 assert.deepEqual(before,review)
});

test('frozen CSV includes exactly the recorded rows with text IDs, source references and safe formula characters',async()=>{
 const {csv}=await open(review);
 const [head,...rows]=LabData.parse(await csv(),',');
 const col=name=>rows.map(row=>row[head.indexOf(name)]);
 assert.equal(rows.length,4);
 assert.deepEqual(col('原始读数'),['10.00','14','18','0']);
 assert.deepEqual(col('样品编号'),['01','01','1',"'+SUM(1)"]);
 assert.deepEqual(col('批次结果'),['15','15','15','0']);
 assert.deepEqual(col('标记异常'),['是','是','是','否']);
 assert.deepEqual(col('行 ID'),['r1','r2','r3','r4']);
 assert.deepEqual(col('实验 ID'),[base.id,base.id,base.id,peer.id]);
 assert.equal(col('项目')[0],"'=2+3");
 assert.equal(col('记录版本')[0],'9');
 assert.equal(col('任务键')[0],'record-task');
 assert.equal(col('观测时间')[0],'2026-12-03T08:05')
});

test('an unavailable source keeps scalar detail and download but does not offer partial recomputation',async()=>{
 const reading={value:'-0.1250',id:'',sample:'',group:'',observed:'',repeat:''};
 const single={...base,value:{...value,mean:-.125,n:1,rows:1,readings:[reading]}};
 const {html,csv}=await open({...review,sourceState:'unavailable',metric:{...metric,type:'number',group:''},batches:[missing,single]});
 assert.match(html,/来源不可用/);
 assert.match(html,/-0.1250/);
 assert.doesNotMatch(html,/重算<|recompute=|样品编号|样品均值|重复|undefined|NaN/);
 assert.match(await csv(),/,"-0.1250",/);
});

test('regular chart snapshots keep their chart, office, report and original row export paths',async()=>{
 const chart={id:'chart',stamp,name,source:'dataset:table',sourceName:'old',columns:[{name:'读数',type:'number'}],
  filter:{matchColumn:-1,sort:-1},config:{y:0,aggregate:'raw',error:'none'},indices:[5],rows:[['-10.00']],links:['run']};
 const {html,csv}=await open(chart);
 assert.match(html,/office.html\?result=chart/);
 assert.match(html,/data-toggle/);
 assert.match(html,/<svg\/>/);
 assert.equal(await csv(),'"原行号","读数"\r\n"6","-10.00"')
});
