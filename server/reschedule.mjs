import {createHash} from 'node:crypto';
import {reply} from './db.mjs';
import {Schedule} from './schedule.mjs';
import {readDoc} from './workspace.mjs';

const fail=(error,status=400)=>reply({error},status);

// Scheduling a task must not look like collecting a measurement. Overlay the
// adjustment on the exact execution version that existed at confirmation.
// Saving a newer record adopts the effective time (or its explicit replacement).
export function overlayShifts(db,id,entries){
  const latest=db.prepare(`SELECT task,execution_version,effective FROM lab_schedule_changes c
    WHERE experiment=? AND version=(SELECT max(version) FROM lab_schedule_changes
      WHERE experiment=c.experiment AND task=c.task)`).all(id);
  for(const row of latest){
    const entry=entries.get(row.task);
    if((entry?.version||0)!==row.execution_version)continue;
    if(entry)entry.deferred=row.effective;
    else if(row.effective!=null)entries.set(row.task,{task:row.task,status:'open',version:0,deferred:row.effective})
  }
  return entries
}

export function effectiveDelay(db,id,key,prev){
  const last=db.prepare(`SELECT execution_version,effective,version FROM lab_schedule_changes
    WHERE experiment=? AND task=? ORDER BY version DESC LIMIT 1`).get(id,key);
  return last&&last.execution_version===(prev?.version||0)?last:null
}

// Undo is a compensating batch. Never roll back an intervening record or
// restore a previous template's dates into a newer draft.
export function reversible(db,id,draftVersion,items){
  const rows=db.prepare(`SELECT task,previous,effective,execution_version FROM lab_schedule_changes
    WHERE experiment=? AND draft_version=? AND action='applyShift' AND version=(
      SELECT max(version) FROM lab_schedule_changes WHERE experiment=?)`).all(id,draftVersion,id);
  if(!rows.length)return [];
  const open=new Map(items.filter(i=>i.step&&!i.done).map(i=>[i.key,i]));
  const eligible=rows.filter(r=>{
    const i=open.get(r.task);
    return i&&i.revision===r.execution_version&&i.start===r.effective
  });
  // A partial inverse could move a parent away from a strict successor.
  // Keep the whole batch if either side has since been recorded or changed.
  if(eligible.length!==rows.length&&items.some(i=>i.timing==='strict'))return [];
  return eligible
}

function store(db,e,actor,body,rows){
  const insert=db.prepare(`INSERT INTO lab_schedule_changes
    (experiment,version,task,draft_version,execution_version,previous,effective,stamp,actor,action)
    VALUES(?,?,?,?,?,?,?,?,?,?)`);
  const stamp=Date.now();
  for(const r of rows)insert.run(e.id,e.version+1,r.task,body.draftVersion,r.execution_version,
    r.previous,r.effective,stamp,actor.username,body.action)
}

// Called inside the experiment transaction, with ownership, activation,
// experiment version and draft version already verified by change().
export function shift(db,e,actor,body,summary){
  const current=summary(db,e);
  if(body.action==='undoShift'){
    const rows=reversible(db,e.id,body.draftVersion,current.items);
    if(!rows.length)return fail('没有可撤销的排期，流程或记录可能已更新。',409);
    store(db,e,actor,body,rows.map(r=>({...r,previous:r.effective,effective:r.previous})));
    return null
  }
  const {key,start,mode}=body;
  const items=new Map(current.items.filter(i=>i.step).map(i=>[i.key,i]));
  const target=items.get(key);
  if(!target||target.done)return fail('步骤已更改或处理，请刷新。',409);
  if(!Number.isSafeInteger(start)||start%60000||start<=target.start||start>=Date.parse('2101-01-01T00:00:00+08:00')||
    !['single','follow','avoid'].includes(mode))return fail('请选择晚于当前安排的时间和有效的调整方式。');
  const draft=readDoc(db,'draft',e.id);
  const all=current.items.slice();
  const other=db.prepare(`SELECT * FROM lab_experiments
    WHERE account=? AND state='active' AND deleted IS NULL AND id<>? ORDER BY id`).all(actor.id,e.id);
  for(const row of other){
    for(const i of summary(db,row).items)all.push({...i,runId:row.id,runName:row.name})
  }
  let result;
  try{result=Schedule.reschedule(draft,all,{key,start,mode})}catch(err){return fail(err.message)}
  const alerts=new Map(draft.nodes.map(n=>[n.key,n.alerts]));
  let alertCount=0;
  for(const c of result.changes){
    const i=items.get(c.key);
    if(!i||i.done||i.start!==c.from||c.to<=i.start)return fail('步骤已更改，请重新预览。',409);
    c.alarms=alerts.get(i.step)||[];
    alertCount+=c.alarms.length
  }
  // Recompute the plan under the write lock. Never accept client-supplied
  // changes, and reject even a new cross-experiment conflict after preview.
  const token=createHash('sha256').update(JSON.stringify([e.id,e.version,body.draftVersion,key,start,mode,
    all.map(i=>[i.runId,i.key,i.start,i.end,i.done]),result])).digest('hex');
  if(body.action==='previewShift')return reply({...result,token,alertCount});
  if(result.conflict)return reply({field:'equipment',...result.conflict},409);
  if(body.token!==token)return fail('日程已变化，请重新预览。',409);
  if(result.blocked||!result.changes.length)return fail('请先解决排期冲突。');
  const rows=result.changes.map(c=>{
    const i=items.get(c.key);
    return {task:c.key,execution_version:i.revision,previous:i.deferred?i.start:null,effective:c.to}
  });
  store(db,e,actor,body,rows);
  return null
}
