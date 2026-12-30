import {Schedule} from './schedule.mjs';

const minute=60000;
const epoch=value=>Date.parse(value+':00+08:00');

// Keep execution, scheduling and data-entry times distinct. The original plan
// stays attached to the record even if the workflow is edited before a correction.
export function timeSnapshot(body,status,prior,item,deferred,previousStatus){
  const restoring=body.action==='restoreRecord';
  const planned=prior.planned??item.start;
  const preserve=restoring||status==='done'&&previousStatus==='done';
  const effective=preserve?prior.effective??deferred??planned:deferred??item.start;
  const result={planned,effective,plannedMinutes:prior.plannedMinutes??(item.end-item.start)/minute};
  let {actualStart,actualEnd}=body;
  if(actualStart===undefined&&actualEnd===undefined){
    if(status!=='done'||!prior.actualStart)return result;
    ({actualStart,actualEnd}=prior)
  }else if(restoring)throw Error('恢复记录时不能同时修改实际时间。');
  if(actualStart===''&&actualEnd==='')return result;
  if(status!=='done')throw Error('实际起止时间只能随完成记录保存。');
  if(!Schedule.fixed(actualStart)||!Schedule.fixed(actualEnd))throw Error('请同时填写有效的实际起止时间，或同时留空。');
  const elapsed=(epoch(actualEnd)-epoch(actualStart))/minute;
  if(elapsed<=0||elapsed>525600)throw Error('实际结束须晚于开始，单次时长不能超过 365 天。');
  return {...result,actualStart,actualEnd}
}

// Scope aggregates to latest completions matching this experiment and current
// workflow occurrences. Skip old record versions and retired or untimed steps.
export function timingSummary(draft,items,entries,marks){
  const result={completed:0,timed:0,delayed:0,adjusted:0,plannedMinutes:0,actualMinutes:0,delayMinutes:0,reusable:0,steps:[]};
  const samples=new Map();
  const plan=new Map();
  if(draft&&items.some(i=>i.step&&i.deferred)){
    for(const r of Schedule.calc(draft,{calendar:true,conflicts:false}).list)
      plan.set(JSON.stringify([draft.id,r.key,r.j]),epoch(r.start))
  }
  for(const i of items){
    if(!i.step)continue;
    const row=entries.get(i.key);
    const completed=i.status==='done';
    i.planned=row?.planned??plan.get(i.key)??i.start;
    i.effective=completed&&row?.effective!=null?row.effective:i.start;
    i.recorded=row?.recorded??marks.get(i.key)??null;
    i.actualStart=i.actualEnd=i.actualMinutes=i.delayMinutes=null;
    if(i.effective!==i.planned)result.adjusted++;
    if(!completed)continue;
    result.completed++;
    if(!row?.actualStart||!row.actualEnd)continue;
    i.actualStart=epoch(row.actualStart);
    i.actualEnd=epoch(row.actualEnd);
    i.actualMinutes=(i.actualEnd-i.actualStart)/minute;
    i.delayMinutes=(i.actualStart-i.planned)/minute;
    result.timed++;
    if(i.delayMinutes>0)result.delayed++;
    result.delayMinutes+=i.delayMinutes;
    result.actualMinutes+=i.actualMinutes;
    result.plannedMinutes+=row.plannedMinutes??(i.end-i.start)/minute;
    if(!samples.has(i.step))samples.set(i.step,[]);
    samples.get(i.step).push(i.actualMinutes)
  }
  for(const n of draft?.nodes||[]){
    const values=samples.get(n.key);
    if(!values)continue;
    values.sort((a,b)=>a-b);
    const count=values.length,mid=Math.floor(count/2);
    const median=count%2?values[mid]:Math.round((values[mid-1]+values[mid])/2);
    // Never lengthen a repetition past its start-to-start gap, turn a
    // milestone into a task, or reinterpret locked or strict timing rules.
    const reusable=median!==n.len&&n.len>0&&n.mode!=='fixed'&&(!n.timing||n.timing==='flexible')&&
      (n.count===1||median<=n.gap);
    if(reusable)result.reusable++;
    result.steps.push({key:n.key,title:n.name,count,median,planned:n.len,reusable})
  }
  return result
}
