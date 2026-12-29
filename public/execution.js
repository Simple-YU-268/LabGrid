'use strict';
function executionUI({$,btn,options,link,run,entry,head,empty,clocks,showForm,mutate,refresh,toast,now,date,time,label,render}){
 const dialog=$('run-form');
 const fingerprint=()=>JSON.stringify([...new FormData(dialog.querySelector('form'))]);
 let initial='';
 const dirty=()=>dialog.open&&!!dialog.querySelector('#delay-wrap')&&initial!==fingerprint();
 dialog.addEventListener('cancel',e=>{if(dirty()&&!confirm('放弃尚未保存的执行记录？'))e.preventDefault()});
 addEventListener('beforeunload',e=>{if(dirty()){e.preventDefault();e.returnValue=''}});
 const statuses={done:'已完成',skip:'已跳过',open:'待完成',active:'恢复进行',paused:'暂停',finished:'结束',archived:'归档'};
 const stamp=t=>date(t)+' '+time(t);
 const when=t=>date(t)+'T'+time(t);
 const ref=(x,i)=>`data-id="${x.id}" data-key="${safe(i.key)}"`;
 let selected=new URLSearchParams(location.search).get('run')||'',view='todo',wake=null,requested=false;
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
 function page(list){
  if(!list.some(x=>x.id===selected))selected='';
  const runs=list.filter(x=>!selected||selected===x.id);
  const steps=runs.flatMap(run=>run.items.filter(i=>i.step).map(i=>({...i,run}))).sort((a,b)=>a.start-b.start);
  const pending=steps.filter(i=>!i.done),focus=pending[0];
  const items=steps.filter(i=>view==='all'||(view==='todo'?!i.done:view==='flag'?i.flagged:i.done));
  const guides=runs.filter(x=>x.record&&x.position!==11&&!x.guidePaused);
  const controls=`<div class="between page-title"><h1>执行工作台</h1>
   ${navigator.wakeLock?btn('awake',awake()?'关闭常亮':'保持常亮','',awake()?'btn primary':'btn'):''}</div>
   <div class="between filters"><select id="exec-run" aria-label="切换实验">${options([['','全部进行中实验'],...list.map(x=>[x.id,x.project+' / '+x.name])],selected)}</select>
    <div class="row">${selected?btn('records','历史版本','book','btn',`data-id="${selected}"`):''}<a class="action" href="/#calendar">统一时间轴 ›</a></div></div>`;
  if(!list.length)return controls+`<div class="panel dash-box">暂无进行中的实验。${btn('new','新建实验','plus','btn primary')}</div>`;
  const hero=focus?`<div class="exec-focus"><div class="between"><span>${focus.start<=now()?'当前待办':'接下来'} · ${stamp(focus.start)}</span><span>${steps.length-pending.length} / ${steps.length} 已处理</span></div>
   <h2>${safe(focus.title)}</h2><p>${safe(focus.run.name)} · ${focus.fieldCount?focus.fieldCount+' 个字段':'可快速记录'}${focus.deferred?' · 已延期':''}</p>
   <div class="row">${btn('fill','填写记录','note','btn',ref(focus.run,focus))}
    ${focus.needsDecision?`<a class="btn" href="/editor.html?experiment=${focus.run.id}&decision=${focus.step}">条件判定</a>`:!focus.fieldCount?btn('mark','完成','tick','btn',ref(focus.run,focus)):''}
    <button class="btn" data-tc="new" data-experiment="${focus.run.id}">${icon('clock')}计时</button></div>
    ${pending[1]?`<small>下一项　${label(pending[1].start)} ${time(pending[1].start)} · ${safe(pending[1].run.name)} / ${safe(pending[1].title)}</small>`:''}</div>`:
    `<div class="panel dash-box"><h2>${steps.length?'当前步骤均已处理':'还没有流程步骤'}</h2><p class="sub">打开实验流程设置排期或继续批次引导。</p></div>`;
  return controls+`<div class="dash-columns"><div class="stack">${hero}
   <section class="panel dash-box">${head('流程任务',`<select id="exec-filter" aria-label="执行筛选">${options([['todo','待完成'],['done','已处理'],['flag','有异常'],['all','全部']],view)}</select>`)}
   ${items.map(entry).join('')||empty('暂无匹配的任务')}</section></div>
   <aside class="stack"><section class="panel dash-box" id="dash-clocks">${clocks(selected)}</section>
   <section class="panel dash-box">${head('实验入口',guides.length?btn('note','快速日志','plus','action',selected?`data-id="${selected}"`:''):'')}
    ${runs.map(x=>`<div class="exec-links"><b>${safe(x.name)}</b>
     <div class="row"><a href="${link(x,'studio')}">${x.pending?'判定条件 ('+x.pending+')':'编辑流程'}</a>
     <a href="${link(x)}">批次引导</a><a href="/archive.html?experiment=${x.id}#files">附件</a><a href="/archive.html?experiment=${x.id}#report">报告</a>${btn('records','历史版本','','action',`data-id="${x.id}"`)}</div></div>`).join('')}</section>
   </aside></div>`
 }
 $('board').addEventListener('change',e=>{
  if(e.target.id==='exec-run')selected=e.target.value;
  else if(e.target.id==='exec-filter')view=e.target.value;
  else return;
  render()
 });
 function tableRow(f,row=[]){
  return `<tr>${f.options.map((h,i)=>`<td><input name="cell" aria-label="${safe(h)}" maxlength="100" value="${safe(row[i])}"></td>`).join('')}
   <td>${btn('removeRow','删除','','action')}</td></tr>`
 }
 function control(f,v,n){
  const name='answer'+n,id=`name="${name}"`,title=safe(f.label)+(f.required?' *':'');
  const wrap=control=>`<label class="field">${title}${control}</label>`;
  const value=`value="${safe(v)}"`;
  switch(f.type){
   case 'number':return wrap(`<input ${id} ${value} inputmode="decimal" maxlength="40" placeholder="${safe(f.unit)||'请输入数值'}">
    <small>${safe(f.unit)} ${f.min!==null?'最小 '+f.min:''} ${f.max!==null?'最大 '+f.max:''} ${f.precision!==null?'最多 '+f.precision+' 位小数':''}</small>`);
   case 'time':return wrap(`<input type="datetime-local" ${id} ${value}><button type="button" class="action" data-now="${name}">填入当前时间</button>`);
   case 'memo':return wrap(`<textarea data-formula ${id} maxlength="2000" rows="3">${safe(v)}</textarea>`);
   case 'choice':return wrap(`<select ${id}>${options([['','请选择'],...f.options.map(x=>[x,x])],v)}</select>`);
   case 'check':return `<label class="flex"><input type="checkbox" ${id} ${v?'checked':''}>${title}</label>`;
   case 'multi':return `<div><b>${title}</b><div class="row">${f.options.map(x=>`<label class="flex"><input type="checkbox" ${id} value="${safe(x)}" ${v?.includes(x)?'checked':''}>${safe(x)}</label>`).join('')}</div></div>`;
   case 'table':return `<div><div class="between"><b>${title}</b>${btn('addRow','添加行','plus','action',`data-row="${n}"`)}</div>
    <div class="scroll"><table class="exec-table"><thead><tr>${f.options.map(x=>`<th>${safe(x)}</th>`).join('')}<th></th></tr></thead>
    <tbody id="${name}">${(v?.length?v:[[]]).map(row=>tableRow(f,row)).join('')}</tbody></table></div></div>`;
   default:return wrap(`<input data-formula ${id} ${value} maxlength="200">`);
  }
 }
 function form(x,i,data){
  const {fields,planned,history,details}=data,prior=history[0];
  const changed=prior&&JSON.stringify(prior.fields)!==JSON.stringify(fields);
  const prefill=f=>{
   const old=prior?.fields.find(a=>a.id===f.id&&a.type===f.type);
   if(old&&JSON.stringify(old.options)===JSON.stringify(f.options)&&Object.hasOwn(prior.values,f.id))return prior.values[f.id]
  };
  showForm(safe(i.title),`<p class="sub">${safe(x.name)} · ${stamp(i.start)} 北京时间<br>${safe(details)}</p>
   ${changed?'<p class="amber">表单有变更，仅带入兼容字段。原值保留在历史版本中。</p>':''}
   ${fields.some(f=>f.required)?'<small>* 完成时必填，可先保存草稿。</small>':''}
   ${fields.map((f,n)=>control(f,prefill(f),n)).join('')}
   <button id="exec-files" type="button" class="btn">${icon('up')} 本轮图片与附件</button>
   <label class="field">现场备注<textarea data-formula name="note" maxlength="2000" rows="2">${safe(prior?.note)}</textarea></label>
   <label class="flex"><input type="checkbox" name="flagged" ${i.flagged?'checked':''}>标记异常</label>
   <label class="field">任务处理<select name="status">${options([['done','完成'],['open','待完成 · 暂存或延期'],['skip','跳过']],i.done?i.status:'done')}</select></label>
   <label class="field" id="delay-wrap">本轮延期至<input type="datetime-local" name="delay" value="${i.deferred?when(i.start):''}"><small>原定 ${stamp(planned)}，留空恢复原计划。后续步骤不移动。</small></label>
   <label class="field" id="reason-wrap">跳过或更正原因<textarea name="reason" maxlength="500"></textarea></label>
   ${i.revision?btn('taskHistory','查看已保存版本 ('+i.revision+')','book','action',ref(x,i)):''}`,data=>{
    const answers=Object.fromEntries(fields.map((f,n)=>{
     const key='answer'+n;
     if(f.type==='table')return [f.id,Array.from($(key).rows,r=>Array.from(r.querySelectorAll('input'),z=>z.value)).filter(row=>row.some(c=>c.trim()))];
     if(f.type==='multi')return [f.id,Array.from(dialog.querySelectorAll(`[name="${key}"]:checked`),z=>z.value)];
     return [f.id,f.type==='check'?!!data[key]:data[key]]
    }));
    return mutate({id:x.id,action:'record',key:i.key,version:x.version,draftVersion:x.draftVersion,
      values:answers,status:data.status,flagged:!!data.flagged,note:data.note,reason:data.reason,
      ...(data.status==='open'?{defer:data.delay||null}:{})},'已保存执行记录');
   },'保存记录');
  const form=dialog.querySelector('form'),status=form.elements.status;
  function update(){
   $('delay-wrap').hidden=status.value!=='open';
   $('reason-wrap').hidden=!(i.done||status.value==='skip');
   form.elements.reason.required=!$('reason-wrap').hidden;
  }
  $('exec-files').onclick=()=>LabFiles.inline(x,i);
  status.onchange=update;update();initial=fingerprint();
  form.onclick=e=>{
   const b=e.target.closest('button');if(!b)return;
   if(b.dataset.now)form.elements[b.dataset.now].value=when(now());
   if(b.dataset.do==='removeRow')b.closest('tr').remove();
   if(b.dataset.row){
    const table=$('answer'+b.dataset.row);
    if(table.rows.length<50)table.insertAdjacentHTML('beforeend',tableRow(fields[b.dataset.row]));
    else $('run-error').textContent='每张表最多 50 行'
   }
  }
 }
 function detailsOf(r){
  const lines=(r.fields||[]).map(f=>{
   const v=Object.hasOwn(r.values,f.id)?r.values[f.id]:null;
   const formatted=f.type==='table'&&v?f.options.join(' | ')+'\n'+v.map(row=>row.join(' | ')).join('\n'):
    Array.isArray(v)?v.join('、'):v===true?'已勾选':v===false?'未勾选':v;
   return `<div>${safe(f.label)}　${safe(formatted||'—')} ${safe(f.unit)}</div>`
  });
  return `<div class="exec-values">${lines.join('')}${r.note?'<p>备注　'+safe(r.note)+'</p>':''}${r.reason?'<p>原因　'+safe(r.reason)+'</p>':''}${r.deferred?'延期至 '+stamp(r.deferred):''}</div>`
 }
 function history(x,key,data){
  const i=x.items.find(i=>i.key===key);
  const current=key&&data.history[0]?.version===i?.revision?data.history[0]:null;
  const changes=r=>{
   if(!current||r===current)return '';
   const changes=[];
   if(r.status!==current.status)changes.push('完成状态');
   if(r.note!==current.note)changes.push('备注');
   if(r.flagged!==current.flagged)changes.push('异常标记');
   if(r.deferred!==current.deferred)changes.push('延期');
   for(const [id,name] of new Map([...r.fields,...current.fields].map(f=>[f.id,f.label]))){
    if(JSON.stringify(r.values[id])!==JSON.stringify(current.values[id]))changes.push(name)
   }
   return `<p class="sub">与当前版相比 · ${safe(changes.join('、')||'填写内容相同')}</p>`
  };
  const list=data.history.map(r=>`<article class="exec-version">
   <div class="between"><strong>${safe(r.title)}${r.task?' · v'+r.version:''}</strong>
    <span class="tag">${statuses[r.status]}${r.flagged?' · 异常':''}</span></div>
   <small>${stamp(r.stamp)} · ${safe(r.actor)}${r.draftVersion?' · 流程 v'+r.draftVersion:''}</small>
   ${detailsOf(r)}${changes(r)}
   ${!key&&r.task?btn('taskHistory','查看该任务的所有版本','','action',ref(x,{key:r.task})):''}
   ${i&&r.version<i.revision&&x.state==='active'?btn('revertRecord','恢复 v'+r.version,'','action',ref(x,i)+` data-version="${data.version}" data-target="${r.version}"`):''}
   </article>`).join('');
  showForm('历史版本',`<p class="sub">${safe(x.name)} · 北京时间<br>恢复为新版本，保留已有记录。已移除的步骤可查看原始记录。</p>
   ${key?btn('records','全部执行历史','','action',`data-id="${x.id}"`):`<a class="btn" href="/editor.html?experiment=${x.id}&versions=1">流程、模板和批次版本</a>`}
   ${list||empty('暂无执行历史')}
   ${data.more?btn(key?'taskHistory':'records','更早的版本','','btn',`data-id="${x.id}" data-key="${safe(key)}" data-before="${data.history.at(-1).id}"`):''}`)
 }
 let request=0;
 async function action(a,x,key,b){
  if(a==='awake')return keepScreen(!awake());
  if(!['fill','records','taskHistory','revertRecord'].includes(a))return;
  const i=x.items.find(i=>i.key===key);
  if(a==='revertRecord'){
   if(!i||x.version!==Number(b.dataset.version)){showForm('实验已更新','请重新打开历史版本。');return}
   const target=Number(b.dataset.target);
   return showForm('恢复 v'+target,`<p>${safe(i.title)} · 将恢复记录、状态和本轮延期。</p><label class="field">恢复原因<textarea required maxlength="500" name="reason"></textarea></label>`,
    data=>mutate({id:x.id,version:x.version,draftVersion:x.draftVersion,action:'restoreRecord',key,target,reason:data.reason},'已恢复为新版本'),'确认恢复')
  }
  if(a==='taskHistory'&&dirty()&&!confirm('查看版本将退出当前表单，未保存的修改会丢失。继续吗？'))return;
  const ticket=++request;
  const q=new URLSearchParams({records:x.id});
  if(key)q.set('task',key);
  if(a==='fill')q.set('form','1');
  if(b.dataset.before)q.set('before',b.dataset.before);
  showForm('正在读取…','');
  try{
   const response=await labFetch('/api/experiments?'+q);
   const data=await response.json();
   if(!dialog.open||ticket!==request)return;
   if(!response.ok)throw Error(data.error);
   if(data.version!==x.version||a==='fill'&&data.draftVersion!==x.draftVersion){refresh(true);throw Error('实验有更新，请关闭后重新打开。')}
   if(a==='fill')form(x,i,data);
   else history(x,key,data)
  }catch(e){if(dialog.open&&ticket===request)showForm('无法读取',safe(e.message))}
 }
 dialog.addEventListener('close',()=>request++);
 return {page,action,dirty}
}
