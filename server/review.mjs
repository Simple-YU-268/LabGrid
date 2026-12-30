import {createHash} from 'node:crypto';
import {reply} from './db.mjs';
import {findRun} from './experiments.mjs';
import {states} from './execution.mjs';
import {agenda} from './ical-feed.ts';
import {timingSummary} from './timing.mjs';
import {readDoc} from './workspace.mjs';
import {reportVersion} from './report-version.mjs';
import {reviewMetrics,metricKey} from './review-metrics.mjs';

export const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const error=(error,status=400)=>reply({error},status);

// These versions cover active branches, the definition of a round, and
// every edit to a reading, even if it is later reverted to the same value.
export function sourceToken(db,selected){
 const query=db.prepare(`SELECT
    (SELECT max(version) FROM lab_revisions WHERE owner=? AND kind='draft') AS workflow,
    (SELECT max(id) FROM lab_execution WHERE experiment=? AND task<>'') AS record`);
 return digest(selected.map(e=>[e.id,e.version,query.get(e.id,e.id)]))
}

export function resolveBatches(db,account,ids){
 if(!Array.isArray(ids)||ids.length<1||ids.length>4||
    ids.some(id=>typeof id!=='string'||!id.trim()||id.length>80||id.includes('\0'))||new Set(ids).size!==ids.length)
   return error('请选择一至四个不同的实验。');
 const selected=ids.map(id=>findRun(db,account,id));
 if(selected.some(e=>!e||e.deleted))return error('所选实验已移除或无法访问，请重新选择。',404);
 return selected
}

// Old titles include a generated suffix when a step repeats. Use the actual
// workflow version to disambiguate literal names such as “A · 第 1 轮”.
// Keep only names and counts in memory, even for large historical drafts.
function legacySteps(db,run,records){
 const groups=new Map();
 for(const record of records){
  const version=record.sourceDraft??record.draftVersion;
  if(record.stepName!=null||record.status!=='done'||!Number.isSafeInteger(version)||version===run.draftVersion)continue;
  if(!groups.has(version))groups.set(version,[]);
  groups.get(version).push(record)
 }
 for(const [version,rows] of groups){
  const draft=readDoc(db,'draft',run.id,version);
  const nodes=new Map(draft?.nodes.map(n=>[n.key,n]));
  for(const row of rows){
   const [id,step,j]=JSON.parse(row.task);
   const n=nodes.get(step),title=row.sourceTitle??row.title;
   if(n&&draft.id===id&&title===n.name+(n.count>1?' · 第 '+(j+1)+' 轮':''))
    row.stepName=n.name;
   else if(!n&&title.endsWith(' · 第 '+(j+1)+' 轮'))row.unknownDefinition=true
  }
 }
}

// A metric key is only a hint for narrowing reads. The current agenda and
// reviewMetrics still decide eligibility, ambiguity and the exact field/group.
function candidateTasks(draft,wanted){
 let parts;
 try{parts=JSON.parse(wanted)}catch{return new Set()}
 if(!draft||!Array.isArray(parts)||parts.length!==6)return new Set();
 const [name,round]=parts;
 return new Set(draft.nodes.filter(n=>n.name.trim()===name&&Number.isSafeInteger(round)&&round>=1&&round<=n.count)
  .map(n=>JSON.stringify([draft.id,n.key,round-1])))
}

// Use the same current occurrences for the chart, details and saved result.
// Only a requested metric includes its underlying rows, never the full form.
function project(db,selected,wanted=''){
 // Keep the byte limit across all current revisions, including unrequested
 // steps. SQLite can read octet_length from the row header without copying text.
 const read=db.prepare(`SELECT task,version,stamp,reason,status,title,octet_length(snapshot) AS bytes,
   CASE WHEN ? THEN snapshot END AS snapshot
   FROM lab_execution WHERE experiment=? AND task=? AND version=?`);
 const current=db.prepare("SELECT coalesce(max(version),0) AS version FROM lab_revisions WHERE owner=? AND kind='draft'");
 const completedMarks=db.prepare('SELECT task,completed FROM lab_task_marks WHERE experiment=?');
 const count=db.prepare("SELECT count(DISTINCT task) AS n FROM lab_execution WHERE experiment=? AND task<>''");
 let remaining=32*1024*1024;
 const batches=[];
 for(const e of selected){
  const {id,name,project,state,version}=e;
  const batch={id,name,project,version,draftVersion:current.get(id).version};
  const draft=readDoc(db,'draft',id);
  const targets=wanted?candidateTasks(draft,wanted):null;
  const entries=states(db,id);
  const marks=new Map(completedMarks.all(id).map(m=>[m.task,m.completed]));
  const items=agenda(null,draft,[],entries).sort((a,b)=>a.start-b.start);
  const records=[],anomalies=[];
  for(const item of items){
   const {key,title}=item,entry=entries.get(key);
   const status=entry?.status||(marks.has(key)?'done':'open');
   const revision=entry?.version||0,flagged=!!entry?.flagged;
   Object.assign(item,{status,revision,deferred:!!entry?.deferred});
   if(!revision)continue;
   const {snapshot,bytes,...row}=read.get(Number(!targets||targets.has(key)),id,key,revision);
   remaining-=bytes;
   if(remaining<0)return error('复盘记录过大，请减少批次或分开查看。',413);
   if(snapshot===null)continue;
   const record={...row,...JSON.parse(snapshot)};
   records.push(record);
   // Full review already parsed the execution. Reuse its timing fields
   // instead of having SQLite parse the same form again for every timestamp.
   if(!wanted)entries.set(key,record);
   if(!wanted&&(flagged||status==='skip')){
    anomalies.push({key,title,status,flagged,note:record.note||'',reason:row.reason,version:revision,stamp:row.stamp})
   }
  }
  legacySteps(db,batch,records);
  const data=reviewMetrics({items},draft,records,wanted);
  if(wanted){
   const value=data.metrics[0]??null;
   if(data.metrics.length>1||value&&value.rows!==value.readings.length)return error('无法核对读数，请查看原记录。',409);
   batches.push({...batch,value});
   continue
  }
  const {completed,timed,plannedMinutes,actualMinutes,delayed,steps}=timingSummary(draft,items,entries,marks);
  batches.push({
    ...batch,state,total:items.length,completed,retired:count.get(id).n-records.length,
    drafts:records.filter(r=>r.status==='open').length,
    skipped:items.filter(i=>i.status==='skip').length,timed,plannedMinutes,actualMinutes,delayed,
    steps:steps.map(({key,title,count,median,planned})=>({key,title,count,median,planned})),
    anomalies,...data
  })
 }
 return batches
}

export function comparison(db,selected,key,token){
 if(typeof key!=='string'||key.length>2048||!key)return error('请先选择指标。');
 if(token!==sourceToken(db,selected))return error('来源已更新，请刷新复盘后核对。',409);
 const batches=project(db,selected,key);
 if(batches instanceof Response)return batches;
 const match=batches.find(b=>b.value)?.value;
 if(!match||metricKey(match)!==key)return error('没有对应的读数，请核对步骤、轮次和单位。',409);
 const {step,round,type,label,unit,group}=match;
 return {metric:{step,round,type,label,unit,group},batches,token}
}

// All reads occur in the same transaction, including the version check.
export function review(db,base,q){
 if(q.getAll('review').length!==1||q.get('review')!=='1')return error('请选择一至四个不同的实验。');
 const selected=resolveBatches(db,base.account,[base.id,...q.getAll('compare')]);
 if(selected instanceof Response)return selected;
 const batches=project(db,selected);
 if(batches instanceof Response)return batches;
 return reply({generated:Date.now(),revision:reportVersion(db,base),token:sourceToken(db,selected),batches})
}
