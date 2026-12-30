import {reply} from './db.mjs';
import {findRun,summary} from './experiments.mjs';
import {readDoc} from './workspace.mjs';
import {reportVersion} from './report-version.mjs';
import {reviewMetrics} from './review-metrics.mjs';

// The report handler opens one read transaction for the entire selection.
// Resolve every ID against the same account before looking at any records.
export function review(db,base,q){
  const ids=[base.id,...q.getAll('compare')];
  if(q.getAll('review').length!==1||q.get('review')!=='1'||ids.length>4||
     ids.some(id=>!id.trim())||new Set(ids).size!==ids.length)
    return reply({error:'请选择一至四个不同的实验。'},400);
  const selected=ids.map(id=>id===base.id?base:findRun(db,base.account,id));
  if(selected.some(e=>!e||e.deleted))
    return reply({error:'所选实验已移除或无法访问，请重新选择。'},404);

  // Use the same active occurrences and latest revisions as timingSummary.
  // Avoid fetching attachments, frozen results and retired workflow branches.
  const read=db.prepare(`SELECT task,version,stamp,reason,status,title,snapshot
    FROM lab_execution WHERE experiment=? AND task=? AND version=?`);
  let remaining=32*1024*1024;
  const batches=[];
  for(const e of selected){
    const run=summary(db,e);
    const items=run.items.filter(i=>i.step);
    const records=[],anomalies=[];
    for(const {key,title,status,revision,flagged} of items){
      if(!revision)continue;
      const {snapshot,...row}=read.get(e.id,key,revision);
      remaining-=Buffer.byteLength(snapshot);
      if(remaining<0)return reply({error:'复盘记录过大，请减少批次或分开查看。'},413);
      const record={...row,...JSON.parse(snapshot)};
      records.push(record);
      if(flagged||status==='skip'){
        anomalies.push({key,title,status,flagged,note:record.note||'',reason:row.reason,
          version:revision,stamp:row.stamp})
      }
    }
    const {id,name,project,state,version,timing}=run;
    const {completed,timed,plannedMinutes,actualMinutes,delayed,steps}=timing;
    batches.push({
      id,name,project,state,version,total:items.length,completed,
      skipped:items.filter(i=>i.status==='skip').length,timed,plannedMinutes,actualMinutes,delayed,
      steps:steps.map(({key,title,count,median,planned})=>({key,title,count,median,planned})),
      anomalies,...reviewMetrics(run,readDoc(db,'draft',id),records)
    })
  }
  return reply({generated:Date.now(),revision:reportVersion(db,base),batches})
}
