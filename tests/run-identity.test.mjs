import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {fixture} from './lab-fixture.mjs';
import '../public/data-model.js';

const read=name=>readFileSync(new URL('../public/'+name+'.js',import.meta.url),'utf8');
const chart=runInNewContext(read('data-chart')+'\ndataChart',{LabData,safe:String});
const create=runInNewContext(read('chart-recommendations')+'\n'+read('chart-workbench')+'\ncreateChartWorkbench',{LabData,safe:String,icon:()=>'',dataChart:chart});
const plan='2027-02-01T08:00';
const workflow={nodes:[{key:'measure',name:'测量',kind:1,details:'',mode:'relative',base:'',offset:0,fixed:plan,
 count:1,len:15,gap:60,alerts:[],recordFields:[{id:'v',label:'长度',type:'number',unit:'mm',precision:2,min:null,max:null,required:true}]}]};
async function setup(t){
 const f=fixture(t),u=await f.login(),api=(path,body)=>f.api(u,path,body);
 async function write(id,v){
  const current=(await api('experiments')).runs.find(x=>x.id===id);
  await api('experiments',{action:'record',id,key:current.items[0].key,status:'done',note:'',flagged:false,
   values:{v:String(v)},version:current.version,draftVersion:current.draftVersion,reason:'复核'})
 }
 async function add(name,project,value){
  const {id}=await api('experiments',{action:'create',plan,name,project,workflow,customOnly:true});
  await write(id,value);return id
 }
 return {api,add,write}
}
test('cross-run recommendations disambiguate identical names, explicit pooling warns and >8 asks for selection',async t=>{
 const {api,add}=await setup(t);
 const a=await add('试件','甲',1),b=await add('试件','乙',3);
 await add('对照','甲',9);
 const data=await api('datasets?source=');
 const view=create({button:()=>'',options:()=>'',request:async()=>({charts:[]})});
 const render=table=>view.render(table,table.rows,[],false,true);
 const html=render(data);
 assert.ok(html.includes(data.runLabels[a])&&html.includes(data.runLabels[b]));
 assert.notEqual(data.runLabels[a],data.runLabels[b]);
 assert.match(html,/共 3 组/);
 view.change('group','0');
 assert.match(render(data),/同名实验将合并/);
 for(let i=0;i<6;i++)await add('试件','甲',i);
 view.reset();
 assert.match(render(await api('datasets?source=')),/最多显示 8 个分组/)
});
test('correcting an online reading retains the original time, with a separate update stamp',async t=>{
 const {api,add,write}=await setup(t);
 const id=await add('复核','甲',1);
 const table=()=>api('datasets?source='+id);
 const before=await table();
 const now=Date.now();
 t.mock.method(Date,'now',()=>now+120000);
 await write(id,0);
 const after=await table();
 assert.equal(after.rows.length,1);
 assert.equal(after.rows[0][2],before.rows[0][2]);
 assert.equal(after.rows[0].at(-1),'0');
 assert.equal(after.sources[0].planned,plan);
 assert.equal(after.sources[0].observed,'');
 assert.notEqual(after.sources[0].updated,before.sources[0].updated)
});
