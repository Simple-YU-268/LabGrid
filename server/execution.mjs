import {effectiveDelay,overlayShifts} from './reschedule.mjs';
import {timeSnapshot} from './timing.mjs';
import {reply} from './db.mjs';
import {Schedule} from './schedule.mjs';
import {agenda} from './ical-feed.ts';
import {readDoc} from './workspace.mjs';
import '../public/data-model.js';

const fail=(error,status=400)=>reply({error},status);
const text=(v,n)=>typeof v==='string'&&v.length<=n;
const latest=(db,id,key)=>db.prepare('SELECT * FROM lab_execution WHERE experiment=? AND task=? ORDER BY version DESC LIMIT 1').get(id,key);
export function states(db,id,withTimes=false){
  // Calendar subscriptions need only status and defer fields. Keep actual
  // and recorded times on the private summary path.
  const extra=withTimes?`,json_extract(e.snapshot,'$.planned') planned,
    json_extract(e.snapshot,'$.effective') effective,
    json_extract(e.snapshot,'$.plannedMinutes') plannedMinutes,
    json_extract(e.snapshot,'$.actualStart') actualStart,
    json_extract(e.snapshot,'$.actualEnd') actualEnd,
    (SELECT coalesce(json_extract(first.snapshot,'$.captured'),first.stamp)
      FROM lab_execution first WHERE first.experiment=e.experiment
      AND first.task=e.task ORDER BY first.version LIMIT 1) recorded`:'';
  const rows=db.prepare(`SELECT e.task,e.status,e.deferred,e.flagged,e.version${extra} FROM lab_execution e
    WHERE experiment=? AND task<>'' AND version=(SELECT max(version) FROM lab_execution
      WHERE experiment=e.experiment AND task=e.task)`).all(id);
  return overlayShifts(db,id,new Map(rows.map(r=>[r.task,r])));
}

// Look back by occurrence, not save time. A later correction to round one
// must not override the roster of round two. Cache lookups for offline packs.
export function sampleRosters(db,id,draft){
  const cache=new Map();
  const get=db.prepare('SELECT status,snapshot FROM lab_execution WHERE experiment=? AND task=? ORDER BY version DESC LIMIT 1');
  return (node,before)=>{
    const field=node.recordFields?.find(f=>f.type==='samples');
    if(!field)return;
    for(let j=before-1;j>=0;j--){
      const key=JSON.stringify([draft.id,node.key,j]);
      if(!cache.has(key)){
        const record=get.get(id,key);
        const saved=record&&record.status!=='skip'?JSON.parse(record.snapshot):null;
        const rows=saved?.fields?.some(f=>f.type==='samples'&&f.id===field.id)&&Object.hasOwn(saved.values,field.id)?saved.values[field.id]:null;
        cache.set(key,rows?.map(({id,group,sample,repeat})=>({id,group,sample,repeat})))
      }
      if(cache.get(key)?.length)return cache.get(key)
    }
    return node.sampleRoster?.field===field.id?node.sampleRoster.rows:[]
  }
}
export const blankReadings=rows=>rows.map(row=>({...row,value:'',observed:''}));

function inputOK(f,v,complete){
  if(v===undefined)return !complete||!f.required;
  if(f.type==='samples'){
    const required=complete&&f.required;
    return Schedule.validSampleRows(v,true)&&(!required||v.length>0)&&v.every(r=>
      text(r.value,40)&&(!required||r.value!=='')&&LabData.valid(r.value,'number')&&
      (r.observed===''||Schedule.fixed(r.observed)))
  }
  if(v==='')return !['check','multi','table'].includes(f.type)&&(!complete||!f.required);
  if(v===false)return f.type==='check'&&(!complete||!f.required);
  if(Array.isArray(v)&&!v.length)return ['multi','table'].includes(f.type)&&(!complete||!f.required);
  switch(f.type){
    case 'text':return text(v,200)&&(!complete||!f.required||!!v.trim());
    case 'memo':return text(v,2000)&&(!complete||!f.required||!!v.trim());
    case 'check':return v===true;
    case 'choice':return f.options.includes(v);
    case 'multi':return Array.isArray(v)&&v.length<=f.options.length&&new Set(v).size===v.length&&v.every(x=>f.options.includes(x));
    case 'number':return text(v,40)&&/^-?\d+(\.\d+)?$/.test(v)&&(f.min===null||Number(v)>=f.min)&&
      (f.max===null||Number(v)<=f.max)&&(f.precision===null||(v.split('.')[1]?.length||0)<=f.precision);
    case 'time':return Schedule.fixed(v);
    case 'table':return Array.isArray(v)&&v.length<=50&&v.every(row=>Array.isArray(row)&&row.length===f.options.length&&
      row.every(c=>text(c,100))&&row.some(c=>c.trim()));
    default:return false;
  }
}

function append(db,e,actor,key,version,action,reason,title,status,deferred,snapshot){
  db.prepare(`INSERT INTO lab_execution(experiment,task,version,stamp,actor,action,reason,title,status,deferred,flagged,snapshot)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`).run(e.id,key,version,Date.now(),actor.username,action,reason,title,status,deferred,
    Number(snapshot.flagged||false),JSON.stringify(snapshot));
}
export function lifecycle(db,e,actor,action,reason){
  append(db,e,actor,'',e.version,action,reason,e.name,action,null,{});
}

// Called under BEGIN IMMEDIATE, after account, experiment and draft version checks.
export function record(db,e,actor,body,captured){
  const {key,action}=body;
  const draft=readDoc(db,'draft',e.id);
  const item=agenda(null,draft).find(i=>i.key===key);
  if(!item)return fail('步骤不存在或分支尚未生效。',409);
  const node=draft.nodes.find(n=>n.key===item.step);
  const prev=latest(db,e.id,key);
  const fields=node.recordFields||[];
  const old=prev?JSON.parse(prev.snapshot):{values:{},note:'',flagged:false,fields};
  // Corrections and restores keep the original measurement definition even
  // if the current workflow now labels this step differently.
  let prior=old,sourceTitle=prev?.title;
  let {values,note,flagged}=old;
  let status=prev?.status||(db.prepare('SELECT 1 FROM lab_task_marks WHERE experiment=? AND task=?').get(e.id,key)?'done':'open');
  const shifted=effectiveDelay(db,e.id,key,prev);
  if(shifted&&body.defer!==undefined&&(!Number.isSafeInteger(body.version)||body.version<shifted.version))
    return fail('本轮排期已变更，请刷新后再试。',409);
  let deferred=shifted?shifted.effective:prev?.deferred??null;
  let reason=body.reason??'';
  if(!text(reason,500))return fail('原因最多 500 字。');
  reason=reason.trim();
  const correcting=action==='record'&&body.correction!==undefined;
  const sameSchema=JSON.stringify(old.fields)===JSON.stringify(fields);
  const closed=status!=='open';
  if(action==='mark'){
    if(typeof body.done!=='boolean')return fail('请选择完成状态');
    if(!sameSchema||closed&&(body.done||!reason))return fail('请打开记录核对最新状态。',409);
    status=body.done?'done':'open';
  }else if(action==='restoreRecord'){
    if(!Number.isSafeInteger(body.target)||!prev||body.target>=prev.version||!reason)return fail('请选择旧版本并填写恢复原因。');
    const row=db.prepare('SELECT * FROM lab_execution WHERE experiment=? AND task=? AND version=?').get(e.id,key,body.target);
    if(!row)return fail('未找到版本。',404);
    const copy=JSON.parse(row.snapshot);
    if(JSON.stringify(copy.fields)!==JSON.stringify(fields))return fail('表单已变更，请先恢复相应的流程版本。',409);
    prior=copy;sourceTitle=row.title;
    ({values,note,flagged}=copy);
    ({status,deferred}=row);
    reason='恢复 v'+body.target+' · '+reason;
  }else if(correcting){
    // The client submits one cell, not a reconstructed round. Start with the
    // stored revision and run all normal validation and history checks below.
    const patch=body.correction;
    if(!patch||!text(patch.value,40)||!patch.value.trim()||!reason)
      return fail('请填写新读数和更正原因。');
    if(!sameSchema||status!=='done'||!prev||body.base!==prev.version)
      return fail('原记录或表单已更新，请重新核对。',409);
    const sample=typeof patch.rowId==='string'&&patch.rowId.length>0;
    if(sample===!!patch.fieldId)return fail('请选择一条读数。');
    const field=fields.find(f=>sample?f.type==='samples':f.type==='number'&&f.id===patch.fieldId);
    if(!field||field.unit!==patch.unit||!Object.hasOwn(values,field.id))
      return fail('读数或单位已变化，请重新核对。',409);
    const row=sample&&values[field.id].find(r=>r.id===patch.rowId);
    const previous=sample?row?.value:values[field.id];
    if(previous===undefined||previous!==patch.previous)return fail('找不到对应的原读数，请重新核对。',409);
    if(previous===patch.value)return fail('读数未更改。');
    if(sample)row.value=patch.value;
    else values[field.id]=patch.value;
  }else if(action==='record'){
    if(!['open','done','skip'].includes(body.status))return fail('操作无效。');
    if((closed||body.status==='skip')&&!reason)return fail('请说明更正或跳过的原因。');
    ({values,note,flagged,status}=body);
    if(body.defer!==undefined){
      if(status!=='open'||(body.defer!==null&&(!Schedule.fixed(body.defer)||Date.parse(body.defer+':00+08:00')<=item.start)))return fail('延期时间须晚于原计划。');
      const requested=body.defer===null?null:Date.parse(body.defer+':00+08:00');
      // A legacy inline edit has no dependency preview. Route any change in a
      // constrained workflow through the same checked batch as the calendar.
      if(requested!==deferred&&(node.mode==='fixed'||draft.nodes.some(n=>n.timing==='strict')))
        return fail('固定时刻或严格间隔受保护，请通过调整排期检查相关步骤。');
      deferred=requested;
    }
  }else return fail('操作无效。');
  if(!text(note,2000)||typeof flagged!=='boolean'||!values||typeof values!=='object'||Array.isArray(values)||
     Object.keys(values).some(k=>!fields.some(f=>f.id===k)))return fail('表单格式有误。');
  for(const f of fields){
    const value=Object.hasOwn(values,f.id)?values[f.id]:undefined;
    if(!inputOK(f,value,status==='done'))return fail('请检查「'+f.label+'」的必填项、范围或格式。');
  }
  let times;
  try{times=timeSnapshot(correcting?{action}:body,status,prior,item,deferred,prev?.status)}catch(err){return fail(err.message)}
  // Remember legacy completions before their first change. A previous mark
  // has no known editor or field values, so never attribute it to this user.
  let v=prev?.version||0;
  const mark=db.prepare('SELECT completed FROM lab_task_marks WHERE experiment=? AND task=?').get(e.id,key);
  if(!prev&&mark){
    db.prepare(`INSERT INTO lab_execution(experiment,task,version,stamp,actor,action,reason,title,status,flagged,snapshot)
      VALUES(?,?,1,?,'旧版','mark','',?,'done',0,?)`).run(e.id,key,mark.completed,item.title,
        JSON.stringify({fields:[],values:{},note:'',flagged:false}));
    v++;
  }
  const keepSource=correcting||action==='restoreRecord'||(closed&&status==='done'&&sameSchema);
  const source=keepSource&&sourceTitle?
    {stepName:prior.stepName,sourceTitle:prior.sourceTitle??sourceTitle,sourceDraft:prior.sourceDraft??prior.draftVersion}:
    {stepName:node.name,sourceTitle:item.title,sourceDraft:body.draftVersion};
  append(db,e,actor,key,v+1,action,reason,item.title,status,deferred,
    {fields,values,note,flagged,captured,...times,...source,draftVersion:body.draftVersion});
  // A correction creates a new revision, not a second completion.
  if(correcting&&mark)return null;
  if(status==='done')db.prepare('INSERT OR REPLACE INTO lab_task_marks VALUES(?,?,?)').run(e.id,key,Date.now());
  else db.prepare('DELETE FROM lab_task_marks WHERE experiment=? AND task=?').run(e.id,key);
  return null;
}

// Only the owning account may read snapshots, including retired steps.
export function records(db,actor,q){
  const e=db.prepare('SELECT * FROM lab_experiments WHERE id=? AND account=? AND deleted IS NULL').get(q.get('records'),actor.id);
  if(!e)return fail('找不到此实验',404);
  const key=q.get('task');
  const before=Number(q.get('before')||Number.MAX_SAFE_INTEGER);
  if(!Number.isSafeInteger(before))return fail('页码无效');
  const args=key===null?[e.id,before]:[e.id,before,key];
  const rows=db.prepare(`SELECT * FROM lab_execution WHERE experiment=? AND id<? ${key===null?'':'AND task=?'}
    ORDER BY id DESC LIMIT 11`).all(...args);
  const more=rows.length>10;
  const history=rows.slice(0,10).map(({snapshot,...r})=>({...r,...JSON.parse(snapshot)}));
  const response={version:e.version,history,more};
  if(key&&q.has('form')){
    const draft=readDoc(db,'draft',e.id);
    const i=agenda(null,draft).find(i=>i.key===key);
    if(!i)return fail('任务已变化，请刷新。',409);
    const n=draft.nodes.find(n=>n.key===i.step);
    if(!history.length&&n.recordFields?.some(f=>f.type==='samples')){
      response.roster=blankReadings(sampleRosters(db,e.id,draft)(n,JSON.parse(key)[2]))
    }
    Object.assign(response,{fields:n.recordFields||[],details:n.details,planned:i.start,
      draftVersion:db.prepare("SELECT max(version) v FROM lab_revisions WHERE owner=? AND kind='draft'").get(e.id).v});
  }
  return reply(response);
}
