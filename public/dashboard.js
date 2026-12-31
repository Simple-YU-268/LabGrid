(()=>{
'use strict';
const $=id=>document.getElementById(id), board=$('board'), dialog=$('run-form');
const states={active:'进行中',paused:'已暂停',finished:'已结束',archived:'已归档',trash:'回收站'};
const colors=['#096ad8','#824bc9','#b2540b','#bd3c75','#087d93','#097563'];
const C=LabCalendar;
const day=86400000, bj=28800000;
const date=t=>new Date(t+bj).toISOString().slice(0,10);
const time=t=>new Date(t+bj).toISOString().slice(11,16);
const midnight=t=>Date.parse(date(t)+'T00:00:00+08:00');
const weekdays='日一二三四五六';
const week=t=>new Date(t+bj).getUTCDay();
const label=t=>date(t).slice(5).replace('-','/')+' 周'+weekdays[week(t)];
const context=projectContext(labAccount.scope),{state,persist}=context;
let runs=[],cursor=midnight(Date.now()),mode='timeline',calendarRun='',show='todo';
let project=typeof state.project==='string'?state.project:'';
let filter=Object.hasOwn(states,state.filter)?state.filter:'all';
let query=typeof state.query==='string'?state.query:'';
let executionTarget,rendered,displayName=experimentNames([]);
const nameOf=x=>displayName(x);
const taskName=x=>nameOf(x)===x.name?x.name:x.project+' / '+nameOf(x);
function remember(){
  Object.assign(state,{project,query,filter});
  persist()
}
let etag='',syncing=false,busy=false,loaded=false,offset=0,expanded=false,noticeTimer;
const now=()=>Date.now()+offset;
const page=()=>['calendar','runs','execute','data'].includes(location.hash.slice(1))?location.hash.slice(1):'today';
const run=id=>runs.find(x=>x.id===id);
const live=()=>runs.filter(x=>!x.deleted&&x.state==='active');
const active=()=>live().filter(x=>(!project||x.project===project));
const projects=(list=runs.filter(x=>!x.deleted))=>Array.from(new Set(list.map(x=>x.project)));
const btn=(a,t,i='',cls='btn',attrs='')=>`<button type="button" class="${cls}" data-do="${a}" ${attrs}>${icon(i)}${t}</button>`;
const link=(x,target='guide')=>`/${target==='studio'?'editor':'index'}.html?experiment=${x.id}#${target==='studio'?'schedule':target}`;
const options=(items,selected)=>items.map(([v,t])=>`<option value="${safe(v)}" ${v===selected?'selected':''}>${safe(t)}</option>`).join('');
function projectPicker(){
  const names=projects();
  const missing=project&&!names.includes(project);
  const items=[['','全部项目'],...names.map(x=>[x,x])];
  // Losing the final member (including a remote move) must not expose another
  // project's tasks. Keep the empty selection until the user explicitly exits.
  if(missing)items.push([project,project+' · 暂无实验']);
  return `<div class="project-chooser"><select aria-label="项目筛选" id="project" title="${safe(project||'全部项目')}">${options(items,project)}</select>
    ${project?btn('allProjects','','x','action project-clear','aria-label="查看全部项目" title="查看全部项目"'):''}</div>`
}
function switchProject(value){
  if(page()==='data'&&!dataCenter.canLeave()){
    if($('project'))$('project').value=project;
    return
  }
  project=value;calendarRun='';executionTarget='';
  delete state.position;delete state.data;
  if(page()==='execute')setRunLink('');
  remember();render();$('project')?.focus({preventScroll:true})
}
// A same-document link between a run's table and its execution view can
// change only the hash. Resolve its target exactly as on a fresh page load.
function setRunLink(id){
  const url=new URL(location.href);
  if(id)url.searchParams.set('run',id);
  else url.searchParams.delete('run');
  if(url.href!==location.href)history.replaceState(history.state,'',url)
}
function selectRoute(){
  const target=new URLSearchParams(location.search).get('run');
  if(!['execute','data'].includes(page())){
    if(target)setRunLink('');
    return
  }
  const x=target&&run(target);
  if(x&&!x.deleted&&project&&x.project!==project){
    project=x.project;calendarRun='';remember()
  }
  if(page()==='execute')executionTarget=target||''
}
const empty=t=>`<div class="dash-empty">${t}</div>`;
const head=(title,extra='',symbol='')=>`<div class="between dash-head"><h2>${symbol?`<i class="section-${symbol}">${icon(symbol)}</i>`:''}${title}</h2>${extra}</div>`;
const dot=x=>`<i class="color-dot" style="--run:${x.color}"></i>`;
function toast(message,results){
  const toast=$('toast');
  toast.textContent=message;
  if(results){
    const a=document.createElement('a');
    a.href='/?run='+encodeURIComponent(results)+'#data';
    a.textContent='查看数据';
    toast.append(a)
  }
  clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>toast.textContent='',results?6500:3500);
}
function navigation(){
  const tabs=[['today','今日','today'],['calendar','日历','cal'],['execute','执行','play'],['data','数据','chart'],['runs','实验','flask']];
  $('head').innerHTML=`<div class="wrap"><a class="brand" href="/#today" aria-label="知格 · 今日工作台"><img width="34" height="34" src="/apple-touch-icon.png" alt="">知格</a>
    <nav class="nav dash-nav" aria-label="工作台">${tabs.map(([k,t,i])=>
      `<a class="tab" href="/#${k}">${icon(i,true)}${t}</a>`).join('')}</nav>
    <div class="tools"><a class="open-wiki" href="/wiki.html" aria-label="使用指南" title="使用指南">${icon('help')}<span>使用指南</span></a>
    <button class="btn tc-launch" data-tc="manage" aria-label="全部计时器" aria-haspopup="dialog">${icon('clock')}<span>计时器</span></button>
    <button class="dash-profile" data-lab="home" aria-label="账号、订阅与设备" aria-haspopup="dialog">${icon('user')}<span>${safe(labAccount.username)}</span></button></div></div>`;
  highlight()
}
function highlight(){
  let previous,current;
  const hash='#'+page();
  for(const link of $('head').querySelectorAll('.dash-nav a')){
    if(link.hasAttribute('aria-current'))previous=link;
    const selected=link.hash===hash;
    if(selected)current=link;
    link.classList.toggle('active',selected);
    if(selected)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current')
  }
  if(previous&&previous!==current)LabMotion.selectTab(current)
}
function allItems(list){
  return list.flatMap(x=>x.items.map(i=>({...i,run:x}))).sort((a,b)=>a.start-b.start);
}
function entry(i,{endLabel=''}={}){
  const x=i.run,late=C.late(i,now()), timer=i.group==='倒计时';
  const datePart=mode==='timeline'&&page()==='calendar'||date(i.start)===date(now())?'':date(i.start).slice(5).replace('-','/')+' ';
  const target=i.group==='步骤'?'studio':'guide';
  const ref=`data-id="${x.id}" data-key="${safe(i.key)}"`;
  const record=i.step&&!i.needsDecision;
  const url=record?`data-do="fill" ${ref}`:i.needsDecision?`href="/editor.html?experiment=${x.id}&decision=${i.step}"`:timer?`data-tc="choose" data-key="${safe(i.key)}"`:`href="${link(x,target)}"`;
  const tag=timer||record?'button':'a';
  const clock=`<time class="${late?'late':''}"><small>${datePart}</small>${time(i.start)}</time>${endLabel?`<small class="entry-end">至 ${endLabel}</small>`:''}`;
  return `<div class="dash-task ${i.done?'is-done':''}" style="--run:${x.color}">
    ${i.step&&!i.done&&!i.fixed&&x.state==='active'?`<button class="shift-time" title="调整排期" aria-label="调整排期 · ${safe(i.title)} · ${time(i.start)}${endLabel?' 至 '+endLabel:''}" data-do="shift" ${ref}>${clock}</button>`:`<span class="task-time">${clock}</span>`}
    <${tag} ${url} class="task-title"><strong>${safe(i.title)}</strong><small>${safe(taskName(x))}${i.group==='步骤'?'':' · '+safe(i.group)}${i.equipment?' · '+safe(i.equipment):''}${i.presence==='none'?' · 无需到场':i.presence==='edges'?' · 起止到场':''}${i.needsDecision?' · 待判定':''}${i.flagged?' · 异常':''}${i.deferred?' · 已延期':''}${late?' <span class="late-word">逾期</span>':''}</small></${tag}>
    ${i.group==='步骤'?btn(i.done||i.fieldCount||page()==='execute'?'fill':'mark',i.done?(i.status==='skip'?'已跳过':'已完成'):i.fieldCount||page()==='execute'?'记录':'完成','',i.status==='skip'?'action skipped':'action',ref+' aria-label="'+(i.done?'查看记录':i.fieldCount||page()==='execute'?'记录':'完成')+' · '+safe(i.title)+' · '+safe(taskName(x))+'"'):i.done?'已完成':timer?icon('clock'):`<a class="action" href="${link(x)}">查看</a>`}</div>`
}
function card(x){
  const tasks=x.items?.filter(i=>i.group==='步骤')||[],total=tasks.length||11;
  const done=tasks.length?tasks.filter(t=>t.done).length:x.position||0;
  const next=x.items?.find(i=>!i.done);
  const editor='/editor.html?experiment='+x.id;
  const open=x.customOnly?(tasks.length&&x.state==='active'?'/?run='+x.id+'#execute':editor):link(x);
  const decision=tasks.find(i=>i.needsDecision);
  const title=`<b>${safe(nameOf(x))}</b>`;
  const context=[page()==='today'?x.project:x.record,x.assignee,x.tag].filter(Boolean).map(safe).join(' · ');
  const content=`<article class="run-card" style="--run:${x.color}">
    <div class="run-name">${x.deleted?title:`<a href="${open}">${dot(x)}${title}</a>`}
     ${btn('manage','更多','more','action run-more',`aria-label="更多操作 · ${safe(x.name)}" aria-haspopup="dialog" data-id="${x.id}"`)}
    </div>
    <div class="run-meta">${context?`<span title="${context}">${context}</span>`:''}${x.deleted?'':`<span class="run-status ${x.state}">${states[x.state]}</span>`}</div>
    ${x.deleted?`<p class="sub">${date(x.deleted)} 移入回收站</p>${btn('restore','恢复实验','','action',`data-id="${x.id}"`)}`:`
    ${x.customOnly&&!tasks.length?'<p class="sub top">尚未添加步骤</p>':`<div class="run-progress"><progress aria-label="${safe(x.name)}进度" value="${done}" max="${total}"></progress><small>${tasks.length?'流程':'批次'} ${done}/${total}</small></div>`}
    <p class="run-next">${x.state!=='active'?'只读 · 可在更多中恢复':next?`${label(next.start)} ${time(next.start)}　${safe(next.title)}`:'暂无待办 · 打开实验设置排期'}</p>
    ${decision&&x.state==='active'?`<a class="dash-pending" href="${editor}&decision=${encodeURIComponent(decision.step)}">${icon('flag')} ${x.pending} 项条件待判定 ›</a>`:''}
    <div class="run-shortcuts">
      ${x.state==='active'?`<a href="/?run=${x.id}#execute">${icon('play')}执行</a>`:''}
      <a href="${editor}">${icon('flow')}流程</a>
      <a href="/?run=${x.id}#data">${icon('chart')}数据</a>
      ${btn('copy','再做一次','redo','action',`data-id="${x.id}"`)}
    </div>`}
  </article>`;
  if(x.deleted)return content;
  return `<div class="swipe-row">${content}
    <div class="swipe-actions" role="group" aria-label="${safe(x.name)}快捷操作" inert>
      ${btn('edit','编辑','edit','swipe-action',`data-id="${x.id}"`)}
      ${btn('trash','删除','trash','swipe-action',`data-id="${x.id}" aria-label="删除 · 移入回收站"`)}
    </div>
  </div>`
}
function cards(list){
  return list.length?`<div class="run-grid">${list.map(card).join('')}</div>`:empty('暂无符合条件的实验')
}
globalThis.labClockDefaults=()=>{
  const picker=$('exec-run'),id=picker?.value;
  if(picker?.selectedOptions[0]?.disabled)return {label:'独立计时',experiment:'select'};
  const choices=active();
  const experiment=id&&choices.some(r=>r.id===id)?id:choices.length===1?choices[0].id:'select';
  return {label:'独立计时',experiment}
};
function clocks(selected){
  const rows=(window.labTimers||[]).filter(r=>(!project||run(r.experiment)?.project===project)&&(!selected||selected===r.experiment));
  return head('计时器',`<button data-tc="new" data-experiment="${selected||globalThis.labClockDefaults().experiment}" class="action">${icon('plus')}新建计时</button>`,'clock')+
    (rows.map(r=>`<button class="dash-clock" data-tc="choose" data-key="${r.id}"><span>${safe(r.label)}<small>${safe(run(r.experiment)?taskName(run(r.experiment)):r.experimentName)} · <span data-status="${r.id}">同步中</span></small></span><b data-display="${r.id}">--:--:--</b></button>`).join('')||'')
}
function today(){
  const t=midnight(now()),list=active(),items=allItems(list),pending=items.filter(i=>!i.done);
  const overdue=pending.filter(i=>C.end(i)<=t),due=pending.filter(i=>C.intersects(i,t,t+day));
  const next=pending.find(i=>i.start>=t+day);
  const logs=list.filter(x=>x.last).sort((a,b)=>b.last.at.localeCompare(a.last.at)).slice(0,4);
  const counts=Array.from({length:7},(_,i)=>pending.filter(x=>C.intersects(x,t+i*day,t+(i+1)*day)).length);
  const peak=Math.max(1,...counts);
  const weekStrip=counts.map((n,i)=>`<button data-do="day" data-date="${t+i*day}" aria-label="${date(t+i*day)}，待办 ${n} 项" class="${i===0?'current-day':''}">
    <span>${i?'周'+weekdays[week(t+i*day)]:'今天'}</span><b>${Number(date(t+i*day).slice(-2))}</b>
    <i aria-hidden="true"><i style="width:${100*n/peak}%"></i></i>
    <small>${n?n+' 项':'—'}</small></button>`).join('');
  const late=due.filter(i=>C.late(i,now())).length;
  const stamp=date(t).split('-');
  const status=`<span class="dash-count">${due.length} 项${late?`<span class="late-word">${late} 项逾期</span>`:''}</span>`;
  return `<div class="between dash-actions">
    <div class="dash-date"><h1>今日工作台</h1><p class="sub">${+stamp[1]}月${+stamp[2]}日 星期${weekdays[week(t)]} · 北京时间</p></div>
    <div class="row">${projectPicker()}${btn('note','写日志','note')}${btn('new','新建实验','plus','btn primary')}</div></div>
  <div class="dash-columns today-layout">
   <div class="stack today-main">
   <section class="panel dash-box today-list">
    ${head('今日待办',status)}
    ${due.map(entry).join('')||empty(next?'下次待办 · '+label(next.start)+' '+time(next.start)+'　'+safe(next.title):list.length?'今天没有待办':'新建实验后，步骤会按时间出现在这里')}
    ${overdue.length?`<details id="overdue" ${expanded?'open':''}><summary>前几日未完成 · ${overdue.length} 项</summary>${overdue.slice().reverse().map(entry).join('')}</details>`:''}
   </section>

   ${list.length?`<section class="today-runs">${head('进行中的实验 <small>'+list.length+'</small>','<a class="action" href="/#runs">全部实验'+icon('chevron')+'</a>') }${cards(list.slice(0,6))}</section>`:''}
   </div>
   <aside class="stack today-tools">
   <section class="panel dash-box dash-week">
    <div class="between"><h2>七日待办</h2><a href="/#calendar">查看日历${icon('chevron')}</a></div>
    <div>${weekStrip}</div>
   </section>

    <section class="panel dash-box" id="dash-clocks">${clocks()}</section>
    ${logs.length?`<section class="panel dash-box">${head('最近记录','','book')}${logs.map(x=>`<a class="dash-log" href="${link(x,'log')}"><small>${dot(x)}${safe(x.name)} · ${safe(x.last.at.slice(5).replace('T',' '))}</small><p>${safe(x.last.text)}</p></a>`).join('')}</section>`:''}
    <button class="dash-subscribe" data-lab="cal">${icon('cal')} 订阅到系统日历 ${icon('chevron')}</button>
   </aside>
  </div>`;
}
// The summary is about the whole project. The text/state filters below it
// only narrow the cards; they must never change the source of a result.
function projectSummary(){
  const all=runs.filter(r=>!r.deleted&&r.project===project);
  const current=all.filter(r=>r.state==='active');
  const tasks=allItems(current).filter(i=>i.step&&(!i.done||i.needsDecision));
  const first=tasks[0];
  let next='';
  if(first){
    const {run:x,needsDecision}=first;
    const title=needsDecision?'待判定':first.start>now()?'接下来':'当前待办';
    const content=`<span><small>${title} · ${label(first.start)} ${time(first.start)}</small>
      <strong>${safe(first.title)}</strong><small>${safe(nameOf(x))}</small></span>${icon('chevron')}`;
    next=needsDecision?`<a class="project-next" href="/editor.html?experiment=${x.id}&decision=${encodeURIComponent(first.step)}">${content}</a>`:
      `<button class="project-next" data-do="fill" data-id="${x.id}" data-key="${safe(first.key)}">${content}</button>`
  }
  return `<section class="project-summary panel" aria-label="项目概览">
    <div class="between"><div><h2>${safe(project)}</h2><p class="sub">${all.length} 个实验 · ${current.length} 进行中 · ${tasks.length} 项待办</p></div>
    <nav class="project-actions" aria-label="项目操作">
      <a class="action" href="/#data">${icon('chart')}项目数据</a>
      ${all.length&&runs.filter(x=>!x.deleted).length>=2?btn('compareBatches','对比批次','columns','action'):''}
    </nav></div>${next}</section>`
}
function catalog(){
  const groups=new Map();
  const term=query.trim().toLowerCase();
  for(const x of runs){
    if(project&&x.project!==project)continue;
    if(filter==='trash'?!x.deleted:x.deleted||filter!=='all'&&x.state!==filter)continue;
    if(term&&![nameOf(x),x.record,x.project,x.tag,x.assignee].some(v=>v?.toLowerCase().includes(term)))continue;
    if(!groups.has(x.project))groups.set(x.project,[]);
    groups.get(x.project).push(x)
  }
  const group=(rows,p)=>`<section class="dash-group">${project?'':head(
    `<button class="project-open" data-do="focusProject" data-project="${safe(p)}">${safe(p)}${icon('chevron')}</button>`,
    `<span class="sub">${rows.length} 个实验</span>`)}${cards(rows)}</section>`;
  const blank=term||filter!=='all'?'没有匹配的实验。'+btn('resetFilters','清除筛选','','action'):
    project?'本项目暂无实验。'+btn('allProjects','查看全部项目','','action'):'新建实验后，可在这里管理批次和样品。';
  return `<div class="between page-title"><h1>我的实验</h1><div class="row"><a class="btn" href="/archive.html#trash">${icon('trash')} 回收站</a>${btn('new','新建实验','plus','btn primary')}</div></div>
    <div class="row filters catalog-filters"><input type="search" id="query" placeholder="搜索名称、批次、标签或负责人" aria-label="搜索实验" value="${safe(query)}">
    ${projectPicker()}<select id="state" aria-label="实验状态">${options([['all','全部状态'],...Object.entries(states)],filter)}</select></div>
    ${project&&filter!=='trash'?projectSummary():''}
    <div id="run-list">${groups.size?Array.from(groups,([p,rows])=>group(rows,p)).join(''):empty(blank)}</div>`
}
function conflictNote(i,map){
  const other=map.get(i);
  return other?`<strong>与${other.run.id===i.run.id?'':'「'+safe(taskName(other.run))+'」'}${safe(other.title)} ${safe(Schedule.occupancyConflict(i,other))}</strong>`:''
}
function timeline(items,all,start){
  const groups=C.slices(items,start,start+7*day,midnight);
  return [...groups].map(([t,rows])=>{
    const conflict=C.conflicts(all,t,t+day);
    return `<section class="timeline-day">
    <div class="between"><h3>${label(t)}${t===midnight(now())?' · 今天':''}</h3><small>${rows.length} 项</small></div>
    ${rows.map(i=>`<div class="timeline-row ${conflict.has(i)?'overlap':''}" style="--run:${i.run.color}">
      ${entry(i,{endLabel:i.end>i.start&&i.step?(i.end>=t+day?'24:00':time(i.end)):''})}
      ${i.start<t||i.end>t+day||conflict.has(i)?`<div class="timeline-range">${i.start<t?'跨日延续':i.end>t+day?'跨日':''}${conflictNote(i,conflict)}</div>`:''}</div>`).join('')}</section>`
  }).join('')
}
const monday=t=>t-((week(t)+6)%7)*day;
function calendar(){
  const list=active(),all=allItems(live());
  const items=all.filter(i=>(!project||project===i.run.project)&&(!calendarRun||calendarRun===i.run.id)&&(show==='all'||(show==='done')===!!i.done));
  const first=Date.parse(date(cursor).slice(0,7)+'-01T00:00:00+08:00');
  const start=mode==='week'?monday(cursor):mode==='month'?monday(first):cursor;
  const days=mode==='day'?1:mode==='month'?42:7;
  const visible=items.filter(i=>C.intersects(i,start,start+day*days));
  const byDay=t=>visible.filter(i=>C.intersects(i,t,t+day));
  const grid=['timeline','day'].includes(mode)?'':Array.from({length:days},(_,n)=>{
    const t=start+day*n,events=byDay(t);
    const summary=events.slice(0,3).map(i=>i.title).join('、');
    return `<button data-do="select" data-date="${t}" tabindex="${cursor===t?0:-1}" aria-controls="cal-agenda" aria-label="${date(t)} 周${weekdays[week(t)]}，${events.length} 项" ${summary?`title="${safe(summary)}"`:''} aria-pressed="${cursor===t}" ${midnight(now())===t?'aria-current="date"':''} class="cal-cell ${cursor===t?'picked':''} ${date(t).slice(0,7)!==date(cursor).slice(0,7)&&mode==='month'?'outside':''}">
      <b>${Number(date(t).slice(-2))}</b><span aria-hidden="true">${events.slice(0,3).map(i=>dot(i.run)).join('')}</span><small>${events.length?events.length+' 项':''}</small></button>`
  }).join('');
  const chosen=days===7?visible:byDay(cursor);
  const left=days===7?start:cursor;
  const conflict=C.conflicts(all,left,left+day*(days===7?7:1));
  const rangeUnit=mode==='month'?'个月':mode==='day'?'天':'周';
  const overlapCount=chosen.filter(i=>conflict.has(i)).length;
  return `<div class="calendar-header"><div class="between page-title"><h1>统一日历</h1><button class="btn" data-lab="cal">${icon('cal')}订阅 iCal</button></div>
   <div class="row filters calendar-filters">${projectPicker()}<select id="cal-run" aria-label="选择实验">${options([['','全部实验'],...list.map(x=>[x.id,taskName(x)])],calendarRun)}</select>
   <select id="show" aria-label="任务状态">${options([['todo','待完成'],['done','已处理'],['all','全部任务']],show)}</select></div></div>
   <section class="dash-box panel cal-panel" data-view="${mode}"><div class="between cal-toolbar">
   <div class="row cal-controls">${btn('prev','','left','btn only',`aria-label="上一${rangeUnit}"`)}<b aria-live="polite">${mode==='month'?date(cursor).slice(0,4)+' 年 '+Number(date(cursor).slice(5,7))+' 月':days===7?label(start)+' – '+label(start+6*day):label(cursor)}</b>${btn('next','','chevron','btn only',`aria-label="下一${rangeUnit}"`)}</div>
   <div class="row cal-mode">${btn('today','今天','','action')}
    <div class="segments" role="group" aria-label="日历视图">${[['timeline','时间轴'],['month','月'],['week','周'],['day','日']].map(([key,title])=>
      btn(key,title,'','segment',`aria-pressed="${mode===key}"`)).join('')}</div></div></div>
   ${['day','timeline'].includes(mode)?'':`<div class="cal-grid">${[...'一二三四五六日'].map(x=>'<small>周'+x+'</small>').join('')}<div class="cal-days" role="group" aria-label="选择日期，可用方向键切换">${grid}</div></div>`}
   <div class="cal-agenda" id="cal-agenda">${head(mode==='timeline'?'七日安排':mode==='week'?'本周安排':label(cursor)+' 安排',`<small class="sub">北京时间 · ${chosen.length} 项</small>`)}
   ${overlapCount?`<p class="amber">${overlapCount} 项时间重叠，已标注</p>`:''}
   ${mode==='timeline'&&chosen.length?timeline(chosen,all,start):chosen.map(i=>`<div class="${conflict.has(i)?'overlap':''}">${entry(i)}${conflict.has(i)?'<div class="timeline-range">'+conflictNote(i,conflict)+'</div>':''}</div>`).join('')||empty('当前范围没有符合条件的任务')}</div></section>`
}
const execution=executionUI({$,btn,options,nameOf,link,run,entry,head,empty,clocks,showForm,mutate,refresh,toast,now,date,time,label,render});
const showPage=LabMotion.route();
function render(){
  if(!loaded)return;
  const current=page();
  rendered=current;
  if(current==='data'){
    const runId=new URLSearchParams(location.search).get('run')||'';
    dataCenter.mount(board,runs,runId,{project,picker:projectPicker(),nameOf,state,persist});
    // Direct analysis links resolve asynchronously and reveal their own chart.
    return showPage(current,runId?null:board)
  }
  if($('overdue'))expanded=$('overdue').open;
  const focused=board.contains(document.activeElement)?document.activeElement:null;
  board.innerHTML=current==='execute'?execution.page(active(),{project,picker:projectPicker(),runId:executionTarget}):
    current==='calendar'?calendar():current==='runs'?catalog():today();
  if(current==='execute')executionTarget=undefined;
  showPage(current,board);
  // Restore the same control after data refreshes, without moving focus out of a dialog.
  if(!focused)return;
  const match=focused.matches('.cal-cell')?board.querySelector('.cal-cell.picked'):focused.id?$(focused.id):Array.from(board.querySelectorAll('button,a')).find(el=>
    el.tagName===focused.tagName&&el.getAttribute('href')===focused.getAttribute('href')&&
    JSON.stringify(el.dataset)===JSON.stringify(focused.dataset)&&
    (el.dataset.do||el.dataset.tc||el.dataset.lab||el.getAttribute('href')));
  (match||board.querySelector('.segments [aria-pressed=true]')||$('dashboard')).focus({preventScroll:true})
}
function showForm(title,content,submit,button='保存',secondary=btn('close','取消')){
  dialog.innerHTML=`<form class="stack"><div class="between"><h2 id="run-title">${title}</h2>${btn('close','','x','btn only','aria-label="关闭"')}</div>
    ${content}<p role="alert" id="run-error" class="bad"></p>
    ${submit?`<div class="row end form-actions">${secondary}<button class="btn primary" type="submit">${button}</button></div>`:''}</form>`;
  dialog.querySelector('form').onsubmit=async e=>{
    e.preventDefault();if(!submit||busy)return;
    const data=Object.fromEntries(new FormData(e.target));
    await submit(data);
  };
  if(!dialog.open)dialog.showModal();
  else dialog.querySelector('[data-do=close]')?.focus({preventScroll:true});
  dialog.scrollTop=0;
}
const quick=quickRunUI({dialog,showForm,mutate,options,colors,projects:()=>projects(runs.filter(x=>!x.deleted)),now,wall:t=>date(t)+'T'+time(t)});
function manage(x){
  const button=(a,t,i='')=>btn(a,t,i,a==='trash'?'btn danger':'btn',`data-id="${x.id}"`);
  const sample=x.hasSamples&&x.customOnly&&!x.samples?`/?run=${x.id}&samples=1#data`:link(x,'samples');
  showForm(safe(taskName(x)),x.deleted?button('restore','恢复实验'):`
    <p class="sub">${[x.project,x.record,states[x.state]].filter(Boolean).map(safe).join(' · ')}</p>
    <div class="run-destinations">
     <a href="/archive.html?experiment=${x.id}#report">${icon('file')}实验报告</a>
     <a href="/archive.html?experiment=${x.id}#files">${icon('attach')}附件</a>
     <a href="${sample}">${icon('samples')}样品 ${x.samples||''}</a>
     <a href="${link(x,'log')}">${icon('book')}日志 ${x.notes||''}</a>
     <a href="${link(x)}">${icon('flow')}批次引导</a>
     ${button('records','历史版本','history')}
    </div>
    <div class="run-management">${button('edit','编辑信息','edit')}
     ${x.state==='active'?button('paused','暂停实验','pause'):button('active','恢复进行','play')}
     ${['active','paused'].includes(x.state)?button('finished','结束实验','tick'):''}
     ${x.state==='archived'?'':button('archived','归档')}
    </div>
    ${button('trash','移入回收站','trash')}`);

}
function note(selected){
  const list=active().filter(x=>x.record&&x.position!==11&&!x.guidePaused);
  if(!list.length)return showForm('写日志','<p>请先创建实验或打开初始实验完成批次设置。</p>'+btn('new','新建实验','plus','btn primary'));
  showForm('写日志',`<label class="field">写入实验<select name="id">${options(list.map(x=>[x.id,x.project+' / '+nameOf(x)]),selected||'')}</select></label>
    <label class="field">日志内容<textarea name="text" rows="5" required maxlength="2000" placeholder="记录观察或备注"></textarea></label>`,data=>{
    const x=list.find(r=>r.id===data.id);
    return mutate({...data,action:'note',version:x.version,docsVersion:x.docsVersion},'已写入实验日志')
  },'写入日志');
}
const messages={
  paused:['暂停实验','暂停运行中的计时器并暂时移出订阅日历。计划日期保持不变。'],
  active:['恢复实验','恢复编辑与日程。随实验暂停的计时器会继续，手动暂停的计时器保持暂停。'],
  finished:['结束实验','实验将转为只读并移出订阅日历，可随时恢复。请先结束计时器。'],
  archived:['归档实验','归档后可查阅原有记录，日程将移出订阅。请先结束计时器。'],
  trash:['移入回收站','记录会保留，可在实验列表选择回收站进行恢复。请先结束计时器。'],
  restore:['恢复实验','实验及历史记录将回到移除前的状态。']
};
async function mutate(body,message,destination='',onReject){
  if(busy)return;
  busy=true;
  const submit=dialog.querySelector('[type=submit]');if(submit)submit.disabled=true;
  try{
    const r=await labFetch('/api/experiments',{method:'POST',headers:{'X-Lab-Action':'experiments','Content-Type':'application/json'},body:JSON.stringify(body)});
    if(r.status===413)throw Error('单次提交超过 256 KiB，请减少表格内容。');
    const result=await r.json();
    if(!r.ok){
      if(onReject?.(result,r.status))return;
      if(r.status===409){
        await refresh(true);
        if(destination&&body.source)throw Error('来源已更新，请关闭此窗口，重新选择实验或模板后再开始。')
      }
      throw Error(result.error||'未能保存实验');
    }
    dialog.close(destination?'created':'');
    if(destination){
      const id=encodeURIComponent(result.id);
      if(destination==='editor')location.assign('/editor.html?experiment='+id);
      else if(destination==='guide')location.assign('/index.html?experiment='+id+'#guide');
      else location.assign('/?run='+id+'#execute');
      return;
    }
    const moved=body.action==='edit'&&project&&body.project!==project;
    if(body.action==='restore'&&filter==='trash'){filter='all';remember()}
    const readings=body.action==='record'&&body.status==='done'&&Object.values(body.values||{}).some(v=>Array.isArray(v)&&v[0]?.sample);
    toast(moved?'已移至「'+body.project+'」':message,readings&&body.id);
    if(moved){
      const jump=document.createElement('button');
      jump.type='button';jump.textContent='查看项目';
      jump.onclick=()=>{query='';filter='all';switchProject(body.project);location.hash='runs';$('toast').textContent=''};
      $('toast').append(jump)
    }
    etag='';await refresh(true);window.dispatchEvent(new Event('experiment-updated'));
    if(body.correction){
      const {rowId,fieldId}=body.correction;
      await dataCenter.refreshReading({id:body.id,key:body.key,rowId,fieldId})
    }
  }catch(e){
    const error=body.correction&&e.name==='TypeError'?'未能确认保存结果。请检查网络，刷新来源后再核对读数。':e.message;
    if(dialog.open){
      $('run-error').textContent=error;
      if(body.correction&&$('refresh-reading'))$('refresh-reading').hidden=false
    }else toast(error)
  }finally{busy=false;if(submit)submit.disabled=false}
}
function adjacentMonth(t,direction){
  // Keep the selected day where possible, including leap years and year boundaries.
  const d=new Date(t+bj),n=d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth()+direction+1,0);
  d.setUTCDate(Math.min(n,d.getUTCDate()));
  return d.getTime()-bj
}
function move(direction){
  cursor=mode==='month'?adjacentMonth(cursor,direction):cursor+day*direction*(mode==='day'?1:7)
}
// One Tab stop per date grid. Arrow keys move the selection, including across months.
board.addEventListener('keydown',e=>{
  if(e.defaultPrevented||e.metaKey||e.altKey||e.ctrlKey||e.shiftKey||!e.target.matches('.cal-cell'))return;
  const t=Number(e.target.dataset.date),offset=(week(t)+6)%7;
  const step={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7,Home:-offset,End:6-offset};
  let next;
  if(Object.hasOwn(step,e.key))next=t+step[e.key]*day;
  else if(e.key==='PageUp'||e.key==='PageDown'){
    const direction=e.key==='PageUp'?-1:1;
    next=mode==='month'?adjacentMonth(t,direction):t+7*day*direction
  }else return;
  e.preventDefault();
  if(next===cursor)return;
  cursor=next;
  render();
  const picked=board.querySelector('.cal-cell.picked');
  LabMotion.datePicked(picked);
  picked?.scrollIntoView({block:'nearest',inline:'nearest'})
});
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-do]');if(!b||busy)return;
  const {do:a,id,key,date:stamp}=b.dataset,x=run(id);
  if(a==='close'){if(!quick.canClose())return;if(!execution.dirty()||confirm('放弃尚未保存的执行记录？'))dialog.close();return}
  if(a==='retry')return refresh(true);
  if(!loaded)return;
  if(id&&(!x||x.deleted&&!['restore','manage'].includes(a))){toast('该实验已变更，请刷新后再试');return}
  if(a==='resetFilters'){query='';filter='all';remember();render();$('query').focus();return}
  if(a==='allProjects')return switchProject('');
  if(a==='focusProject')return switchProject(b.dataset.project);
  if(a==='compareBatches')return chooseProjectBatches({runs,project,nameOf,states,showForm,options,
    onOpen:()=>context.capture(board,board.querySelector('[data-do=compareBatches]'))});
  if(a==='new')return quick.create(runs,project);
  if(a==='note')return note(id);
  if(a==='correctReading')return execution.correctReading(x,b.dataset,dataCenter.refreshReading);
  if(['awake','fill','taskHistory','records','revertRecord','shift','undoShift'].includes(a))return execution.action(a,x,key,b);
  if(a==='manage')return manage(x);
  if(a==='edit')return quick.edit(x);
  if(a==='copy')return quick.create(runs,project,x);
  if(Object.hasOwn(messages,a)){
    const [title,text]=messages[a];
    const reason=a==='active'&&['finished','archived'].includes(x.state)?'<label class="field">恢复原因<textarea name="reason" maxlength="500" required></textarea></label>':'';
    return showForm(title,`<b>${safe(taskName(x))}</b><p>${text}</p>${reason}`,data=>mutate({action:a,id,version:x.version,...data},'实验状态已更新'),title);
  }
  if(a==='mark'){
    const item=x.items?.find(i=>i.key===key);if(!item)return refresh(true);
    return mutate({action:a,id,key,version:x.version,draftVersion:x.draftVersion,done:!item.done},item.done?'已撤销完成':'任务已完成');
  }
  const priorMode=mode,priorDate=cursor;
  if(a==='prev'||a==='next')move(a==='next'?1:-1);
  if(a==='today')cursor=midnight(now());
  if(a==='select'||stamp)cursor=Number(stamp);
  if(['timeline','month','week','day'].includes(a))mode=a;
  if(a==='select'&&mode==='week')mode='day';
  if(a==='day'&&stamp){calendarRun='';show='todo';location.hash='calendar';return}
  if(mode===priorMode&&cursor===priorDate)return;
  const selected=board.querySelector('.segments [aria-pressed=true]');
  render();
  if(mode!==priorMode)LabMotion.segment(selected,board.querySelector('.segments [aria-pressed=true]'));
  const sameMonth=mode==='month'&&date(cursor).slice(0,7)===date(priorDate).slice(0,7);
  const sameWeek=mode==='week'&&monday(cursor)===monday(priorDate);
  const changedRange=mode===priorMode&&!sameMonth&&!sameWeek;
  const direction=changedRange?cursor-priorDate:0;
  if(mode===priorMode&&!changedRange)LabMotion.datePicked(board.querySelector('.cal-cell.picked'));
  if(mode!==priorMode||changedRange)LabMotion.calendar(board.querySelector('.cal-days'),direction);
  if(mode!==priorMode||!sameWeek)LabMotion.calendar(board.querySelector('.cal-agenda'),direction)
});
board.addEventListener('change',e=>{
  const value=e.target.value;
  switch(e.target.id){
    case 'project':return switchProject(value);
    case 'exec-run':return setRunLink(value);
    case 'state':filter=value;remember();break;
    case 'cal-run':calendarRun=value;break;
    case 'show':show=value;break;
    default:return;
  }
  render()
});
board.addEventListener('input',e=>{
  if(e.target.id!=='query')return;
  query=e.target.value;remember();
  const tmp=document.createElement('div');tmp.innerHTML=catalog();
  $('run-list').replaceWith(tmp.querySelector('#run-list'))
});
let pending;
function refresh(force=false){
  if(syncing){
    if(force)return pending??=syncing.then(()=>{pending=null;return refresh(true)});
    return
  }
  if(!force&&(dialog.open||document.hidden||busy||document.activeElement?.matches('input,textarea,select')))return;
  return syncing=loadBoard().finally(()=>{syncing=false})
}
async function loadBoard(){
  const ctrl=new AbortController(),timeout=setTimeout(()=>ctrl.abort(),16000);
  try{
    const r=await labFetch('/api/experiments',{cache:'no-store',signal:ctrl.signal,headers:etag?{'If-None-Match':etag}:{}});
    $('sync-error').hidden=true;
    if(r.status===304){
      if(['today','execute','calendar'].includes(page())&&document.activeElement===document.body)render();
      return loaded
    }
    const data=await r.json();
    if(!r.ok)throw Error(data.error);
    if(!loaded)cursor=midnight(data.now);
    offset=data.now-Date.now();runs=data.runs;displayName=experimentNames(runs);etag=r.headers.get('etag');
    const initial=!loaded;
    if(initial)selectRoute();
    loaded=true;
    if(!active().some(x=>x.id===calendarRun))calendarRun='';
    render();
    if(initial&&page()==='runs'&&reportSource===undefined)context.restore(board);
    openReportCopy();return true
  }catch{
    $('sync-error').hidden=false;
    $('sync-error').innerHTML='工作台暂时无法同步，请检查网络。<a class="btn" href="/offline.html">打开离线记录</a> '+btn('retry','重试','','action');
    if(!loaded)board.innerHTML='';
  }finally{clearTimeout(timeout)}
}
// A notification may arrive over another form, including a chart with local
// edits. Let the user keep working there without replacing its DOM or draft.
function offerStep(token){
  const prompt=$('step-choice')||document.createElement('dialog');
  prompt.id='step-choice';
  prompt.setAttribute('aria-labelledby','step-choice-title');
  prompt.innerHTML=`<div class="stack"><h2 id="step-choice-title">收到步骤提醒</h2>
    <p>当前页面和输入将保留。</p>
    <div class="row end"><button class="btn" type="button">继续当前操作</button>
    <a class="btn primary" href="/#step=${token}" target="_blank" rel="noopener">新窗口查看</a></div></div>`;
  prompt.querySelector('button').onclick=prompt.querySelector('a').onclick=()=>prompt.close();
  prompt.onclose=()=>prompt.remove();
  if(!prompt.open){document.body.append(prompt);prompt.showModal()}
}
async function openStep(token,retry=false){
  const locked=()=>{
    const link=$('lab-session-lock')?.querySelector('a');
    // A different path forces a fresh login check even on the home page.
    if(link)link.href=(location.pathname==='/'?'/dashboard.html':'/')+'#step='+token;
    return !!link
  };
  const missing=()=>showForm('无法打开提醒','<p>此步骤已失效或无法访问。</p>');
  if(typeof token!=='string'||!/^[0-9a-f]{32}$/.test(token)){
    if(!document.querySelector('dialog[open]'))missing();
    return
  }
  if(locked())return;
  if(!retry&&(busy||document.querySelector('dialog[open],#dc-content,#dc-raw')))return offerStep(token);
  const unavailable=()=>{
    if(!locked())showForm('暂时无法打开提醒','<p>请检查网络，重新核对本轮的最新安排。</p>',()=>openStep(token,true),'重试')
  };
  showForm('步骤提醒','<p role="status" id="step-loading">正在核对最新安排…</p>');
  const marker=$('step-loading'),current=()=>dialog.open&&marker.isConnected&&!locked();
  const ctrl=new AbortController(),timeout=setTimeout(()=>ctrl.abort(),16000);
  try{
    const response=await labFetch('/api/push',{method:'POST',signal:ctrl.signal,
      headers:{'Content-Type':'application/json','X-Lab-Action':'push'},body:JSON.stringify({action:'resolve',token})});
    if(!current())return;
    if(!response.ok)return response.status>=500?unavailable():missing();
    const {id,key,start}=await response.json();
    // Even a refresh already in flight may predate a reschedule or completion.
    const fresh=await refresh(true);
    if(!current())return;
    if(!fresh)return unavailable();
    const x=run(id),item=x?.items?.find(i=>i.step&&i.key===key);
    if(!item||x.deleted||!Number.isSafeInteger(start))return missing();
    if(x.state!=='active'&&!item.done)return showForm('步骤提醒','<p>实验已暂停或结束，当前不能填写记录。</p>');
    if(x.state==='active'){
      // A direct notification is temporary. Keep the original project's
      // bookmark so going back resumes the previous task list.
      const destination=location.pathname+'?run='+encodeURIComponent(x.id)+'#execute';
      if(project&&project!==x.project){
        history.replaceState({...history.state,labReturn:context.bookmark(project)},'');
        history.pushState({labStep:context.bookmark(x.project)},'',destination);
        project=x.project;calendarRun='';remember()
      }else history.replaceState(history.state,'',destination);
      executionTarget=x.id;
      highlight();window.scrollTo(0,0)
    }
    await execution.openStep(x,item,start,unavailable)
  }catch{if(current())unavailable()}
  finally{clearTimeout(timeout)}
}
function stepFragment(previous='#today'){
  if(!location.hash.startsWith('#step='))return false;
  const token=location.hash.slice(6);
  history.replaceState(null,'',previous);
  openStep(token);return true
}
navigator.serviceWorker?.addEventListener('message',e=>{
  if(e.data?.type==='open-step')openStep(e.data.token)
});
// Save a stable card anchor for full-page navigation (including iOS Back).
document.addEventListener('click',e=>{
  if(page()!=='runs'||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
  if(e.target.closest('#run-list a'))context.capture(board,e.target);
  if(e.target.closest('#run-form .run-destinations a')){
    const id=dialog.querySelector('[data-do=edit]')?.dataset.id;
    const trigger=Array.from(board.querySelectorAll('[data-do=manage]')).find(b=>b.dataset.id===id);
    context.capture(board,trigger)
  }
},true);
addEventListener('hashchange',e=>{
  if(stepFragment(e.oldURL))return;
  if(rendered==='data'&&page()!=='data'&&!dataCenter.canLeave()){
    history.replaceState(history.state,'',e.oldURL);highlight();return
  }
  selectRoute();highlight();render();
  if(!dialog.open)$('dashboard').focus({preventScroll:true});
  window.scrollTo(0,0)
});
addEventListener('popstate',e=>{
  const prior=e.state?.labReturn;
  if(context.owns(prior)&&typeof prior.project==='string'){
    project=prior.project;executionTarget='';calendarRun='';remember()
  }
  // A pushState entry can change the query as well as the fragment.
  // Back and Forward then deliver popstate without a hashchange event.
  if(context.owns(prior)||context.owns(e.state?.labStep)){
    selectRoute();highlight();render()
  }
});
addEventListener('focus',()=>refresh());
addEventListener('timers-changed',()=>{if($('dash-clocks'))$('dash-clocks').innerHTML=clocks($('exec-run')?.value);refresh()});
document.addEventListener('visibilitychange',()=>refresh());
setInterval(()=>refresh(),15000);
if(['guide','log','samples'].includes(location.hash.slice(1)))location.replace('/index.html'+location.search+location.hash);
// Consume the report request once. Only resolve against this account's live
// workspace, never a report snapshot, display name or a client-supplied URL.
let reportSource;
if(location.hash.startsWith('#again=')){
  reportSource=new URLSearchParams(location.hash.slice(1)).get('again');
  history.replaceState(null,'','#runs')
}
function openReportCopy(){
  if(reportSource===undefined)return;
  const source=run(reportSource);
  reportSource=undefined;
  if(page()!=='runs'||document.querySelector('dialog[open]'))return;
  if(!source||source.deleted||!(source.stepCount||source.record))
    return showForm('无法复用实验','<p>原实验已移除、无法访问或没有可复用的内容。</p>');
  quick.create(runs,project,source);
  const form=dialog.querySelector('form');
  dialog.returnValue='';
  const preventWhileSaving=e=>{if(busy)e.preventDefault()};
  dialog.addEventListener('cancel',preventWhileSaving);
  dialog.addEventListener('close',()=>{
    dialog.removeEventListener('cancel',preventWhileSaving);
    if(dialog.returnValue!=='created'&&form.isConnected&&!dialog.open)
      location.replace('/archive.html?experiment='+encodeURIComponent(source.id)+'&focus=again#report')
  },{once:true})
}
stepFragment();navigation();refresh(true);
})();
