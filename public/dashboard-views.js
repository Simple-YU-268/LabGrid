'use strict';
// Render against a single snapshot; navigation, network and mutations stay in dashboard.js.
function dashboardViews({C,day,date,time,midnight,weekdays,week,label,now,page,run,live,active,btn,link,options,states,empty,head,dot,nameOf,taskName,projectPicker},{runs,cursor,mode,calendarRun,show,project,filter,query,expanded}){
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
return {allItems,entry,card,cards,clocks,today,catalog,calendar,monday};
}
