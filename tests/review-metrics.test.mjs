import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewMetrics} from '../server/review-metrics.mjs';

const scalar={id:'length',label:'长度',unit:'mm',type:'number'};
const sample={...scalar,id:'readings',type:'samples'};
const node={key:'measure',name:'测量',count:1};
const draft={id:'test',nodes:[node]};
const task=(step,j=0)=>JSON.stringify([draft.id,step,j]);
const item=(step=node.key,j=0)=>({step,key:task(step,j),status:'done',revision:1});
const record=(values,fields=[scalar],i=item())=>({
 task:i.key,fields,values,status:i.status,version:i.revision
});
const row=(sample,value,group='甲')=>({group,sample,value});
const number={step:'测量',round:1,label:'长度',unit:'mm',type:'number',group:'',mean:0,n:1,rows:1};
const samples={...number,type:'samples'};

test('sample repeats carry one vote per sample, grouped separately with exact IDs and valid zeroes',()=>{
 const readings=[row('01','0'),row('01','2'),row('1','9'),row('02',''),row('01','-2','乙'),
  row('01','4e-1',''),row('','','空组'),row('02','bad','空组')];
 const r=record({readings},[sample]);
 const before=structuredClone(r);
 assert.deepEqual(reviewMetrics({items:[item()]},draft,[r]),{
  metrics:[{...samples,group:'甲',mean:5,n:2,rows:3},{...samples,group:'乙',mean:-2},{...samples,mean:0.4}],
  ambiguous:0
 });
 assert.deepEqual(r,before)
});

test('over eight sample groups are preserved without plotting limits',()=>{
 const readings=Array.from({length:12},(_,i)=>row('01',String(i),'G'+i));
 const {metrics}=reviewMetrics({items:[item()]},draft,[record({readings},[sample])]);
 assert.deepEqual(metrics,readings.map(({group,value})=>({...samples,group,mean:+value})))
});

test('rounds match by task key and current revision, independent of record order, schedule and flag',()=>{
 const a={...item(),revision:2,flagged:true},b=item(node.key,1),c={...item(node.key,2),status:'skip'};
 const d={...item(node.key,3),status:'open'},e=item('removed'),f=item('pending');
 const run={items:[b,c,d,e,a,{key:'timer'}]};
 const workflow={...draft,nodes:[{...node,count:4,recordFields:[{...scalar,unit:'cm'}]},{...node,key:'pending'}]};
 const records=[record({length:'12'},[scalar],b),record({length:'0'},[scalar],a),record({length:'99'}),
  ...[c,d,e,f].map(i=>record({length:'50'},[scalar],i)),record({length:'99'},[scalar],item(node.key,4))];
 assert.deepEqual(reviewMetrics(run,workflow,records),{
  metrics:[number,{...number,round:2,mean:12}],ambiguous:0
 });
 assert.deepEqual(reviewMetrics(run,null,records),{metrics:[],ambiguous:0})
});

test('step or field ambiguity omits only valid affected estimates; units and field types stay distinct',()=>{
 const other={...node,key:'other'},unique={key:'separate',name:'单独测量',count:1};
 const i=item(unique.key),duplicated={...scalar,id:'other'},cm={...scalar,id:'cm',unit:'cm'};
 const run={items:[item(),item(other.key),i]};
 const records=[record({length:'1'}),record({length:''},[scalar],item(other.key)),
  record({length:'3',other:'4',cm:'2',readings:[row('A','5')],memo:'6'},
   [scalar,duplicated,cm,sample,{id:'memo',type:'text',label:'备注'}],i)];
 assert.deepEqual(reviewMetrics(run,{...draft,nodes:[node,other,unique]},records),{
  metrics:[{...number,step:unique.name,unit:'cm',mean:2},{...samples,step:unique.name,group:'甲',mean:5}],
  ambiguous:3
 })
});

test('summary-only analysis uses exactly the plotted sample weights and missing-value rules',()=>{
 const columns=[{type:'sample'},{type:'number'},{type:'category',name:'分组'}];
 const rows=[['01','0','A'],['01','10','A'],['1','0.05','A'],['01','-2e-3','B'],
  ['01','','A'],['','0','B'],['  ','3','A'],['1','bad','A'],['02','-1','C']];
 const opts={samples:{sample:0,group:2}};
 for(const groupValues of [undefined,['A','B'],['missing']]){
  const config={kind:'bar',x:-1,y:1,group:2,groupValues,aggregate:'sample',error:'none'};
  const {summary,skipped}=LabChart.analyze(columns,rows,config,opts);
  assert.deepEqual(LabChart.analyze(columns,rows,config,{...opts,summaryOnly:true}),{summary,skipped})
 }
});
