import '../public/data-model.js';
import '../public/data-chart.js';

const columns=[{type:'sample'},{type:'number'}];
const bySample={kind:'bar',x:-1,y:1,group:-1,aggregate:'sample',error:'none'};
const fieldKey=f=>JSON.stringify([f.type,f.label,f.unit??'']);

function duplicates(values){
 const seen=new Set(),repeated=new Set();
 for(const key of values){
  if(seen.has(key))repeated.add(key);
  seen.add(key)
 }
 return repeated
}

function estimates(type,value){
 if(type==='number')return value!==''&&LabData.valid(value,'number')?[{group:'',mean:Number(value),n:1,rows:1}]:[];
 const groups=new Map(),results=[];
 for(const row of value){
  if(!groups.has(row.group))groups.set(row.group,[]);
  groups.get(row.group).push([row.sample,row.value])
 }
 // Use the chart's weighting and missing-value rules. Each group is a
 // separate comparison, not a single plot with a limit of eight series.
 for(const [group,rows] of groups){
  const {summary}=LabChart.analyze(columns,rows,bySample,{samples:{sample:0}});
  if(summary.n)results.push({group,mean:summary.mean,n:summary.n,rows:summary.rowCount})
 }
 return results
}

export function reviewMetrics(run,draft,records){
 const metrics=[];
 let ambiguous=0;
 if(!draft)return {metrics,ambiguous};
 const items=new Map(run.items.filter(i=>i.step).map(i=>[i.key,i]));
 const active=new Set(Array.from(items.values(),i=>i.step));
 const nodes=draft.nodes.filter(node=>active.has(node.key));
 const repeatedSteps=duplicates(nodes.map(node=>node.name.trim()));
 const completed=new Map();
 for(const record of records){
  const item=items.get(record.task);
  if(item?.status==='done'&&record.status==='done'&&record.version===item.revision)
   completed.set(record.task,record)
 }
 // Follow workflow order, not correction time. Display labels can identify
 // comparable measurements across batches, but never identify a local record.
 for(const node of nodes){
  const step=node.name.trim();
  for(let j=0;j<node.count;j++){
   const key=JSON.stringify([draft.id,node.key,j]);
   const record=completed.get(key);
   if(!record||items.get(key).step!==node.key)continue;
   // An edited form cannot retroactively rename a field or change its unit.
   const fields=(record.fields||[]).filter(f=>f.type==='number'||f.type==='samples');
   const repeatedFields=duplicates(fields.map(fieldKey));
   for(const field of fields){
    if(!Object.hasOwn(record.values,field.id))continue;
    const {label,unit='',type}=field;
    const values=estimates(type,record.values[field.id]);
    if(repeatedSteps.has(step)||repeatedFields.has(fieldKey(field)))ambiguous+=values.length;
    else for(const v of values)metrics.push({step,round:j+1,label,unit,type,...v})
   }
  }
 }
 return {metrics,ambiguous}
}
