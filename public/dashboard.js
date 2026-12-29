(()=>{
'use strict';
const $=id=>document.getElementById(id), board=$('board'), dialog=$('run-form');
const states={active:'进行中',paused:'已暂停',finished:'已结束',archived:'已归档',trash:'回收站'};
const colors=['#097563','#466ac5','#b16924','#995785','#63813d','#b44946'];
const day=86400000, bj=28800000;
const date=t=>new Date(t+bj).toISOString().slice(0,10);
const time=t=>new Date(t+bj).toISOString().slice(11,16);
const midnight=t=>Date.parse(date(t)+'T00:00:00+08:00');
const weekdays='日一二三四五六';
const week=t=>new Date(t+bj).getUTCDay();
const label=t=>date(t).slice(5).replace('-','/')+' 周'+weekdays[week(t)];
let runs=[],cursor=midnight(Date.now()),mode='timeline',project='',filter='all',calendarRun='',show='todo',query='';
let etag='',syncing=false,busy=false,loaded=false,offset=0,expanded=false,noticeTimer;
const now=()=>Date.now()+offset;
const page=()=>['calendar','runs','execute','data'].includes(location.hash.slice(1))?location.hash.slice(1):'today';
const run=id=>runs.find(x=>x.id===id);
const live=()=>runs.filter(x=>!x.deleted&&x.state==='active');
const active=()=>live().filter(x=>(!project||x.project===project));
const projects=()=>Array.from(new Set(runs.map(x=>x.project)));
const btn=(a,t,i='',cls='btn',attrs='')=>`<button type="button" class="${cls}" data-do="${a}" ${attrs}>${icon(i)}${t}</button>`;
const link=(x,target='guide')=>`/${target==='studio'?'editor':'index'}.html?experiment=${x.id}#${target==='studio'?'schedule':target}`;
const options=(items,selected)=>items.map(([v,t])=>`<option value="${safe(v)}" ${v===selected?'selected':''}>${safe(t)}</option>`).join('');
const projectPicker=()=>`<select aria-label="项目筛选" id="project">${options([['','全部项目'],...projects().map(x=>[x,x])],project)}</select>`;
const empty=t=>`<div class="dash-empty">${t}</div>`;
const head=(title,extra='')=>`<div class="between dash-head"><h2>${title}</h2>${extra}</div>`;
const dot=x=>`<i class="color-dot" style="--run:${x.color}"></i>`;
function toast(message){
  $('toast').textContent=message;
  clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$('toast').textContent='',3500);
}
function navigation(){
  const tabs=[['today','今日','grid'],['calendar','日历','cal'],['execute','执行','play'],['data','数据','chart'],['runs','实验','flask']];
  $('head').innerHTML=`<div class="wrap"><a class="brand" href="/#today" aria-label="发酵手记 · 今日工作台"><img width="34" height="34" src="/apple-touch-icon.png" alt="">发酵手记</a>
    <nav class="nav dash-nav" aria-label="工作台">${tabs.map(([k,t,i])=>
      `<a class="tab" href="/#${k}">${icon(i)}${t}</a>`).join('')}</nav>
    <div class="tools"><button class="btn tc-launch" data-tc="manage" aria-label="全部计时器" aria-haspopup="dialog">${icon('clock')}<span>计时器</span></button>
    <button class="dash-profile" data-lab="home" aria-label="账号、订阅与设备" aria-haspopup="dialog">${icon('user')}<span>${safe(labAccount.username)}</span></button></div></div>`;
  highlight()
}
function highlight(){
  for(const link of $('head').querySelectorAll('.dash-nav a')){
    const selected=link.hash==='#'+page();
    link.classList.toggle('active',selected);
    if(selected)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current')
  }
}
function allItems(list){
  return list.flatMap(x=>x.items.map(i=>({...i,run:x}))).sort((a,b)=>a.start-b.start);
}
function entry(i){
  const x=i.run,late=i.start<now()&&!i.done, timer=i.group==='倒计时';
  const datePart=date(i.start)===date(now())?'':date(i.start).slice(5).replace('-','/')+' ';
  const target=i.group==='步骤'?'studio':'guide';
  const ref=`data-id="${x.id}" data-key="${safe(i.key)}"`;
  const record=i.step&&!i.needsDecision;
  const url=record?`data-do="fill" ${ref}`:i.needsDecision?`href="/editor.html?experiment=${x.id}&decision=${i.step}"`:timer?`data-tc="choose" data-key="${safe(i.key)}"`:`href="${link(x,target)}"`;
  const tag=timer||record?'button':'a';
  return `<div class="dash-task ${i.done?'is-done':''}" style="--run:${x.color}">
    <time class="${late?'danger':''}"><small>${datePart}</small>${time(i.start)}</time>
    <${tag} ${url} class="task-title"><strong>${safe(i.title)}</strong><small>${safe(x.name)} · ${i.group}${i.needsDecision?' · 待判定':''}${i.flagged?' · 异常':''}${i.deferred?' · 已延期':''}${late?' · 已逾期':''}</small></${tag}>
    ${i.group==='步骤'?btn(i.done||i.fieldCount||page()==='execute'?'fill':'mark',i.done?(i.status==='skip'?'已跳过':'已完成'):i.fieldCount||page()==='execute'?'记录':'完成','','action',ref):i.done?'已完成':timer?icon('clock'):`<a class="action" href="${link(x)}">查看</a>`}</div>`
}
function card(x){
  const tasks=x.items?.filter(i=>i.group==='步骤')||[],total=tasks.length||11;
  const done=tasks.length?tasks.filter(t=>t.done).length:x.position||0;
  const next=x.items?.find(i=>!i.done);
  const title=`<b>${safe(x.name)}</b>`;
  return `<article class="run-card" style="--run:${x.color}">
    <div class="between"><span class="run-project">${dot(x)}${safe(x.project)}</span><span class="fine">${states[x.deleted?'trash':x.state]}</span></div>
    <div class="run-name">${x.deleted?title:`<a href="${link(x)}">${title}</a>`}${btn('manage','', 'more','btn only',`aria-label="管理 ${safe(x.name)}" data-id="${x.id}"`)}</div>
    <div class="fine">${[x.record,x.assignee,x.tag].filter(Boolean).map(safe).join(' · ')}</div>
    ${x.deleted?`<p class="sub">${date(x.deleted)} 移入回收站</p>${btn('restore','恢复实验','','action',`data-id="${x.id}"`)}`:`
    <div class="run-progress"><progress aria-label="${safe(x.name)}进度" value="${done}" max="${total}"></progress><small>${tasks.length?'流程':'批次'} ${done}/${total}</small></div>
    <p class="run-next">${x.state!=='active'?'只读 · 可在管理菜单恢复':next?`${label(next.start)} ${time(next.start)}　${safe(next.title)}`:'暂无待办 · 打开实验设置排期'}</p>
    ${x.pending&&x.state==='active'?`<a class="dash-pending" href="/editor.html?experiment=${x.id}">${icon('flag')} ${x.pending} 项条件待判定 ›</a>`:''}
    <div class="row archive-links"><a href="/archive.html?experiment=${x.id}#files">${icon('up')} 图片与附件</a><a href="/archive.html?experiment=${x.id}#report">${icon('book')} 实验报告</a></div>
    <div class="run-foot"><a href="${link(x)}">${icon('flow')} 引导</a><a href="/editor.html?experiment=${x.id}">流程</a>
    <a href="${link(x,'samples')}">样品 ${x.samples}</a><a href="${link(x,'log')}">日志 ${x.notes}</a></div>`}
  </article>`
}
function cards(list){
  return list.length?`<div class="run-grid">${list.map(card).join('')}</div>`:empty('暂无符合条件的实验')
}
function clocks(selected){
  const rows=(window.labTimers||[]).filter(r=>page()==='execute'||!project||run(r.experiment)?.project===project);
  return head('全局计时',`<button data-tc="new" data-experiment="${selected|| (page()==='execute'?'select':project?(active()[0]?.id||'select'):primaryExperiment)}" class="action">＋ 新建计时</button>`)+
    (rows.map(r=>`<button class="dash-clock" data-tc="choose" data-key="${r.id}"><span>${safe(r.label)}<small>${safe(r.experimentName)} · <span data-status="${r.id}">同步中</span></small></span><b data-display="${r.id}">--:--:--</b></button>`).join('')||empty('暂无计时'))
}
function today(){
  const t=midnight(now()),list=active(),items=allItems(list),pending=items.filter(i=>!i.done);
  const overdue=pending.filter(i=>i.start<t),due=pending.filter(i=>i.start>=t&&i.start<t+day);
  const next=pending.find(i=>i.start>=t+day);
  const logs=list.filter(x=>x.last).sort((a,b)=>b.last.at.localeCompare(a.last.at)).slice(0,4);
  const counts=Array.from({length:7},(_,i)=>pending.filter(x=>midnight(x.start)===t+i*day).length);
  const peak=Math.max(1,...counts);
  const weekStrip=counts.map((n,i)=>`<button data-do="day" data-date="${t+i*day}" aria-label="${date(t+i*day)}，待办 ${n} 项" class="${i===0?'current-day':''}">
    <span>${i?'周'+weekdays[week(t+i*day)]:'今天'}</span><b>${Number(date(t+i*day).slice(-2))}</b>
    <i aria-hidden="true"><i style="width:${100*n/peak}%"></i></i>
    <small>${n?n+' 项':'—'}</small></button>`).join('');
  const late=pending.filter(i=>i.start<now()).length;
  return `<div class="between dash-actions"><div class="grow between"><div>
    <p class="sub">${date(t).replace('-','年').replace('-','月')}日　星期${weekdays[week(t)]} · 北京时间</p>
    <h1>今日工作台</h1></div>${btn('newFlow','新建流程','flow','action')}</div>
    <div class="row">${projectPicker()}${btn('note','快速记录','note')}${btn('new','添加实验','plus','btn primary')}</div></div>
  <section class="dash-hero" aria-label="项目概览">
    <dl class="dash-metrics">${[['今日待办',due.length],['已逾期',late],['进行中实验',list.length]].map(([k,v],i)=>
      `<div ${i===1&&v?'class="has-late"':''}><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
    <div class="dash-week"><div class="between"><h2>七日待办</h2><a href="/#calendar">查看日历 <span aria-hidden="true">›</span></a></div>
      <div>${weekStrip}</div></div></section>
  <div class="dash-columns"><div class="stack">
   <section class="panel dash-box">${head('今日待办',`<span class="sub">${due.length} 项</span>`)}
   ${due.map(entry).join('')||empty(next?'下次待办 · '+label(next.start)+' '+time(next.start)+'　'+safe(next.title):list.length?'今天没有待办。可在实验中安排新步骤。':'当前项目没有进行中的实验。可新建实验或切换项目。')}
   ${overdue.length?`<details id="overdue" ${expanded?'open':''}><summary>前几日未完成 · ${overdue.length} 项</summary>${overdue.slice().reverse().map(entry).join('')}</details>`:''}</section>
   <section>${head('进行中的实验','<a class="action" href="/#runs">全部实验 ›</a>')}${cards(list.slice(0,6))}</section>
  </div><aside class="stack">
   <section class="panel dash-box" id="dash-clocks">${clocks()}</section>
   <section class="panel dash-box">${head('最近记录')}${logs.map(x=>`<a class="dash-log" href="${link(x,'log')}"><small>${dot(x)}${safe(x.name)} · ${safe(x.last.at.slice(5).replace('T',' '))}</small><p>${safe(x.last.text)}</p></a>`).join('')||empty('保存实验日志后会显示在这里')}</section>
   <button class="panel dash-subscribe" data-lab="cal">${icon('cal')} 订阅到系统日历 <span>›</span></button>
  </aside></div>`;
}
function catalog(){
  const matches=runs.filter(x=>(!project||x.project===project)&&
    (filter==='trash'?x.deleted:!x.deleted&&(filter==='all'||x.state===filter))&&
    [x.name,x.record,x.project,x.tag,x.assignee].some(v=>v?.toLowerCase().includes(query.toLowerCase())));
  return `<div class="between page-title"><h1>我的实验</h1><div class="row"><a class="btn" href="/archive.html#trash">${icon('trash')} 回收站</a>${btn('newFlow','新建流程','flow')}${btn('new','添加实验','plus','btn primary')}</div></div>
    <div class="row filters"><input type="search" id="query" placeholder="搜索名称、批次、标签或负责人" aria-label="搜索实验" value="${safe(query)}">
    ${projectPicker()}<select id="state" aria-label="实验状态">${options([['all','全部状态'],...Object.entries(states)],filter)}</select></div>
    <div id="run-list">${matches.length?Array.from(new Set(matches.map(x=>x.project))).map(p=>`<section class="dash-group">${head(safe(p),`<span class="sub">${matches.filter(x=>x.project===p).length} 个实验</span>`)}${cards(matches.filter(x=>x.project===p))}</section>`).join(''):empty(query||project||filter!=='all'?'没有匹配的实验。'+btn('resetFilters','清除筛选','','action'):'新建实验后，可在这里管理批次和样品。')}</div>`
}
function timeline(items,conflict,start){
  const groups=new Map();
  for(const i of items){
    const t=Math.max(start,midnight(i.start));
    if(!groups.has(t))groups.set(t,[]);
    groups.get(t).push(i);
  }
  return [...groups].map(([t,rows])=>`<section class="timeline-day">
    <div class="between"><h3>${label(t)}${t===midnight(now())?' · 今天':''}</h3><small>${rows.length} 项</small></div>
    ${rows.map(i=>`<div class="timeline-row ${conflict.has(i)?'overlap':''}" style="--run:${i.run.color}">
      ${entry(i)}<div class="timeline-range">${i.start<t?'跨日进行 · ':''}${i.end>i.start&&i.step?'至 '+(date(i.end)!==date(i.start)?date(i.end).slice(5)+' ':'')+time(i.end)+' · '+Math.round((i.end-i.start)/60000)+' 分钟':''}
      ${conflict.has(i)?'<strong>时间重叠</strong>':''}</div></div>`).join('')}</section>`).join('')
}
function calendar(){
  const list=active(),items=allItems(list.filter(x=>!calendarRun||calendarRun===x.id)).filter(i=>show==='all'||(show==='done')===i.done);
  const first=Date.parse(date(cursor).slice(0,7)+'-01T00:00:00+08:00');
  const monday=t=>t-((week(t)+6)%7)*day;
  const start=mode==='week'?monday(cursor):mode==='month'?monday(first):cursor;
  const days=mode==='day'?1:mode==='month'?42:7;
  const visible=items.filter(i=>(i.start>=start||mode==='timeline'&&i.end>start)&&i.start<start+day*days);
  const byDay=t=>visible.filter(i=>midnight(i.start)===t);
  const grid=Array.from({length:days},(_,n)=>{
    const t=start+day*n,events=byDay(t);
    return `<button data-do="select" data-date="${t}" aria-label="${date(t)}，${events.length} 项" aria-pressed="${cursor===t}" ${midnight(now())===t?'aria-current="date"':''} class="cal-cell ${cursor===t?'picked':''} ${date(t).slice(0,7)!==date(cursor).slice(0,7)&&mode==='month'?'outside':''}">
      <b>${midnight(now())===t?'今':Number(date(t).slice(-2))}</b><span>${events.slice(0,3).map(i=>dot(i.run)).join('')}</span><small>${events.length?events.length+' 项':''}</small></button>`
  }).join('');
  const chosen=days===7?visible:byDay(cursor);
  const conflict=new Set(),ongoing=new Set();
  for(const item of chosen){
    if(item.done)continue;
    for(const prev of ongoing){
      if(Math.max(prev.end,prev.start+60000)<=item.start){ongoing.delete(prev);continue}
      if(item.lane&&prev.lane===item.lane&&item.step!==prev.step&&prev.run.id===item.run.id)continue;
      conflict.add(item);conflict.add(prev)
    }
    ongoing.add(item);
  }
  return `<div class="between page-title"><h1>统一日历</h1><button class="btn" data-lab="cal">${icon('cal')}订阅 iCal</button></div>
   <div class="row filters">${projectPicker()}<select id="cal-run" aria-label="选择实验">${options([['','全部实验'],...list.map(x=>[x.id,x.name])],calendarRun)}</select>
   <select id="show" aria-label="任务状态">${options([['todo','待完成'],['done','已处理'],['all','全部任务']],show)}</select></div>
   <section class="dash-box panel"><div class="between">
   <div class="row cal-controls">${btn('prev','‹','','btn','aria-label="上一页"')}<b aria-live="polite">${mode==='month'?date(cursor).slice(0,7):days===7?label(start)+' – '+label(start+6*day):label(cursor)}</b>${btn('next','›','','btn','aria-label="下一页"')}</div>
   <div class="row cal-mode">${btn('today','今天','','action')}
    <div class="segments" role="group" aria-label="日历视图">${[['timeline','时间轴'],['month','月'],['week','周'],['day','日']].map(([key,title])=>
      btn(key,title,'','segment',`aria-pressed="${mode===key}"`)).join('')}</div></div></div>
   ${['day','timeline'].includes(mode)?'':`<div class="cal-grid">${[...'一二三四五六日'].map(x=>'<small>周'+x+'</small>').join('')}${grid}</div>`}
   </section>
   <section class="panel dash-box top">${head(mode==='timeline'?'七日时间轴':mode==='week'?'本周安排':label(cursor)+' 安排',`<small class="sub">北京时间 · ${chosen.length} 项</small>`)}
   ${conflict.size?`<p class="amber">${conflict.size} 项时间重叠，已标注</p>`:''}
   ${mode==='timeline'&&chosen.length?timeline(chosen,conflict,start):chosen.map(i=>`<div class="${conflict.has(i)?'overlap':''}">${entry(i)}</div>`).join('')||empty('当前范围没有符合条件的任务')}</section>`
}
const execution=executionUI({$,btn,options,link,run,entry,head,empty,clocks,showForm,mutate,refresh,toast,now,date,time,label,render});
function render(){
  if(!loaded)return;
  if(page()==='data')return dataCenter.mount(board,runs);
  if($('overdue'))expanded=$('overdue').open;
  const focused=board.contains(document.activeElement)?document.activeElement:null;
  board.innerHTML=page()==='execute'?execution.page(live()):page()==='calendar'?calendar():page()==='runs'?catalog():today();
  // Restore the same control after data refreshes, without moving focus out of a dialog.
  if(!focused)return;
  const match=focused.id?$(focused.id):Array.from(board.querySelectorAll('button,a')).find(el=>
    el.tagName===focused.tagName&&el.getAttribute('href')===focused.getAttribute('href')&&
    JSON.stringify(el.dataset)===JSON.stringify(focused.dataset)&&
    (el.dataset.do||el.dataset.tc||el.dataset.lab||el.getAttribute('href')));
  (match||board.querySelector('.segments [aria-pressed=true]')||$('dashboard')).focus({preventScroll:true})
}
function showForm(title,content,submit,button='保存'){
  dialog.innerHTML=`<form class="stack"><div class="between"><h2 id="run-title">${title}</h2>${btn('close','','x','btn only','aria-label="关闭"')}</div>
    ${content}<p role="alert" id="run-error" class="bad"></p>
    ${submit?`<div class="row end form-actions">${btn('close','取消')}<button class="btn primary" type="submit">${button}</button></div>`:''}</form>`;
  dialog.querySelector('form').onsubmit=async e=>{
    e.preventDefault();if(!submit||busy)return;
    const data=Object.fromEntries(new FormData(e.target));
    await submit(data);
  };
  if(!dialog.open)dialog.showModal();
  dialog.scrollTop=0;
}
function newFlow(){
  const list=active();
  const editor=id=>'/editor.html?experiment='+encodeURIComponent(id)+'&newFlow=1';
  if(list.length===1)return location.assign(editor(list[0].id));
  if(!list.length)return showForm('新建流程','<p>当前项目没有进行中的实验。请先添加实验，或切换项目。</p>'+btn('new','添加实验','plus','btn primary'));
  showForm('选择实验',`<div class="flow-targets">${list.map(x=>`
    <a href="${safe(editor(x.id))}">
      <span><strong>${safe(x.name)}</strong><small>${safe([x.project,x.record].filter(Boolean).join(' · '))}</small></span>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>
    </a>`).join('')}</div>`);
}
function edit(x,copy=false){
  const create=!x||copy;
  const text=(key,title,value,max,extra='')=>`<label class="field">${title}<input name="${key}" maxlength="${max}" value="${safe(value)}" ${extra}></label>`;
  const library=x?[]:runs.filter(r=>!r.deleted).flatMap(r=>r.library.map((title,i)=>({
    label:title+' · '+r.name,source:r.id,sourceVersion:r.libraryVersion,template:i
  })));
  const plan=date(now())+'T'+time(now());
  const name=copy?(x.name.slice(0,55)+' · 副本'):x?.name||'';
  const extras=`<div class="dash-pair">${text('assignee','负责人',x?.assignee??labAccount.username,32)}${text('tag','标签',x?.tag||'',32)}</div>
     <div class="row colors" role="group" aria-label="实验颜色"><span>实验颜色</span> ${colors.map((c,i)=>`<label class="swatch" style="--run:${c}"><input type="radio" name="color" value="${c}" aria-label="${['松绿','蓝色','琥珀','紫红','草绿','砖红'][i]}" ${c===(x?.color||colors[runs.length%colors.length])?'checked':''}><span></span></label>`).join('')}</div>`;
  const mode=`<div class="run-mode" role="radiogroup" aria-label="创建方式">
      <label><input type="radio" name="flowMode" value="template" ${library.length?'checked':''}><span>从模板新建</span></label>
      <label><input type="radio" name="flowMode" value="blank" ${library.length?'':'checked'}><span>新增流程</span></label>
    </div>
    <label class="field" data-template-select>选择模板<select name="template" required>${options(library.map((v,i)=>[String(i),v.label]),'0')}</select></label>
    <p class="sub" data-template-hint>还没有模板。切换到「新增流程」，编辑后即可保存为模板。</p>
    <p class="sub" data-blank-hint>创建后直接进入空白编辑器，流程可保存为模板。</p>`;
  showForm(copy?'复制实验':create?'添加实验':'编辑实验',(!x?mode:'')+
    text('name','实验名称',name,60,'required placeholder="输入实验名称"')+
    text('project','所属项目',x?.project||project||'默认项目',40,'required list="projects" placeholder="选择已有项目或输入新名称"')+
    `<datalist id="projects">${projects().map(p=>`<option value="${safe(p)}"></option>`).join('')}</datalist>
     ${create?`<label class="field">计划时间（北京时间）<input type="datetime-local" name="plan" required value="${plan}" min="2020-01-01T00:00" max="2099-12-31T23:59"></label>`:''}
     ${!x?`<details class="run-extras"><summary>更多设置<span>负责人、标签、颜色</span></summary><div class="stack">${extras}</div></details>`:extras}
     ${copy?'<p class="sub">复制分组和流程，重新开始记录。原实验的日志、样品和计时器保留在原处。</p>':''}
     ${create?'<p class="sub" data-plan-hint>计划时间为 T0，固定日期的步骤保留原日期。</p>':''}`,
    data=>{
      if(copy){data.source=x.id;data.sourceVersion=x.draftVersion}
      if(!x){
        if(data.flowMode==='blank')data.blankDraft=true;
        else{
          const selected=library[data.template];
          if(!selected)return;
          data.source=selected.source;data.sourceVersion=selected.sourceVersion;data.template=selected.template;
        }
        delete data.flowMode;
      }
      return mutate({...data,action:create?'create':'edit',...create?{}:{id:x.id,version:x.version}},create?'实验已创建':'实验已更新',create);
    },create?'创建实验':'保存');
  if(x)return;
  const form=dialog.querySelector('form');
  function updateMode(){
    const blank=form.elements.flowMode.value==='blank';
    form.querySelector('[data-template-select]').hidden=form.elements.template.disabled=blank||!library.length;
    form.querySelector('[data-template-hint]').hidden=blank||!!library.length;
    form.querySelector('[data-blank-hint]').hidden=!blank;
    form.querySelector('[data-plan-hint]').hidden=blank||!library.length;
    const submit=form.querySelector('[type=submit]');
    submit.disabled=busy||(!blank&&!library.length);
    submit.textContent=blank?'创建并编辑流程':'从模板创建';
  }
  form.querySelector('.run-mode').addEventListener('change',updateMode);
  updateMode();
}
function manage(x){
  const button=(a,t)=>btn(a,t,'',a==='trash'?'btn danger':'btn',`data-id="${x.id}"`);
  showForm(safe(x.name),x.deleted?button('restore','恢复实验'):`
    <p class="sub">${safe(x.project)} · ${states[x.state]}</p>
    <div class="dash-pair">${button('edit','编辑信息')}${button('copy','复制实验')}
    ${x.state==='active'?button('paused','暂停实验'):button('active','恢复进行')}
    ${['active','paused'].includes(x.state)?button('finished','结束实验'):''}
    ${x.state==='archived'?'':button('archived','归档')}
    ${button('trash','移入回收站')}</div>
    ${button('records','历史版本')}
    ${x.state==='active'?`<a class="btn" href="/?run=${x.id}#execute">执行实验</a>`:''}
    <a href="${link(x)}" class="btn">打开实验</a>`);
}
function note(selected){
  const list=(page()==='execute'?live():active()).filter(x=>x.record&&x.position!==11&&!x.guidePaused);
  if(!list.length)return showForm('快速记录','<p>请先创建实验或打开初始实验完成批次设置。</p>'+btn('new','添加实验','plus','btn primary'));
  showForm('快速记录',`<label class="field">写入实验<select name="id">${options(list.map(x=>[x.id,x.project+' / '+x.name]),selected||'')}</select></label>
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
async function mutate(body,message,create=false){
  if(busy)return;
  busy=true;
  const submit=dialog.querySelector('[type=submit]');if(submit)submit.disabled=true;
  try{
    const r=await labFetch('/api/experiments',{method:'POST',headers:{'X-Lab-Action':'experiments','Content-Type':'application/json'},body:JSON.stringify(body)});
    if(r.status===413)throw Error('单次提交超过 256 KiB，请减少表格内容。');
    const result=await r.json();
    if(!r.ok){
      if(r.status===409)await refresh(true);
      throw Error(result.error||'未能保存实验');
    }
    dialog.close();
    if(create&&body.blankDraft){
      location.assign('/editor.html?experiment='+encodeURIComponent(result.id));
      return;
    }
    if(create||body.action==='restore'||body.action==='edit'){
      project='';calendarRun='';query='';filter='all';location.hash='runs';
    }
    toast(message);
    etag='';await refresh(true);window.dispatchEvent(new Event('experiment-updated'));
  }catch(e){if(dialog.open)$('run-error').textContent=e.message;else toast(e.message)}
  finally{busy=false;if(submit)submit.disabled=false}
}
function move(direction){
  if(mode==='month'){
    const d=new Date(cursor+bj);d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+direction);cursor=d.getTime()-bj;
  }else cursor+=day*direction*(mode==='day'?1:7);
}
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-do]');if(!b||busy)return;
  const {do:a,id,key,date:stamp}=b.dataset,x=run(id);
  if(a==='close'){if(!execution.dirty()||confirm('放弃尚未保存的执行记录？'))dialog.close();return}
  if(a==='retry')return refresh(true);
  if(!loaded)return;
  if(id&&(!x||x.deleted&&!['restore','manage'].includes(a))){toast('该实验已变更，请刷新后再试');return}
  if(a==='resetFilters'){project=query=calendarRun='';filter='all';render();$('query').focus();return}
  if(a==='new')return edit();
  if(a==='newFlow')return newFlow();
  if(a==='note')return note(id);
  if(['awake','fill','taskHistory','records','revertRecord'].includes(a))return execution.action(a,x,key,b);
  if(a==='manage')return manage(x);
  if(a==='edit'||a==='copy')return edit(x,a==='copy');
  if(Object.hasOwn(messages,a)){
    const [title,text]=messages[a];
    const reason=a==='active'&&['finished','archived'].includes(x.state)?'<label class="field">恢复原因<textarea name="reason" maxlength="500" required></textarea></label>':'';
    return showForm(title,`<b>${safe(x.name)}</b><p>${text}</p>${reason}`,data=>mutate({action:a,id,version:x.version,...data},'实验状态已更新'),title);
  }
  if(a==='mark'){
    const item=x.items?.find(i=>i.key===key);if(!item)return refresh(true);
    return mutate({action:a,id,key,version:x.version,draftVersion:x.draftVersion,done:!item.done},item.done?'已撤销完成':'任务已完成');
  }
  if(a==='prev'||a==='next')move(a==='next'?1:-1);
  if(a==='today')cursor=midnight(now());
  if(a==='select'||stamp)cursor=Number(stamp);
  if(['timeline','month','week','day'].includes(a))mode=a;
  if(a==='select'&&mode==='week')mode='day';
  if(a==='day'&&stamp){calendarRun='';show='todo';location.hash='calendar';return}
  render()
});
board.addEventListener('change',e=>{
  const value=e.target.value;
  switch(e.target.id){
    case 'project':project=value;calendarRun='';break;
    case 'state':filter=value;break;
    case 'cal-run':calendarRun=value;break;
    case 'show':show=value;break;
    default:return;
  }
  render()
});
board.addEventListener('input',e=>{
  if(e.target.id!=='query')return;
  query=e.target.value;
  const tmp=document.createElement('div');tmp.innerHTML=catalog();
  $('run-list').replaceWith(tmp.querySelector('#run-list'))
});
let pending=false;
async function refresh(force=false){
  if(syncing){pending=pending||force;return}
  if(!force&&(dialog.open||document.hidden||busy||document.activeElement?.matches('input,textarea,select')))return;
  syncing=true;
  const ctrl=new AbortController(),timeout=setTimeout(()=>ctrl.abort(),16000);
  try{
    const r=await labFetch('/api/experiments',{cache:'no-store',signal:ctrl.signal,headers:etag?{'If-None-Match':etag}:{}});
    $('sync-error').hidden=true;
    if(r.status===304){
      if(['today','execute','calendar'].includes(page())&&document.activeElement===document.body)render();
      return
    }
    const data=await r.json();
    if(!r.ok)throw Error(data.error);
    if(!loaded)cursor=midnight(data.now);
    offset=data.now-Date.now();runs=data.runs;loaded=true;etag=r.headers.get('etag');
    if(project&&!projects().includes(project))project='';
    if(!active().some(x=>x.id===calendarRun))calendarRun='';
    render()
  }catch{
    $('sync-error').hidden=false;
    $('sync-error').innerHTML='工作台暂时无法同步，请检查网络。<a class="btn" href="/offline.html">打开离线记录</a> '+btn('retry','重试','','action');
    if(!loaded)board.innerHTML='';
  }finally{clearTimeout(timeout);syncing=false;if(pending){pending=false;refresh(true)}}
}
addEventListener('hashchange',()=>{
  highlight();render();
  if(!dialog.open)$('dashboard').focus({preventScroll:true});
  window.scrollTo(0,0)
});
addEventListener('focus',()=>refresh());
addEventListener('timers-changed',()=>{if($('dash-clocks'))$('dash-clocks').innerHTML=clocks($('exec-run')?.value);refresh()});
document.addEventListener('visibilitychange',()=>refresh());
setInterval(()=>refresh(),15000);
if(['guide','log','samples'].includes(location.hash.slice(1)))location.replace('/index.html'+location.search+location.hash);
navigation();refresh(true);
})();
