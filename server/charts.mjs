import {randomUUID} from 'node:crypto';
import {acceptsJson,reply,transaction} from './db.mjs';
import {executionTable} from './datasets.mjs';

const fail=(error,status=400)=>reply({error},status);
const validId=id=>typeof id==='string'&&id.length>0&&id.length<=80&&!id.includes('\0');

// Live charts belong to an experiment's virtual table. Its measurements
// are always projected from that experiment's own execution snapshots.
const activeRun=(db,account,id)=>db.prepare('SELECT 1 FROM lab_experiments WHERE account=? AND id=? AND deleted IS NULL').get(account,id);
const latestDataset=`SELECT d.id,d.links FROM lab_datasets d
 WHERE d.account=? AND d.deleted IS NULL
 AND d.version=(SELECT MAX(version) FROM lab_datasets WHERE account=d.account AND id=d.id)`;

// Called in the same transaction as experiment creation. Copy only the chart
// definitions, including their explicit comparisons. Never copy tables or rows.
export function copyRunCharts(db,account,sourceId,targetId){
 if(sourceId===targetId||!activeRun(db,account,sourceId)||!activeRun(db,account,targetId))throw Error('实验不可用');
 const owned='run:'+sourceId;
 const charts=db.prepare(`SELECT c.name,c.config FROM lab_charts c
   WHERE c.account=? AND (c.dataset=? OR c.dataset IN (
     SELECT id FROM (${latestDataset}) WHERE EXISTS (SELECT 1 FROM json_each(links) WHERE value=?)
   )) ORDER BY c.dataset=?,c.stamp,c.rowid`).all(account,owned,account,sourceId,owned);
 const insert=db.prepare(`INSERT INTO lab_charts(account,id,dataset,name,version,stamp,config)
   VALUES(?,?,?,?,1,?,?)`);
 const stamp=Date.now();
 for(const c of charts)insert.run(account,randomUUID(),'run:'+targetId,c.name,stamp,c.config);
 return charts.length
}

function list(db,account){
 // Trash hides charts but never purges them. Restoring the parent resurfaces them.
 const rows=db.prepare(`SELECT c.id,c.dataset AS datasetId,c.name,c.version,c.stamp,c.config
   FROM lab_charts c WHERE c.account=? AND (c.dataset IN (SELECT id FROM (${latestDataset}))
   OR c.dataset IN (SELECT 'run:'||id FROM lab_experiments WHERE account=? AND deleted IS NULL))
   ORDER BY c.stamp DESC,c.rowid DESC`).all(account,account,account);
 return reply({charts:rows.map(r=>({...r,config:JSON.parse(r.config)}))})
}

// Match columns by definition rather than position. Never persist arbitrary
// request fields, measurements or derived statistics in a chart.
function normalize(input,columns,sampleMetrics){
 const {kind,x,y,group,aggregate,error}=input??{};
 if(!['line','bar','scatter'].includes(kind)||!['raw','mean','sample'].includes(aggregate)||
   !['none','sd','sem'].includes(error)||(aggregate==='raw'&&error!=='none'))return null;
 const match=ref=>ref===null?null:columns.find(c=>c.name===ref?.name&&c.type===ref.type&&c.unit===ref.unit);
 const horizontal=match(x),vertical=match(y),series=match(group);
 if(horizontal===undefined||vertical?.type!=='number'||series===undefined)return null;
 const config={kind,x:horizontal,y:vertical,group:series,aggregate,error};
 if(aggregate==='sample'){
  // Never silently reuse an unrelated ID column on another table.
  const sample=match(input.sample);
  if(sample?.type!=='sample'||columns.filter(c=>c.type==='sample').length!==1||
     sampleMetrics&&!sampleMetrics.includes(columns.indexOf(vertical)))return null;
  config.sample=sample
 }
 return config
}

function write(db,account,body){
 const {action,datasetId,version}=body,creating=action==='create';
 if(!['create','save','delete'].includes(action)||!validId(datasetId)||(!creating&&!validId(body.id)))
  return fail('请选择有效的数据集和图表。');
 const id=creating?randomUUID():body.id;
 const run=datasetId.startsWith('run:')?datasetId.slice(4):'';
 let columns,sampleMetrics;
 if(run){
  if(!activeRun(db,account,run))return fail('实验不存在或已移入回收站。',404);
  if(action!=='delete'){
   const table=executionTable(db,account,run);
   if(table.error)return fail(table.error,413);
   columns=table.columns;sampleMetrics=table.samples?.metrics||[]
  }
 }else{
  const dataset=db.prepare(`SELECT deleted,json_extract(payload,'$.columns') AS columns FROM lab_datasets
    WHERE account=? AND id=? ORDER BY version DESC LIMIT 1`).get(account,datasetId);
  if(!dataset||dataset.deleted!==null)return fail('数据集不存在或已移入回收站。',404);
  columns=JSON.parse(dataset.columns)
 }
 const where='WHERE account=? AND id=? AND dataset=?';
 const key=[account,id,datasetId];
 const previous=creating?null:db.prepare('SELECT version FROM lab_charts '+where).get(...key);
 if(!creating&&!previous)return fail('找不到该图表。',404);
 if(version!==(previous?.version??0))return fail('图表已更改，请刷新或另存副本。',409);
 if(action==='delete'){
  db.prepare('DELETE FROM lab_charts '+where).run(...key);
  return reply({id,version:version+1})
 }
 const name=typeof body.name==='string'?body.name.trim():'';
 if(!name||name.length>100||/[\r\n\t\0]/.test(name))return fail('请填写有效的图表名称（最多 100 字）。');
 const config=normalize(body.config,columns,sampleMetrics);
 if(!config)return fail('请检查图表配置，确认列名、类型和单位与已保存的数据集一致。');
 const {groupValues}=body.config;
 if(groupValues!==undefined){
  if(!config.group)return fail('请先指定分组列，再选择对比组。');
  if(!Array.isArray(groupValues)||groupValues.length<1||groupValues.length>8)
   return fail('请选择 1 至 8 个对比组。');
  const {type}=config.group;
  if(groupValues.some(v=>!LabData.valid(v,type)))return fail('分组值与分组列类型不匹配或超过 4000 字。');
  // Preserve the original labels, including groups absent from a newer revision.
  // Only the comparison key is numeric. A blank value is distinct from zero.
  const keys=groupValues.map(v=>LabData.groupKey(v,type));
  if(new Set(keys).size!==keys.length)return fail('请勿重复选择同一组。');
  if(Buffer.byteLength(JSON.stringify(groupValues))>32*1024)return fail('所选分组值合计超过 32 KiB，请减少选择或缩短分组名称。',413);
  config.groupValues=groupValues
 }
 const stamp=Date.now(),values=[name,version+1,stamp,JSON.stringify(config),...key];
 if(creating)db.prepare('INSERT INTO lab_charts(name,version,stamp,config,account,id,dataset) VALUES(?,?,?,?,?,?,?)').run(...values);
 else db.prepare('UPDATE lab_charts SET name=?,version=?,stamp=?,config=? '+where).run(...values);
 return reply({id,datasetId,name,version:version+1,stamp,config})
}

export async function charts(req,db,user){
 if(req.method==='GET')return transaction(db,false,()=>list(db,user.id));
 if(req.method!=='POST'||!acceptsJson(req,'charts'))return fail('无效请求。',403);
 const body=await req.json().catch(()=>null);
 if(!body)return fail('无效数据。');
 return transaction(db,true,()=>write(db,user.id,body))
}
