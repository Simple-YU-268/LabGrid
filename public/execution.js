'use strict';
function executionUI({$,btn,options,link,run,entry,head,empty,clocks,showForm,mutate,refresh,toast,now,date,time,label,render,nameOf}){
 const dialog=$('run-form');
 const fingerprint=()=>JSON.stringify([...new FormData(dialog.querySelector('form'))]);
 let initial='';
 const dirty=()=>dialog.open&&!!dialog.querySelector('#delay-wrap,#reading-value')&&initial!==fingerprint();
 dialog.addEventListener('cancel',e=>{if(dirty()&&!confirm('放弃尚未保存的执行记录？'))e.preventDefault()});
 addEventListener('beforeunload',e=>{if(dirty()){e.preventDefault();e.returnValue=''}});
 const statuses={done:'已完成',skip:'已跳过',open:'待完成',active:'恢复进行',paused:'暂停',finished:'结束',archived:'归档'};
 const stamp=t=>date(t)+' '+time(t);
 const when=t=>date(t)+'T'+time(t);
 const ref=(x,i)=>`data-id="${x.id}" data-key="${safe(i.key)}"`;
 const canShift=i=>i?.step&&!i.done&&!i.fixed;
 const undo=x=>x.canUndoShift?btn('undoShift','撤销上次调期','reset','action',`data-id="${x.id}"`):'';
 const identity=x=>x.project+' / '+nameOf(x);
 let selected='',scope='',reminderRun='',view='todo',wake=null,requested=false;
 const awake=()=>wake&&!wake.released;
 async function keepScreen(on){
  requested=on;
  try{
   if(!on)await wake?.release();
   else if(!awake())wake=await navigator.wakeLock.request('screen');
  }catch{requested=false;toast('当前环境无法保持屏幕常亮')}
  render()
 }
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&requested)keepScreen(true)});
 addEventListener('hashchange',()=>{if(location.hash!=='#execute'&&requested)keepScreen(false)});
 function page(list,{project='',picker='',runId}={}){
  // A reminder targets a specific experiment, even when it changes project.
  // A refresh may remove a selected run, but must never choose its neighbour.
  if(reminderRun||runId!==undefined||project!==scope){
   selected=reminderRun||runId||'';
   if(!reminderRun)view='todo';
   reminderRun='';
   scope=project
  }
  const runs=list.filter(x=>!selected||selected===x.id);
  const missing=!!selected&&!runs.length;
  const choices=[['',project?'本项目进行中实验':'全部进行中实验'],...list.map(x=>[x.id,project?nameOf(x):identity(x)])];
  const steps=runs.flatMap(run=>run.items.filter(i=>i.step).map(i=>({...i,run}))).sort((a,b)=>a.start-b.start);
  const pending=steps.filter(i=>!i.done),focus=pending[0];
  const decisions=steps.filter(i=>i.done&&i.needsDecision);
  const decisionLink=i=>'/editor.html?experiment='+encodeURIComponent(i.run.id)+'&decision='+encodeURIComponent(i.step);
  const items=steps.filter(i=>view==='all'||(view==='todo'?!i.done&&i!==focus:view==='flag'?i.flagged:i.done));
  const guides=runs.filter(x=>x.record&&x.position!==11&&!x.guidePaused);
  const controls=`<div class="between page-title"><h1>执行工作台</h1><div class="row"><a class="btn" href="/field.html">${icon('save')}离线记录</a>
   ${navigator.wakeLock?btn('awake',awake()?'关闭常亮':'保持常亮','',awake()?'btn primary':'btn',`aria-pressed="${!!awake()}"`):''}</div></div>
   <div class="between filters exec-filters">${picker}
    <select id="exec-run" aria-label="切换实验" ${list.length?'':'disabled'}>
     ${missing?'<option selected disabled>原实验不可用</option>':''}${options(choices,selected)}</select>
    <div class="row">${selected&&!missing?btn('records','历史版本','book','btn',`data-id="${selected}"`):''}<a class="action" href="/#calendar">统一时间轴 ›</a></div></div>`;
  if(!runs.length)return controls+`<div class="panel dash-box stack">
   <p role="status">${missing?'原实验已移出当前范围或不再进行中。':project?'本项目暂无进行中的实验。':'暂无进行中的实验。'}</p>
   ${list.length?'<p class="sub">请在上方切换实验。</p>':`<div class="row">${btn('new','新建实验','plus','btn primary')}</div>`}</div>`;
  const queue=decisions.length?`<section class="panel dash-box exec-decide"><h2>待判定 · ${decisions.length} 项</h2>
   ${decisions.map(i=>`<a href="${decisionLink(i)}"><span>${safe(i.title)}<small>${safe(identity(i.run))} · 已有记录</small></span><b>判定 ›</b></a>`).join('')}</section>`:'';
  const context=focus&&[identity(focus.run),focus.fieldCount&&focus.fieldCount+' 个字段',focus.equipment,
   focus.presence==='none'?'无需到场':focus.presence==='edges'?'起止到场':'',
   focus.deferred&&'已延期',focus.flagged&&'异常'].filter(Boolean).join(' · ');
  const hero=focus?`<div class="exec-focus"><div class="between"><span>${LabCalendar.late(focus,now())?'<span class="late-word">已逾期</span>':focus.start<=now()?'当前待办':'接下来'} · ${date(focus.start)===date(now())?'今天 '+time(focus.start):stamp(focus.start)}</span><span>${steps.length-pending.length} / ${steps.length} 已处理</span></div>
   <h2>${safe(focus.title)}</h2><p>${safe(context)}</p>
   <div class="exec-actions">${btn('fill','填写记录','note','btn primary',ref(focus.run,focus))}
    ${focus.needsDecision?`<a class="btn" href="/editor.html?experiment=${focus.run.id}&decision=${focus.step}">条件判定</a>`:!focus.fieldCount?btn('mark','直接完成','tick','btn',ref(focus.run,focus)):''}
    ${canShift(focus)?btn('shift','延期','cal','action shift-time',ref(focus.run,focus)):''}
    <button class="action" data-tc="new" data-experiment="${focus.run.id}">${icon('clock')}计时</button></div>
   </div>`:
    decisions.length?'':`<div class="panel dash-box"><h2>${steps.length?'当前步骤均已处理':'还没有流程步骤'}</h2>${runs.length===1&&runs[0].hasSamples&&steps.length?`<a class="btn tint" href="/?run=${runs[0].id}#data">${icon('chart')} 数据与图表</a>`:'<p class="sub">打开实验流程设置排期或继续批次引导。</p>'}</div>`;
  return controls+`<div class="dash-columns"><div class="stack">${queue}${hero}
   <section class="panel dash-box">${head(view==='todo'&&focus?'后续任务':'流程任务',`<select id="exec-filter" aria-label="执行筛选">${options([['todo','待完成'],['done','已处理'],['flag','有异常'],['all','全部']],view)}</select>`)}
   ${items.map(entry).join('')||empty(view==='todo'?'暂无其他待办':'暂无匹配的任务')}</section></div>
   <aside class="stack"><section class="panel dash-box" id="dash-clocks">${clocks(selected)}</section>
   <section class="panel dash-box">${head('实验入口',guides.length?btn('note','快速日志','plus','action',selected?`data-id="${selected}"`:''):'')}
    ${runs.map(x=>`<div class="exec-links"><b>${safe(project?nameOf(x):identity(x))}</b>
     ${x.timing?.timed?`<p class="sub">已记 ${x.timing.timed} 轮 · 用时 ${x.timing.actualMinutes} 分钟 · ${x.timing.delayed} 轮晚于原计划开始</p>`:''}
     <div class="row"><a href="/editor.html?experiment=${x.id}">编辑流程</a><a href="/?run=${x.id}#data">数据与图表</a>
     ${btn('copy','再做一次','','action',`data-id="${x.id}"`)}${undo(x)}
     ${btn('manage','更多','more','action',`aria-haspopup="dialog" data-id="${x.id}"`)}</div></div>`).join('')}</section>
   </aside></div>`
 }
 $('board').addEventListener('change',e=>{
  if(e.target.id==='exec-run')selected=e.target.value;
  else if(e.target.id==='exec-filter')view=e.target.value;
  else return;
  render()
 });
 const {control,readAnswers,bind}=recordInputs({$,btn,options,dialog,now,when});
 function form(x,i,data,notice=''){
  const {fields,planned,history,details}=data,prior=history[0];
  const inlineDelay=!i.fixed&&!x.items.some(t=>t.timing==='strict');
  const changed=prior&&JSON.stringify(prior.fields)!==JSON.stringify(fields);
  const unitChanges=[];
  const prefill=f=>{
   const old=prior?.fields.find(a=>a.id===f.id&&a.type===f.type);
   if(f.type==='samples'){
    if(!old)return data.roster;
    if(old.unit!==f.unit){
     unitChanges.push(safe(f.label)+' 单位已变更，原读数留在历史版本');
     return prior.values[f.id]?.map(r=>({...r,value:'',observed:''}))
    }
   }
   if(old&&f.type==='number'&&f.unit!==old.unit){
    if(prior.values[f.id]!=null&&prior.values[f.id]!=='')
     unitChanges.push(safe(f.label)+' 原记录 '+safe(prior.values[f.id])+' '+safe(old.unit||'（无单位）')+'，现用 '+safe(f.unit||'（无单位）'));
    return
   }
   if(old&&JSON.stringify(old.options)===JSON.stringify(f.options)&&Object.hasOwn(prior.values,f.id))return prior.values[f.id]
  };
  const inputs=fields.map((f,n)=>control(f,prefill(f),n)).join('');
  showForm(safe(i.title),`<div><div class="between"><span class="sub">${safe(identity(x))} · ${stamp(i.start)} 北京时间</span>
   ${canShift(i)?btn('shift','调整排期','cal','action',ref(x,i)):''}</div>${details?`<p class="sub">${safe(details)}</p>`:''}</div>
   ${notice}
   ${changed?'<p class="amber">表单有变更，仅带入兼容字段。原值保留在历史版本中。</p>':''}
   ${fields.some(f=>f.required)?'<small>* 完成时必填，可先保存草稿。</small>':''}
   ${unitChanges.length?`<div class="notice warn" role="alert">${unitChanges.join('<br>')}。请核对后重新填写。</div>`:''}
   ${inputs}
   <button id="exec-files" type="button" class="btn">${icon('up')} 本轮图片与附件</button>
   <label class="field">现场备注<textarea data-formula name="note" maxlength="2000" rows="2">${safe(prior?.note)}</textarea></label>
   <label class="flex"><input type="checkbox" name="flagged" ${i.flagged?'checked':''}>标记异常</label>
   <label class="field">任务处理<select name="status">${options([['done','完成'],['open',inlineDelay?'待完成 · 暂存或延期':'待完成 · 暂存'],['skip','跳过']],i.done?i.status:'done')}</select></label>
   <details id="actual-time">
    <summary>实际起止 <span class="sub">${prior?.actualStart?safe(prior.actualStart.slice(5).replace('T',' '))+' 起':'选填'}</span></summary>
    <div class="dash-pair">
     <label class="field">实际开始<input type="datetime-local" name="actualStart" value="${safe(prior?.actualStart)}"></label>
     <label class="field">实际结束<input type="datetime-local" name="actualEnd" value="${safe(prior?.actualEnd)}"></label>
    </div>
    <small class="sub">北京时间 · 原计划 ${stamp(i.planned??planned)}${i.effective&&i.effective!==(i.planned??planned)?' · 调整后 '+stamp(i.effective):''}。两项都留空时不统计耗时。</small>
   </details>
   <label class="field" id="delay-wrap">本轮延期至<input type="datetime-local" name="delay" value="${i.deferred?when(i.start):''}"><small>原定 ${stamp(planned)}，留空恢复原计划。后续步骤不移动。</small></label>
   <label class="field" id="reason-wrap">跳过或更正原因<textarea name="reason" maxlength="500"></textarea></label>
   ${i.revision?btn('taskHistory','查看已保存版本 ('+i.revision+')','book','action',ref(x,i)):''}`,data=>{
    const answers=readAnswers(fields,data);if(!answers)return;
    if(data.status==='done'&&(data.actualStart||data.actualEnd)&&
      (!data.actualStart||!data.actualEnd||data.actualStart>=data.actualEnd)){
     $('actual-time').open=true;
     $('run-error').textContent='请同时填写实际起止时间，结束时间须晚于开始。';
     form.elements[data.actualStart?'actualEnd':'actualStart'].focus();return
    }
    return mutate({id:x.id,action:'record',key:i.key,base:i.revision,version:x.version,draftVersion:x.draftVersion,
      values:answers,status:data.status,flagged:!!data.flagged,note:data.note,reason:data.reason,
      ...(data.status==='done'&&(data.actualStart||data.actualEnd||prior?.actualStart)?
       {actualStart:data.actualStart,actualEnd:data.actualEnd}:{}),
      ...(data.status==='open'&&inlineDelay?{defer:data.delay||null}:{})},'已保存执行记录');
   },'保存记录');
  const form=dialog.querySelector('form'),status=form.elements.status;
  function update(){
   $('actual-time').hidden=status.value!=='done';
   form.elements.actualStart.disabled=form.elements.actualEnd.disabled=status.value!=='done';
   $('delay-wrap').hidden=!inlineDelay||status.value!=='open';
   $('reason-wrap').hidden=!(i.done||status.value==='skip');
   form.elements.reason.required=!$('reason-wrap').hidden;
  }
  $('exec-files').onclick=()=>LabFiles.inline(x,i);
  status.onchange=update;update();initial=fingerprint();
  bind(form,fields);
  if(!changed&&!i.done)form.querySelector('input[name=answer0],textarea[name=answer0],select[name=answer0]')?.focus({preventScroll:true});
 }
 function detailsOf(r){
  const lines=(r.fields||[]).map(f=>{
   const v=Object.hasOwn(r.values,f.id)?r.values[f.id]:null;
   if(f.type==='samples')return `<div>${safe(f.label)}${v?.length?safe(sampleText(v,f.unit)):'　—'}</div>`;
   const formatted=f.type==='table'&&v?f.options.join(' | ')+'\n'+v.map(row=>row.join(' | ')).join('\n'):
    Array.isArray(v)?v.join('、'):v===true?'已勾选':v===false?'未勾选':v;
   return `<div>${safe(f.label)}　${safe(formatted||'—')} ${safe(f.unit)}</div>`
  });
  return `<div class="exec-values">${lines.join('')}${r.actualStart?'<p>实际　'+safe(r.actualStart.replace('T',' '))+' – '+safe(r.actualEnd.replace('T',' '))+'</p>':''}${r.note?'<p>备注　'+safe(r.note)+'</p>':''}${r.reason?'<p>原因　'+safe(r.reason)+'</p>':''}${r.deferred?'延期至 '+stamp(r.deferred):''}</div>`
 }
 function history(x,key,data,notice=''){
  const i=x.items.find(i=>i.key===key);
  const current=key&&data.history[0]?.version===i?.revision?data.history[0]:null;
  const changes=r=>{
   if(!current||r===current)return '';
   const changes=[];
   if(r.status!==current.status)changes.push('完成状态');
   if(r.note!==current.note)changes.push('备注');
   if(r.flagged!==current.flagged)changes.push('异常标记');
   if(r.actualStart!==current.actualStart||r.actualEnd!==current.actualEnd)changes.push('实际起止');
   if(r.deferred!==current.deferred)changes.push('延期');
   for(const [id,name] of new Map([...r.fields,...current.fields].map(f=>[f.id,f.label]))){
    if(JSON.stringify(r.values[id])!==JSON.stringify(current.values[id]))changes.push(name)
   }
   return `<p class="sub">与当前版相比 · ${safe(changes.join('、')||'填写内容相同')}</p>`
  };
  const list=data.history.map(r=>`<article class="exec-version">
   <div class="between"><strong>${safe(r.title)}${r.task?' · v'+r.version:''}</strong>
    <span class="tag">${statuses[r.status]}${r.flagged?' · 异常':''}</span></div>
   <small>${stamp(r.stamp)} · ${safe(r.actor)}${r.captured?' · 离线记录 '+stamp(r.captured):''}${r.draftVersion?' · 流程 v'+r.draftVersion:''}</small>
   ${detailsOf(r)}${changes(r)}
   ${!key&&r.task?btn('taskHistory','查看该任务的所有版本','','action',ref(x,{key:r.task})):''}
   ${i&&r.version<i.revision&&x.state==='active'?btn('revertRecord','恢复 v'+r.version,'','action',ref(x,i)+` data-version="${data.version}" data-target="${r.version}"`):''}
   </article>`).join('');
  showForm('历史版本',`${notice}<p class="sub">${safe(identity(x))} · 北京时间<br>恢复为新版本，保留已有记录。已移除的步骤可查看原始记录。</p>
   ${key?btn('records','全部执行历史','','action',`data-id="${x.id}"`):`<a class="btn" href="/editor.html?experiment=${x.id}&versions=1">流程、模板和批次版本</a>`}
   ${list||empty('暂无执行历史')}
   ${data.more?btn(key?'taskHistory':'records','更早的版本','','btn',`data-id="${x.id}" data-key="${safe(key)}" data-before="${data.history.at(-1).id}"`):''}`)
 }
 const shiftRef=x=>({id:x.id,version:x.version,draftVersion:x.draftVersion});
 function shift(x,i){
  const defaults=[15,30,60],modes=[['single','仅本轮'],['follow','顺延后续'],['avoid','避开冲突']];
  const base={...shiftRef(x),key:i.key};
  let serial=0,ready,timer,controller;
  showForm('调整排期',`<section class="shift-panel">
   <div><strong>${safe(i.title)}</strong><p class="sub">${safe(identity(x))} · 原定 ${stamp(i.start)}</p></div>
   <label class="field">延期至 · 北京时间<input id="shift-start" type="datetime-local" required min="${when(i.start+60000)}" value="${when(i.start+1800000)}"></label>
   <div class="shift-add" role="group" aria-label="相对原定时间推迟">
    ${defaults.map(n=>`<button type="button" data-add="${n}">+${n} 分钟</button>`).join('')}
   </div>
   <div class="shift-modes" role="group" aria-label="调整范围">
    ${modes.map(([mode,label])=>`<button type="button" data-shift="${mode}" aria-pressed="${mode==='single'}">${label}</button>`).join('')}
   </div>
   <p class="sub" id="shift-hint"></p>
   <div id="shift-preview" aria-live="polite" aria-atomic="true"></div>
  </section>`,async()=>{
   if(!ready||ready.start!==requested()||ready.mode!==mode())return;
   const body=ready;
   ready=null;
   panel.inert=true;
   try{await mutate({...base,...body,action:'applyShift'},'排期已更新，可在实验入口撤销')}
   finally{
    panel.inert=false;
    // A conflict may have refreshed the run. Never reuse a rejected preview.
    if(dialog.open&&panel.isConnected){
     submit.disabled=true;
     if(run(x.id)?.version!==x.version||run(x.id)?.draftVersion!==x.draftVersion)panel.inert=true;
     else preview.innerHTML='<button class="action" type="button" data-retry>重新预览</button>'
    }
   }
  },'应用调整');
  const input=$('shift-start'),panel=input.closest('.shift-panel'),preview=$('shift-preview'),error=$('run-error');
  const submit=dialog.querySelector('[type=submit]');
  const mode=()=>panel.querySelector('[data-shift][aria-pressed=true]').dataset.shift;
  const requested=()=>Date.parse(input.value+':00+08:00');
  const current=n=>n===serial&&dialog.open&&panel.isConnected;
  const short=t=>date(t)===date(i.start)?time(t):stamp(t);
  const changeRow=c=>`<li><strong>${safe(c.title)}</strong>
   <span><span class="sub">${short(c.from)}</span> → <b>${short(c.to)}</b> – ${date(c.end)===date(c.to)?time(c.end):stamp(c.end)}</span></li>`;
  async function load(n,start,scope){
   if(!current(n))return;
   const pending=new AbortController();
   controller=pending;
   const timeout=setTimeout(()=>pending.abort(),15000);
   try{
    const r=await labFetch('/api/experiments',{method:'POST',headers:{'X-Lab-Action':'experiments','Content-Type':'application/json'},
     body:JSON.stringify({...base,action:'previewShift',start,mode:scope}),signal:pending.signal});
    const data=await r.json();
    if(!current(n))return;
    if(!r.ok){
     if(r.status===409){refresh(true);throw Error('日程有更新，请关闭后重新打开。')}
     throw Error(data.error||'未能预览，请重试。')
    }
    const {changes,warnings,notices=[],blocked,token,alertCount}=data;
    const alerts=Number.isInteger(alertCount)?' · '+alertCount+' 次提醒':'';
    preview.innerHTML=`${warnings.length?`<div class="shift-warnings">${warnings.map(w=>`<p>${safe(w)}</p>`).join('')}</div>`:''}
     ${notices.length?`<div class="shift-warnings shift-notices">${notices.map(w=>`<p>${safe(w)}</p>`).join('')}</div>`:''}
     <strong>${changes.length} 项变动${alerts}</strong>
     <ul>${changes.slice(0,4).map(changeRow).join('')}</ul>
     ${changes.length>4?`<details><summary>另有 ${changes.length-4} 项</summary><ul>${changes.slice(4).map(changeRow).join('')}</ul></details>`:''}`;
    submit.textContent=blocked?'无法调整':warnings.length?'仍然调整':'应用调整';
    if(!blocked&&changes.length&&token){
     ready={mode:scope,start,token};
     submit.disabled=false
    }
   }catch(e){
    if(!current(n))return;
    error.textContent=e.name==='AbortError'?'预览超时，请重试。':e.message;
    preview.innerHTML='<button class="action" type="button" data-retry>重新预览</button>'
   }finally{clearTimeout(timeout)}
  }
  function update(wait=0){
   clearTimeout(timer);controller?.abort();
   const n=++serial,start=requested(),scope=mode();
   ready=null;submit.disabled=true;submit.textContent='应用调整';error.textContent='';
   $('shift-hint').textContent=({single:'只改这一次，其他任务保持原时刻。',follow:'只顺延有依赖的待办，保留固定预约。',avoid:'避开其他任务和固定预约，必要时将本轮再推迟。'})[scope];
   for(const button of panel.querySelectorAll('[data-add]'))button.setAttribute('aria-pressed',String(start===i.start+Number(button.dataset.add)*60000));
   if(!input.validity.valid||!Number.isFinite(start)||start<=i.start){preview.textContent='请选择晚于原定时间的时刻。';return}
   preview.textContent='正在核对日程…';
   timer=setTimeout(()=>load(n,start,scope),wait)
  }
  panel.onclick=e=>{
   const button=e.target.closest('button');
   if(!button)return;
   if(button.hasAttribute('data-add'))input.value=when(i.start+Number(button.dataset.add)*60000);
   if(button.hasAttribute('data-shift')){
    const previous=panel.querySelector('[data-shift][aria-pressed=true]');
    for(const b of panel.querySelectorAll('[data-shift]'))b.setAttribute('aria-pressed',String(b===button));
    LabMotion.segment(previous,button)
   }
   update()
  };
  input.oninput=()=>update(180);
  dialog.addEventListener('close',()=>{serial++;clearTimeout(timer);controller?.abort()},{once:true});
  update()
 }
 // Correct only the selected value. Other fields, times and the record's
 // completion state are carried forward on the server from this exact revision.
 function correctReading(x,source,reload){
  const {id,key,rowId,fieldId,version,value:previous,label,unit,sample}=source;
  const item=x.items?.find(i=>i.step&&i.key===key);
  const refreshSource=async()=>{
   dialog.close();
   await refresh(true);
   await reload({id,key,rowId,fieldId,saved:false})
  };
  if(x.state!=='active'||item?.status!=='done'||'v'+item.revision!==version)
   return showForm('原记录已变化','<p>请刷新数据后重新选择读数。</p>',refreshSource,'刷新数据');
  showForm('更正读数',`<div>
    <p class="sub">${safe(identity(x))} · ${safe(version)}</p>
    <strong>${safe(item.title)}</strong>${sample?`<p>${safe(sample)}</p>`:''}
   </div>
   <label class="field">${safe(label)}${unit?' · '+safe(unit):''}
    <input id="reading-value" name="reading" required inputmode="decimal" maxlength="40" autocomplete="off" value="${safe(previous)}">
    <small>原读数 ${safe(previous||'—')} ${safe(unit)}</small>
   </label>
   <label class="field">更正原因<textarea name="reason" required maxlength="500" rows="2"></textarea></label>
   <button class="action" id="refresh-reading" type="button" hidden>刷新来源</button>`,data=>{
    const value=data.reading.trim(),reason=data.reason.trim();
    if(!value||value===previous||!LabData.valid(value,'number')){
     $('run-error').textContent=value===previous?'读数未更改。':'请填写有效数值。';
     $('reading-value').focus();return
    }
    if(!reason){$('run-error').textContent='请填写更正原因。';form.elements.reason.focus();return}
    return mutate({id,key,action:'record',base:item.revision,draftVersion:x.draftVersion,reason,
     correction:{rowId,fieldId,unit,previous,value}},'更正已保存','',(result,status)=>{
      if(status!==409&&status!==404)return false;
      if(!form.isConnected||!dialog.open)return true;
      $('run-error').textContent=result.error||'原记录已变化，请刷新数据。';
      $('refresh-reading').hidden=false;return true
    })
   },'保存更正');
  const form=dialog.querySelector('form'),input=$('reading-value');
  $('refresh-reading').onclick=()=>{
   if(!dirty()||confirm('放弃当前更正并重新读取数据？'))refreshSource()
  };
  initial=fingerprint();
  input.focus({preventScroll:true});input.select()
 }
 function openStep(x,item,start,unavailable){
  if(x.state==='active'){
   reminderRun=x.id;view=item.done?'done':'todo';render()
  }
  const moved=item.start!==start?`<p class="notice warn" role="status">本轮已改期，${stamp(start)} → ${stamp(item.start)}。</p>`:'';
  const notice=item.done?`<p><strong>${safe(item.title)} · ${item.status==='skip'?'已跳过':'已完成'}</strong></p>${moved}`:moved;
  return action(item.done?'taskHistory':'fill',x,item.key,null,{notice,unavailable})
 }
 async function action(a,x,key,b,reminder){
  if(a==='awake')return keepScreen(!awake());
  if(!['fill','records','taskHistory','revertRecord','shift','undoShift'].includes(a))return;
  if(a==='undoShift'){
   if(!x.canUndoShift)return refresh(true);
   return showForm('撤销上次调期',`<p>${safe(identity(x))} · 恢复最近一次调整前的日程。调整后已录入或已处理的任务保留现状。</p>`,
    ()=>mutate({...shiftRef(x),action:'undoShift'},'已撤销上次调期'),'确认撤销')
  }
  const i=x.items.find(i=>i.key===key);
  if(a==='shift'){
   if(!canShift(i)||x.state!=='active'){toast('该步骤当前无法调整，请刷新。');return}
   if(dirty()&&!confirm('调整排期将退出记录表单，未保存的内容会丢失。继续吗？'))return;
   return shift(x,i)
  }
  if(a==='revertRecord'){
   if(!i||x.version!==Number(b.dataset.version)){showForm('实验已更新','请重新打开历史版本。');return}
   const target=Number(b.dataset.target);
   return showForm('恢复 v'+target,`<p class="sub">${safe(identity(x))}</p><p>${safe(i.title)} · 将恢复记录、状态和本轮延期。</p><label class="field">恢复原因<textarea required maxlength="500" name="reason"></textarea></label>`,
    data=>mutate({id:x.id,version:x.version,draftVersion:x.draftVersion,action:'restoreRecord',key,target,reason:data.reason},'已恢复为新版本'),'确认恢复')
  }
  if(a==='taskHistory'&&dirty()&&!confirm('查看版本将退出当前表单，未保存的修改会丢失。继续吗？'))return;
  const q=new URLSearchParams({records:x.id});
  if(key)q.set('task',key);
  if(a==='fill')q.set('form','1');
  if(b?.dataset.before)q.set('before',b.dataset.before);
  showForm('正在读取…','');
  // The same dialog is reused. A delayed close event from a previous sheet
  // must neither cancel this request nor let it replace a newer form.
  const loading=dialog.querySelector('form');
  try{
   const response=await labFetch('/api/experiments?'+q);
   const data=await response.json();
   if(!dialog.open||!loading.isConnected)return;
   if(!response.ok)throw Error(data.error);
   if(data.version!==x.version||a==='fill'&&data.draftVersion!==x.draftVersion){refresh(true);throw Error('实验有更新，请关闭后重新打开。')}
   if(a==='fill')form(x,i,data,reminder?.notice);
   else history(x,key,data,reminder?.notice)
  }catch(e){
   if(!dialog.open||!loading.isConnected)return;
   if(reminder)reminder.unavailable();
   else showForm('无法读取',safe(e.message))
  }
 }
 return {page,action,dirty,openStep,correctReading}
}
