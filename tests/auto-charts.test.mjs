import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {fixture} from './lab-fixture.mjs';
import '../public/data-model.js';

const plan='2027-01-02T10:00';
const workflow={nodes:[{key:'step',name:'记录',kind:1,details:'',mode:'relative',base:'',offset:0,fixed:plan,
 count:2,len:15,gap:60,alerts:[15],recordFields:[
  {id:'v',label:'读数',type:'number',unit:'mm',precision:2,min:null,max:null,required:true},
  {id:'g',label:'组别',type:'choice',options:['A','B'],required:true}
 ]}]};
const config={kind:'line',x:{name:'记录时间',type:'time',unit:''},y:{name:'读数',type:'number',unit:'mm'},
 group:{name:'组别',type:'category',unit:''},aggregate:'mean',error:'sd',groupValues:['A']};

async function setup(t){
 const f=fixture(t),u=await f.login();
 const api=(path,body,status)=>f.api(u,path,body,status);
 const {id}=await api('experiments',{action:'create',plan,name:'本次',workflow,customOnly:true});
 const run=async id=>(await api('experiments')).runs.find(x=>x.id===id);
 const table=id=>api('datasets?source='+id);
 const charts=async id=>(await api('charts')).charts.filter(c=>c.datasetId==='run:'+id);
 const chart={datasetId:'run:'+id,name:'趋势',action:'create',version:0,config};
 return {id,f,api,run,table,charts,chart};
}

test('single-run tables expose typed fields before the first measurement and guard chart writes, trash and restore',async t=>{
 const {id,f,api,run,table,charts,chart}=await setup(t);
 const empty=await table(id);
 assert.equal(empty.id,chart.datasetId);
 assert.equal(empty.runId,id);
 assert.deepEqual(empty.columns.slice(-2),[config.y,config.group]);
 assert.deepEqual(empty.rows,[]);
 const saved=await api('charts',chart);
 await api('charts',{...chart,config:{...config,y:{...config.y,unit:'cm'}}},400);
 await api('charts',{...chart,action:'save',id:saved.id},409);
 assert.deepEqual(await charts(id),[saved]);
 const {generated}=await api('accounts',{action:'create',username:'reader'});
 const other=await f.login('reader',generated);
 await f.api(other,'charts',chart,404);
 const denied=await f.api(other,'datasets?source='+id);
 assert.equal(denied.id,undefined);
 assert.ok(!denied.columns.some(c=>c.name===config.y.name));
 assert.deepEqual((await f.api(other,'charts')).charts,[]);
 await api('experiments',{action:'trash',id,version:(await run(id)).version});
 assert.deepEqual(await charts(id),[]);
 assert.equal((await table(id)).id,undefined);
 await api('charts',{...saved,action:'delete'},404);
 await api('experiments',{action:'restore',id,version:(await run(id)).version});
 assert.deepEqual(await charts(id),[saved]);
 assert.deepEqual(await table(id),empty);
});

test('repeat inherits only independent live and currently linked chart settings, never the original rows',async t=>{
 const {id,api,run,table,charts,chart}=await setup(t);
 const src=await run(id);
 await api('experiments',{action:'record',id,key:src.items.find(i=>i.step).key,status:'done',note:'旧备注',
   flagged:false,values:{v:'0.00',g:'A'},version:src.version,draftVersion:src.draftVersion});
 const before=await table(id);
 assert.deepEqual(before.rows[0].slice(-2),['0.00','A']);
 const saved=await api('charts',chart);
 const linked={action:'create',version:0,links:[id],name:'独立记录',description:'',
   columns:[{...config.y,unit:'cm'}],rows:[['29.0']]};
 for(const name of ['保留','取消关联','已删除']){
  const dataset=await api('datasets',{...linked,name});
  await api('charts',{...chart,name,datasetId:dataset.id,
    config:{kind:'bar',x:null,y:linked.columns[0],group:null,aggregate:'raw',error:'none'}});
  if(name==='取消关联')await api('datasets',{...linked,...dataset,links:[],action:'save'});
  if(name==='已删除')await api('datasets',{...dataset,action:'trash'});
 }
 const {id:target}=await api('experiments',{action:'create',name:'重复实验',again:true,source:id,sourceVersion:src.draftVersion});
 const fresh=await table(target);
 assert.deepEqual(fresh.columns,before.columns);
 assert.deepEqual(fresh.rows,[]);
 assert.deepEqual(fresh.links,[target]);
 assert.equal((await api('datasets')).list.length,3);
 const copies=await charts(target);
 assert.deepEqual(copies.map(c=>c.name),['趋势','保留']);
 assert.notEqual(copies[0].id,saved.id);
 assert.deepEqual(copies[0].config,saved.config);
 assert.equal(copies[1].config.y.unit,'cm');
 await api('charts',{...copies[1],action:'save'},400);
 await api('charts',{...copies[1],action:'save',config:{...copies[1].config,y:config.y}});
 await api('charts',{...copies[0],action:'delete'});
 assert.deepEqual(await table(id),before);
 assert.deepEqual(await charts(id),[saved]);
 assert.deepEqual((await charts(target)).map(c=>c.version),[2]);
});

function workbench(charts=[]){
 let seen;
 const code=['chart-recommendations.js','chart-workbench.js'].map(file=>readFileSync(new URL('../public/'+file,import.meta.url),'utf8')).join('\n');
 const create=runInNewContext(code+'\ncreateChartWorkbench',{LabData,safe:String,icon:()=>'',dataChart:{
  render:(_cols,_rows,c)=>{seen=JSON.parse(JSON.stringify(c));return ''}
 }});
 const view=create({button:()=>'',options:()=>'',request:async()=>({charts})});
 const draw=data=>{seen=null;return view.render(data,data.rows,[],false,false)};
 return {view,draw,plot:data=>{draw(data);return seen}};
}

test('chart suggestions use paired time, numeric or grouped data, with undo and explicit rebinding',async()=>{
 const time={name:'Time',type:'number',unit:'h'},value={name:'Value',type:'number',unit:''};
 const timed={columns:[time,config.group,value],rows:[['0','A','2'],['1','B','4']]};
 const {view,plot}=workbench();
 assert.deepEqual(plot(timed),{kind:'line',x:0,y:2,group:1,aggregate:'raw',error:'none'});
 view.change('kind','bar');
 view.recommend(timed,timed.rows);
 assert.equal(plot(timed).kind,'line');
 view.step(false);
 assert.equal(plot(timed).kind,'bar');
 view.reset();
 assert.equal(plot({columns:[config.y,value],rows:[['0','2'],['1','4']]}).kind,'scatter');
 view.reset();
 assert.deepEqual(plot({columns:[config.group,value],rows:[['A','0'],['B','4']]}),
   {kind:'bar',x:-1,y:1,group:0,aggregate:'mean',error:'none'});
 const data={...timed,id:'run:target',runId:'target'};
 const local=workbench([{id:'1',version:1,datasetId:data.id,name:'继承配置',config:{...config,x:time}}]);
 await local.view.load(data);
 assert.match(local.draw(data),/data-plot="y" aria-invalid="true"/);
 assert.equal(local.plot(data),null);
 local.view.change('y','2');
 assert.equal(local.plot(data).error,'sd');
});
