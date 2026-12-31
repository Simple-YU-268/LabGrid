import {createHash,randomUUID} from 'node:crypto';
import {acceptsJson,reply,transaction} from './db.mjs';
import {readDoc} from './workspace.mjs';
import '../public/data-model.js';

const fail=(error,status=400)=>reply({error},status);
const meta='id,version,stamp,actor,action,reason,deleted,name,links,row_count,col_count';
const summary=r=>({...r,links:JSON.parse(r.links)});
const full=({payload,...r})=>({...summary(r),...JSON.parse(payload)});
const stamp=t=>new Date(t+28800000).toISOString().slice(0,16);

// Pivot the latest snapshot of each iteration. Retain zero, false, and the exact
// task key and revision. Never mix fields with different units or types.
export function executionTable(db,account,run,fieldMap,projectName=null){
 // A project request must never degrade to an account-wide projection.
 const members=projectName===null?null:db.prepare(
  'SELECT id FROM lab_experiments WHERE account=? AND project=? AND deleted IS NULL ORDER BY id LIMIT 5001'
 ).all(account,projectName).map(r=>r.id);
 if(members&&!members.length)return {error:'项目不可用，请重新选择。',status:404};
 if(members?.length>5000)return {error:'项目实验超过 5000 个，请按实验分别查看。',status:413};
 const experiment=run&&db.prepare('SELECT name FROM lab_experiments WHERE account=? AND id=? AND deleted IS NULL').get(account,run);
 const columns=['实验','步骤','记录时间','状态','异常','备注','版本','实验 ID','任务键'].map((name,i)=>
  ({name,type:i===2?'time':i===0||i===3||i===4?'category':'text',unit:''}));
 const sources=[],runLabels=Object.create(null);
 const indices=new Map(),rows=[],links=new Set(),names=new Set(columns.map(c=>c.name));
 // Bind samples after all existing columns, even when a scalar and a
 // multi-sample reading share a label. Saved scalar charts retain their axes.
 const metrics=new Map(),readings=[];
 const metricKey=f=>JSON.stringify([f.label,f.unit]);
 function addColumn(name,type,unit=''){
  const c={name,type,unit};
  let suffix=1;
  while(names.has(LabData.label(c)))c.name=name+' · '+(++suffix);
  names.add(LabData.label(c));
  return columns.push(c)-1
 }
 function project(fields,row,values,bindings){
  const seen=new Map();
  for(const f of fields||[]){
   if(f.type==='samples'){
    metrics.set(metricKey(f),f);
    continue
   }
   const id=JSON.stringify([f.label,f.unit||'',f.type,f.type==='table'?f.options:null]);
   const n=(seen.get(id)||0)+1;seen.set(id,n);
   const key=id+n;
   if(!indices.has(key)){
    // An unused form field must never prevent loading existing measurements.
    if(!row&&(columns.length>=256||rows.length*(columns.length+1)>300000))return;
    const type=['number','time'].includes(f.type)?f.type:['choice','check'].includes(f.type)?'category':'text';
    indices.set(key,addColumn(f.label,type,f.unit))
   }
   if(!row)continue;
   if(bindings&&f.type==='number')bindings[indices.get(key)]=f.id;
   const v=Object.hasOwn(values,f.id)?values[f.id]:undefined;
   row[indices.get(key)]=v===undefined?'':Array.isArray(v)?JSON.stringify(v):typeof v==='boolean'?(v?'是':'否'):v
  }
 }
 const query=db.prepare(`SELECT e.*,r.name,r.project,first.stamp AS entered,
  json_extract(first.snapshot,'$.captured') AS captured
  FROM lab_execution e JOIN lab_experiments r ON r.id=e.experiment
  JOIN lab_execution first ON first.experiment=e.experiment AND first.task=e.task AND first.version=(
   SELECT min(v.version) FROM lab_execution v WHERE v.experiment=e.experiment AND v.task=e.task)
  WHERE r.account=? AND r.deleted IS NULL AND (?='' OR r.id=?) AND (? IS NULL OR r.project=?) AND e.task<>''
  AND e.version=(SELECT max(v.version) FROM lab_execution v WHERE v.experiment=e.experiment AND v.task=e.task)
  ORDER BY e.id`);
 let size=0;
 for(const r of query.iterate(account,run,run,projectName,projectName)){
  const s=JSON.parse(r.snapshot);
  if(!experiment&&!s.fields?.length)continue;
  // Editing a reading must not move its point to the correction time.
  const recorded=stamp(r.captured??r.entered);
  const source={recorded,planned:s.planned==null?'':stamp(s.planned),observed:'',updated:stamp(r.stamp)};
  runLabels[r.experiment]=r.project+' / '+r.name+' · '+r.experiment.slice(0,8);
  const row=[r.name,r.title,recorded,({open:'草稿',done:'已完成',skip:'已跳过'})[r.status],
    r.flagged?'是':'否',s.note,'v'+r.version,r.experiment,r.task];
  links.add(r.experiment);
  const bindings=fieldMap&&{};
  project(s.fields,row,s.values,bindings);
  const field=s.fields?.find(f=>f.type==='samples');
  const list=field&&Object.hasOwn(s.values,field.id)?s.values[field.id]:[];
  // Keep any task-level values on their own row, never repeated across
  // samples, and never attributed to an arbitrary sample's group.
  if(!list.length||row.slice(9).some(value=>value!=='')){
   rows.push(row);sources.push(source);fieldMap?.push(bindings);
   size+=Buffer.byteLength(JSON.stringify(row))
  }
  if(list.length){
   const base=row.slice(0,9),key=metricKey(field);
   size+=list.length*Buffer.byteLength(JSON.stringify(base))+Buffer.byteLength(JSON.stringify(list));
   for(const reading of list){
    const target=base.slice(),origin={...source,rowId:reading.id,observed:reading.observed};
    rows.push(target);
    sources.push(origin);fieldMap?.push(null);
    readings.push({target,key,reading,origin})
   }
  }
  if(columns.length>256||rows.length*columns.length>300000||size>8*1024*1024)
   return {error:'汇总过大，请按实验分别查看。'}
 }
 // Fill in the form's unanswered fields after the historical projection.
 // The first visit can already bind charts without inserting an empty row.
 if(experiment){
  links.add(run);
  const draft=readDoc(db,'draft',run);
  for(const node of draft?.nodes||[])project(node.recordFields)
 }
 let samples;
 if(metrics.size){
  const width=columns.length+4+metrics.size;
  if(width>256||rows.length*width>300000){
   if(readings.length)return {error:'汇总过大，请按实验分别查看。'}
  }else{
   samples={group:addColumn('组别','category'),sample:addColumn('样品编号','sample'),
    repeat:addColumn('重复编号','repeat'),observed:addColumn('观测时间','time'),metrics:[]};
   for(const [key,f] of metrics){
    const index=addColumn(f.label,'number',f.unit);
    samples.metrics.push(index);
    indices.set(key,index)
   }
   for(const {target,key,reading,origin} of readings){
    for(const attr of ['group','sample','repeat','observed'])target[samples[attr]]=reading[attr];
    origin.metric=indices.get(key);
    target[origin.metric]=reading.value
   }
  }
 }
 return {source:true,runLabels,sources,...(samples?{samples}:{}),...(experiment?{id:'run:'+run,runId:run}:{}),
  ...(members?{projectName,projectMembers:members}:{}),
  name:experiment?experiment.name+' · 实验数据':members?projectName+' · 项目执行记录汇总':'执行记录汇总',
  description:(members?'仅本账号当前项目的未删除实验（含归档）；每轮取最新记录。':'')+'记录时间取首次登记，更正不改时间。北京时间。',
  links:[...links],columns,rows:rows.map(row=>columns.map((_,j)=>row[j]??''))}
}

// A live table can change without a dataset revision. Bind the save request
// to the complete projection the user saw, including labels and row order.
export const resultToken=table=>createHash('sha256').update(JSON.stringify(table)).digest('base64url');

export function latestDataset(db,account,id){
 const row=db.prepare('SELECT * FROM lab_datasets WHERE account=? AND id=? ORDER BY version DESC LIMIT 1').get(account,id);
 return row&&!row.deleted?full(row):null
}

function read(db,account,q){
 if(q.has('source')||q.has('project')){
  const project=q.has('project')?q.get('project'):null;
  if(project!==null&&(!project||project.length>40||q.has('source')||q.getAll('project').length!==1))return fail('请选择有效项目。');
  // Only the live client needs scalar field IDs. Keep provenance metadata
  // out of saved result payloads, workbook exports and their version tokens.
  const fieldMap=[];
  const table=executionTable(db,account,q.get('source')||'',fieldMap,project);
  return table.error?fail(table.error,table.status||413):reply({...table,fieldMap,resultToken:resultToken(table)})
 }
 if(q.has('metrics')){
  // Reuse numeric definitions without copying measurements.
  const metrics=db.prepare(`SELECT DISTINCT json_extract(c.value,'$.name') AS name,
    json_extract(c.value,'$.unit') AS unit FROM lab_datasets d,
    json_each(d.payload,'$.columns') c WHERE d.account=? AND d.deleted IS NULL
    AND d.version=(SELECT max(version) FROM lab_datasets WHERE account=d.account AND id=d.id)
    AND json_extract(c.value,'$.type')='number' ORDER BY name,unit`).all(account);
  return reply({metrics})
 }
 if(!q.has('id')){
  const list=db.prepare(`SELECT ${meta} FROM lab_datasets d WHERE account=? AND
    version=(SELECT max(version) FROM lab_datasets WHERE account=d.account AND id=d.id)
    ORDER BY stamp DESC`).all(account).map(summary);
  return reply({list})
 }
 const id=q.get('id');
 if(q.has('history'))return reply({history:db.prepare(`SELECT ${meta} FROM lab_datasets WHERE account=? AND id=? ORDER BY version DESC`).all(account,id).map(summary)});
 const r=q.has('version')?db.prepare('SELECT * FROM lab_datasets WHERE account=? AND id=? AND version=?').get(account,id,q.get('version')):
   db.prepare('SELECT * FROM lab_datasets WHERE account=? AND id=? ORDER BY version DESC LIMIT 1').get(account,id);
 return r?reply(full(r)):fail('找不到该数据集或版本。',404)
}

function write(db,user,b){
 const {action,version,reason=''}=b,account=user.id;
 if(!['create','save','trash','restore','revert'].includes(action)||typeof reason!=='string'||reason.length>500)return fail('操作或说明无效。');
 const creating=action==='create',id=creating?randomUUID():b.id;
 if(typeof id!=='string')return fail('请选择数据集。');
 const prev=db.prepare('SELECT * FROM lab_datasets WHERE account=? AND id=? ORDER BY version DESC LIMIT 1').get(account,id);
 if(!creating&&!prev)return fail('找不到数据集。',404);
 if((prev?.version??0)!==version||!!prev?.deleted!==(action==='restore'))
  return fail('版本或状态已改变，请另存副本或重新读取。',409);
 let data=b,detail=reason.trim();
 if(action==='revert'){
  if(!Number.isInteger(b.target)||b.target>=version||!detail)return fail('请选择旧版本并填写恢复原因。');
  const old=db.prepare('SELECT * FROM lab_datasets WHERE account=? AND id=? AND version=?').get(account,id,b.target);
  if(!old)return fail('未找到版本。',404);
  data=full(old);detail='v'+b.target+' · '+detail
 }else if(['trash','restore'].includes(action))data=full(prev);
 const error=LabData.validate(data);
 if(error)return fail(error);
 const {name,links,description,rows}=data;
 const columns=data.columns.map(({name,type,unit})=>({name,type,unit}));
 const owns=db.prepare('SELECT deleted FROM lab_experiments WHERE account=? AND id=?');
 const existing=new Set(prev?JSON.parse(prev.links):[]);
 for(const link of links){
  const r=owns.get(account,link);
  if(!r||r.deleted&&!existing.has(link)&&action!=='revert')return fail('关联的实验不可用。',404)
 }
 const payload=JSON.stringify({description,columns,rows});
 if(Buffer.byteLength(payload)>4*1024*1024)return fail('请将数据拆分为每份不超过 4 MiB 的数据集。',413);
 const now=Date.now(),deleted=action==='trash'?now:null;
 db.prepare(`INSERT INTO lab_datasets(account,${meta},payload) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`)
  .run(account,id,version+1,now,user.username,action,detail,deleted,name.trim(),JSON.stringify(links),rows.length,columns.length,payload);
 return reply({id,version:version+1,stamp:now,deleted})
}

export async function datasets(req,db,user){
 if(req.method==='GET')return transaction(db,false,()=>read(db,user.id,new URL(req.url).searchParams));
 if(req.method!=='POST'||!acceptsJson(req,'datasets'))return fail('无效请求。',403);
 const body=await req.json().catch(()=>null);
 if(!body)return fail('无效数据。');
 return transaction(db,true,()=>write(db,user,body))
}
