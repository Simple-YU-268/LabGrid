import {timingSummary} from './timing.mjs';
import {shift,reversible} from './reschedule.mjs';
import {states,record,records,lifecycle,sampleRosters} from './execution.mjs';
import {Schedule} from './schedule.mjs';
import '../public/planner.js';
import {randomUUID, randomBytes, createHash} from 'node:crypto';
import {acceptsJson, reply, transaction} from './db.mjs';
import {readDoc, insertRevision, valid, maxBytes} from './workspace.mjs';
import {agenda} from './ical-feed.ts';
import {copyRunCharts} from './charts.mjs';

const fail=(error,status=400)=>reply({error},status);
const wall=()=>new Date(Date.now()+28800000).toISOString().slice(0,16);
const current=(db,id,key)=>db.prepare('SELECT coalesce(max(version),0) n FROM lab_revisions WHERE owner=? AND kind=?').get(id,key).n;
const clean=(value,n)=>typeof value==='string'&&value.trim().length<=n?value.trim():'';
export const findRun=(db,account,id)=>db.prepare('SELECT * FROM lab_experiments WHERE id=? AND account=?').get(id,account);
const writable=e=>e&&!e.deleted&&e.state==='active';

function workflowInfo(draft){
  const nodes=draft?.nodes||[];
  const appointments=nodes.filter(n=>n.mode==='fixed').map(({key,name,fixed})=>({key,name,fixed}));
  return {stepCount:nodes.length,fixedCount:appointments.length,...(appointments.length?{appointments}:{}),
    fieldCount:nodes.reduce((sum,n)=>sum+(n.recordFields?.length||0),0),t0:draft?.t0};
}

export function summary(db,e,calendarOnly=false){
  const {account,...row}=e;
  if(e.deleted)return row;
  const guide=readDoc(db,'guide',e.id);
  const draft=readDoc(db,'draft',e.id);
  const timers=calendarOnly?[]:db.prepare('SELECT id,label,started,duration,paused_total,paused FROM lab_timers WHERE owner=? AND ended IS NULL').all(e.id);
  const marks=new Map(db.prepare('SELECT task,completed FROM lab_task_marks WHERE experiment=?').all(e.id).map(x=>[x.task,x.completed]));
  const progress={seed:2,start:3,'round-24':4,'round-48':5,'round-72':6,'round-96':7,'round-120':8,end:9,booking:10};
  const entries=states(db,e.id,!calendarOnly), forms=new Map(draft?.nodes.map(n=>[n.key,n.recordFields?.length||0]));
  const resources=new Map(draft?.nodes.map(({key,presence,equipment,timing})=>[key,{presence,equipment,timing}]));
  const fixed=new Set(draft?.nodes.filter(n=>n.mode==='fixed').map(n=>n.key));
  const items=agenda(guide,draft,timers,entries).map(({key,title,start,end,group,lane,step,needsDecision})=>({
    key,title,start,end,group,lane,step,needsDecision,
    ...(step?{...resources.get(step),...(fixed.has(step)?{fixed:true}:{}),fieldCount:forms.get(step),status:entries.get(key)?.status||(marks.has(key)?'done':'open'),
      flagged:!!entries.get(key)?.flagged,deferred:!!entries.get(key)?.deferred,revision:entries.get(key)?.version||0}:{}),
    done:group==='步骤'?marks.has(key)||entries.get(key)?.status==='skip':group==='批次记录'&&guide.pos>=progress[key]
  })).sort((a,b)=>a.start-b.start);
  if(calendarOnly)return {items};
  const library=readDoc(db,'templates',e.id)||[];
  const last=guide?.log.at(-1);
  const draftVersion=current(db,e.id,'draft');
  const timing=timingSummary(draft,items,entries,marks);
  return {...row,items,timing,historyVersion:e.version,canUndoShift:writable(e)&&reversible(db,e.id,draftVersion,items).length>0,clockCount:timers.length,position:guide?.pos,guidePaused:!!guide?.paused,record:guide?.id,
    customOnly:guide?.customOnly===true,plan:guide?.plan,...workflowInfo(draft),libraryInfo:library.map(workflowInfo),
    hasSamples:!!draft?.nodes.some(n=>n.recordFields?.some(f=>f.type==='samples')),
    notes:guide?.log.length||0,samples:Object.keys(guide?.samples||{}).length,
    last:last?{text:last.text.slice(0,120),at:last.recorded}:null,
    pending:items.filter(i=>i.needsDecision).length,draft:draft?.title,library:library.map(x=>x.title),
    docsVersion:current(db,e.id,'guide'),draftVersion,libraryVersion:current(db,e.id,'templates')};
}

function overview(db,account,req){
  // Poll lightweight version numbers before decoding large multipart documents.
  const rows=db.prepare(`SELECT e.*,
    (SELECT max(updated) FROM lab_revisions WHERE owner=e.id) modified,
    (SELECT sum(version) FROM lab_revisions WHERE owner=e.id) revisions,
    (SELECT sum(version) FROM lab_timers WHERE owner=e.id) clocks,
    (SELECT count(*) FROM lab_timers WHERE owner=e.id) total
    FROM lab_experiments e WHERE e.account=? ORDER BY max(e.updated,coalesce(modified,0)) DESC,e.id`).all(account);
  const tag='"'+createHash('sha256').update(JSON.stringify(rows)).digest('hex')+'"';
  if(req.headers.get('if-none-match')===tag)return new Response(null,{status:304,headers:{'Cache-Control':'private, no-store',ETag:tag}});
  const r=reply({runs:rows.map(e=>summary(db,e)),now:Date.now()});
  r.headers.set('ETag',tag);
  return r;
}

function details(body){
  const name=clean(body.name,60),project=clean(body.project??'默认项目',40);
  const color=body.color??'#097563',tag=clean(body.tag,32),assignee=clean(body.assignee,32);
  if(!name||!project||typeof color!=='string'||!/^#[\da-f]{6}$/i.test(color))return null;
  return {name,project,color,tag,assignee};
}
function write(db,id,key,value,version=0){
  const json=JSON.stringify(value);
  return valid(key,value)&&Buffer.byteLength(json)<=maxBytes&&
    insertRevision(db,{key,version,mutation:randomUUID()},json,id);
}

// Quick creation takes definitions only. The server owns the identity, title,
// revision and start time. The shared scheduler validates fields and dependencies.
const only=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>keys.includes(k));
const createKeys=['action','name','project','tag','assignee','color','plan','customOnly','deadline'];
const nodeKeys=['key','kind','name','details','mode','base','offset','fixed','len','count','gap','alerts','alertOverride','recordFields','flow','presence','timing','equipment'];
function quickDraft(workflow,title){
  if(!only(workflow,['nodes','defaultAlerts'])||!Array.isArray(workflow.nodes)||workflow.nodes.length>80)return null;
  const {nodes,defaultAlerts=[15]}=workflow;
  for(const n of nodes){
    if(!only(n,nodeKeys))return null;
    const c=n.flow?.condition;
    if(c!==undefined&&(!only(c,['label','op','threshold','value'])||c.op==='manual'&&c.threshold!=null))return null;
    if(n.alerts===undefined)n.alerts=defaultAlerts;
  }
  return {title,nodes,defaultAlerts};
}

// Keep all source resolution and validation identical for preview and commit.
// A preview never allocates workspace rows, copies charts or persists rosters.
function prepareRun(db,actor,body){
  const meta=details(body);
  if(!meta)return fail('请核对实验名、项目名和颜色。');
  const id=randomUUID(),plan=body.plan??wall();
  if(!Schedule.fixed(plan))return fail('请核对计划时间');
  for(const flag of ['customOnly','again','shiftFixed','useActual']){
    if(body[flag]!==undefined&&typeof body[flag]!=='boolean')return fail('请核对实验创建选项。');
  }
  if(body.shiftKeys!==undefined&&(!body.source||body.shiftFixed||!Number.isSafeInteger(body.sourceVersion)||
      !Array.isArray(body.shiftKeys)||body.shiftKeys.length>80||new Set(body.shiftKeys).size!==body.shiftKeys.length))
    return fail('请重新选择需要平移的预约。');
  if((body.useActual!==undefined||body.historyVersion!==undefined)&&!body.again)return fail('仅「再做一次」可参考原实验的实际耗时。');
  if(body.again&&(!only(body,[...createKeys,'again','source','sourceVersion','sourceGuideVersion','shiftFixed','shiftKeys','useActual','historyVersion'])||
      !body.source||!Number.isSafeInteger(body.sourceVersion)||body.sourceVersion<0))
    return fail('请选择要再做一次的实验，并提供来源版本。');
  const title=meta.name.slice(0,50).replace(/[\uD800-\uDBFF]$/,'').trim();
  let original,draft;
  if(body.workflow!==undefined){
    if(!only(body,[...createKeys,'workflow']))return fail('快速创建只能提交新的流程定义。');
    draft=quickDraft(body.workflow,title);
    if(!draft)return fail('请提供有效的步骤清单，最多 80 步。');
  }else if(body.blankDraft===true){
    if(body.source!==undefined||body.template!==undefined)return fail('请选择一种创建方式');
    draft={title,nodes:[]};
  }
  if(body.source!==undefined){
    const src=typeof body.source==='string'&&findRun(db,actor.id,body.source);
    if(!src||src.deleted)return fail('来源实验不可用',404);
    const template=body.template!==undefined;
    const key=template?'templates':'draft';
    if(body.sourceVersion!==undefined&&body.sourceVersion!==current(db,src.id,key))return fail('来源已更新，请刷新后重试',409);
    if(template){
      const index=body.template;
      draft=Number.isSafeInteger(index)&&readDoc(db,'templates',src.id)?.[index];
      if(!draft)return fail('模板不可用');
    }else{
      if(body.sourceGuideVersion!==undefined&&body.sourceGuideVersion!==current(db,src.id,'guide'))
        return fail('来源批次已更新，请刷新后重试',409);
      original=readDoc(db,'guide',src.id);
      draft=readDoc(db,'draft',src.id);
    }
    if(body.useActual){
      if(body.historyVersion!==src.version)return fail('来源记录已更新，请刷新后重新预览。',409);
      const timing=summary(db,src).timing;
      if(!draft||!timing.reusable)return fail('没有可用于调整时长的完成记录。');
      for(const s of timing.steps){
        if(s.reusable)draft.nodes.find(n=>n.key===s.key).len=s.median
      }
    }
    if(body.shiftKeys?.some(key=>!draft?.nodes.some(n=>n.mode==='fixed'&&n.key===key)))
      return fail('所选固定预约已变化，请重新选择。',409);
    if(draft&&(body.shiftFixed||body.shiftKeys)){
      const delta=Schedule.minute(plan)-Schedule.minute(draft.t0);
      for(const n of draft.nodes)if(n.mode==='fixed'&&(body.shiftFixed||body.shiftKeys.includes(n.key)))n.fixed=Schedule.time(Schedule.minute(n.fixed)+delta);
    }
  }
  // Copy layouts and blank sample rosters. Logs, readings, timers and
  // completion state belong exclusively to the source experiment.
  const guide={ver:1,id:'EXP-'+id.slice(0,8).toUpperCase(),owner:meta.assignee||actor.username,
    plan,groups:original?.groups||['分组 A','分组 B','分组 C','分组 D'],n:original?.n||2,rep:original?.rep||2,
    pos:0,samples:{},checks:{},log:[],notes:'',order:'',paused:false,dates:{},
    seed:'',zero:'',end:'',hplc:'',place:'',mat:'',memo:'',file:''};
  if(body.again?original?.customOnly:body.customOnly)guide.customOnly=true;
  if(!valid('guide',guide))return fail('请核对计划时间');
  if(draft){
    if(body.again){
      const roster=sampleRosters(db,body.source,draft);
      for(const node of draft.nodes){
        const rows=roster(node,node.count);
        if(rows?.length)node.sampleRoster={field:node.recordFields.find(f=>f.type==='samples').id,rows};
        else delete node.sampleRoster
      }
    }
    draft={...draft,id:randomUUID(),revision:1,t0:plan};
    try{Schedule.calc(draft,{conflicts:false})}catch(e){return fail(e.message)}
    Schedule.resetDecisions(draft,body.again);
  }
  return {id,meta,guide,draft}
}

function activeAgenda(db,actor,exclude){
  const items=[];
  // Include every active project for the current account, regardless of the
  // current calendar filter. Pass no notes, forms, readings or credentials.
  const active=db.prepare(`SELECT * FROM lab_experiments WHERE account=?
    AND state='active' AND deleted IS NULL ORDER BY id`).all(actor.id);
  for(const row of active){
    if(row.id===exclude)continue;
    for(const item of summary(db,row,true).items)items.push({...item,runId:row.id,runName:row.name})
  }
  return items
}

// The caller already holds BEGIN IMMEDIATE. Inspect the resulting effective
// agenda including decisions, legacy completions and shift overlays. A failed
// check must also undo revision pruning, timer changes and calendar triggers.
export function withReservations(db,id,apply,status=409){
  const query=db.prepare('SELECT * FROM lab_experiments WHERE id=?');
  const current=query.get(id);
  const before=writable(current)?summary(db,current,true).items:[];
  db.exec('SAVEPOINT reservations');
  let response=apply();
  if(response.ok){
    const next=query.get(id);
    if(writable(next)){
      const conflict=Schedule.equipmentConflict(before,summary(db,next,true).items,
        ()=>activeAgenda(db,{id:next.account},id));
      if(conflict){
        db.exec('ROLLBACK TO reservations');
        response=reply({field:'equipment',...conflict},status)
      }
    }
  }
  db.exec('RELEASE reservations');
  return response
}

function planRun(db,actor,{preferences={from:'08:00',to:'18:00'},...body}){
  if(!only(preferences,['from','to','deadline']))return fail('请检查工作时段和截止时间。');
  if(body.name===undefined||typeof body.name==='string'&&!body.name.trim())body.name='排期预览';
  const prepared=prepareRun(db,actor,body);
  if(prepared instanceof Response)return prepared;
  const {draft,guide}=prepared;
  const items=activeAgenda(db,actor);
  try{
    return reply(globalThis.LabPlanner.suggest({draft,guide,shiftFixed:body.shiftKeys??!!body.shiftFixed,items,preferences,now:Date.now()}))
  }catch(err){return fail(err.message)}
}

function create(db,actor,{checkConflicts=false,confirmConflicts,...body}){
  if(typeof checkConflicts!=='boolean'||confirmConflicts!==undefined&&(!checkConflicts||typeof confirmConflicts!=='string'))
    return fail('请重新核对排期。');
  const prepared=prepareRun(db,actor,body);
  if(prepared instanceof Response)return prepared;
  const {id,meta,guide,draft}=prepared;
  let notice;
  // A suggestion is not proof that the final form still fits its deadline.
  // Recalculate all enabled occurrences and guide milestones before writing.
  if(body.deadline!==undefined){
    if(!Schedule.fixed(body.deadline))return reply({field:'deadline',error:'请核对最晚完成时间。'},400);
    const deadline=Date.parse(body.deadline+':00+08:00');
    const items=agenda(guide,draft);
    const end=items.length?Math.max(...items.map(i=>i.end)):Date.parse(guide.plan+':00+08:00');
    if(end>deadline)return reply({field:'deadline',error:'当前排期超过最晚完成时间，请调整起点或截止时间。'},400);
    if(items.some(i=>i.needsDecision))notice='仅核对已生效的步骤，分支判定后请重新核对截止时间。'
  }
  // Re-read under the creation write lock. An explicit acknowledgement is
  // valid only for this request and these exact overlapping reservations.
  // Older clients cannot present an attendance confirmation. They must still
  // respect exclusive equipment, even if a stale tab omits the UI flag.
  if(draft?.nodes.some(n=>n.equipment)||(checkConflicts&&(!guide.customOnly||draft?.nodes.length))){
    const {affected,proposed,...review}=globalThis.LabPlanner.review({draft,guide,items:activeAgenda(db,actor)});
    if(review.blocked||checkConflicts&&review.conflictCount){
      const confirmToken=review.blocked?undefined:createHash('sha256')
        .update(JSON.stringify([actor.id,meta,body.source,body.template,guide.plan,body.deadline,proposed,affected])).digest('hex');
      if(review.blocked||confirmConflicts!==confirmToken)
        return reply({field:'conflicts',error:review.blocked?'独占设备已被占用，请调整时间。':'到场时间重叠，请核对安排。',
          ...review,confirmToken},409)
    }
  }
  db.prepare('INSERT INTO lab_workspace_meta(owner,scope) VALUES(?,?)').run(id,randomBytes(32).toString('hex'));
  db.prepare('INSERT INTO lab_experiments(id,account,name,project,color,tag,assignee) VALUES(?,?,?,?,?,?,?)')
    .run(id,actor.id,meta.name,meta.project,meta.color,meta.tag,meta.assignee);
  if(!write(db,id,'guide',guide)||draft&&!write(db,id,'draft',draft))throw Error('creation failed');
  if(body.again)copyRunCharts(db,actor.id,body.source,id);
  return reply({ok:true,id,notice});
}

export function change(db,actor,body,captured){
  if(body?.action==='create')return create(db,actor,body);
  const e=typeof body?.id==='string'&&findRun(db,actor.id,body.id);
  if(!e)return fail('找不到此实验',404);
  if(body.action==='record'&&body.base!==undefined){
    if(typeof body.key!=='string')return fail('任务无效');
    const version=db.prepare('SELECT max(version) n FROM lab_execution WHERE experiment=? AND task=?').get(e.id,body.key).n||0;
    if(body.base!==version)return fail('其他设备已更改本轮记录，请核对两个版本。',409);
  }else if(e.version!==body.version)return fail('其他设备已更新实验，请刷新后再试',409);
  const {action}=body;
  if(!!e.deleted!==(action==='restore'))return fail('实验状态已变更',409);
  // Creating and applying a shift have dedicated checked previews. Closing
  // an occurrence can only release a slot. Reopening it can acquire one.
  const check=['undoShift','restoreRecord','active','restore'].includes(action)||
    action==='mark'&&body.done===false||action==='record'&&body.status==='open';
  const apply=()=>update(db,actor,body,captured,e);
  return check?withReservations(db,e.id,apply):apply()
}

function update(db,actor,body,captured,e){
  const {action}=body;
  const now=Date.now();
  if(action==='edit'){
    const v=details(body);
    if(!v)return fail('请核对实验名、项目名和颜色');
    db.prepare('UPDATE lab_experiments SET name=?,project=?,color=?,tag=?,assignee=? WHERE id=?')
      .run(v.name,v.project,v.color,v.tag,v.assignee,e.id);
  }else if(action==='note'){
    const text=clean(body.text,2000),guide=readDoc(db,'guide',e.id);
    if(!writable(e)||!text||!guide||guide.pos===11||guide.paused)return fail('请先打开可编辑的批次并填写记录');
    if(body.docsVersion!==current(db,e.id,'guide'))return fail('实验记录已更新，请刷新后再试',409);
    guide.log.push({eventId:randomUUID(),recorded:wall(),who:actor.username,text,when:captured?new Date(captured+28800000).toISOString().slice(0,16):''});
    if(!write(db,e.id,'guide',guide,body.docsVersion))return fail('记录超出容量或已变更',409);
  }else if(['previewShift','applyShift','undoShift'].includes(action)){
    if(!writable(e)||body.draftVersion!==current(db,e.id,'draft'))return fail('流程已变更，请刷新',409);
    const response=shift(db,e,actor,body,summary);
    if(response)return response;
  }else if(['mark','record','restoreRecord'].includes(action)){
    if(!writable(e)||body.draftVersion!==current(db,e.id,'draft'))return fail('流程已变更，请刷新',409);
    const error=record(db,e,actor,body,captured);
    if(error)return error;
  }else if(action==='trash'||action==='restore'){
    if(action==='trash'&&hasTimers(db,e.id))return fail('请先结束该实验的计时器',409);
    db.prepare('UPDATE lab_experiments SET deleted=? WHERE id=?').run(action==='trash'?now:null,e.id);
  }else{
    const options={active:['paused','finished','archived'],paused:['active','finished','archived'],finished:['active','archived'],archived:['active']};
    if(!options[e.state].includes(action))return fail('不支持该状态变更');
    if(['finished','archived'].includes(action)&&hasTimers(db,e.id))return fail('请先结束该实验的计时器',409);
    if(action==='active'&&['finished','archived'].includes(e.state)&&!clean(body.reason,500))return fail('请填写恢复实验的原因。');
    if(action==='paused'){
      db.prepare('INSERT INTO lab_held_timers SELECT id FROM lab_timers WHERE owner=? AND paused IS NULL AND ended IS NULL').run(e.id);
      db.prepare('UPDATE lab_timers SET paused=max(?,started+paused_total),version=version+1 WHERE owner=? AND paused IS NULL AND ended IS NULL').run(now,e.id);
    }else if(e.state==='paused'&&action==='active'){
      db.prepare(`UPDATE lab_timers SET paused_total=paused_total+max(0,?-paused),paused=NULL,version=version+1
        WHERE owner=? AND ended IS NULL AND paused IS NOT NULL AND id IN (SELECT timer FROM lab_held_timers)`).run(now,e.id);
      db.prepare('DELETE FROM lab_held_timers WHERE timer IN (SELECT id FROM lab_timers WHERE owner=?)').run(e.id);
    }
    lifecycle(db,e,actor,action,clean(body.reason,500));
    db.prepare('UPDATE lab_experiments SET state=? WHERE id=?').run(action,e.id);
  }
  db.prepare('UPDATE lab_experiments SET version=version+1,updated=? WHERE id=?').run(now,e.id);
  if(action!=='note')db.prepare('UPDATE lab_calendar SET revision=revision+1,updated=? WHERE owner=? AND token IS NOT NULL').run(now,actor.id);
  return reply({ok:true,id:e.id});
}

function hasTimers(db,id){
  return db.prepare('SELECT 1 FROM lab_timers WHERE owner=? AND ended IS NULL').get(id);
}
export async function experiments(req,db,actor){
  const q=new URL(req.url).searchParams;
  if(req.method==='GET')return transaction(db,false,()=>q.has('records')?records(db,actor,q):overview(db,actor.id,req));
  if(!acceptsJson(req,'experiments'))return fail('无效的实验管理请求',403);
  const body=await req.json().catch(()=>null);
  if(body?.action==='plan')return transaction(db,false,()=>planRun(db,actor,body));
  return transaction(db,true,()=>change(db,actor,body));
}
