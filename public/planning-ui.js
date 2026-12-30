'use strict';
// Disclosure controls only the preview. The deadline belongs to the creation form.
function planPicker({form,plan,compose,refresh,estimate}){
 const panel=form.querySelector('#plan-picker'),dialog=form.closest('dialog');
 const find=s=>panel.querySelector(s);
 const scope='planning-hours:'+labAccount.scope;
 let version=0,request,delay,reveal,choices=[],notice='',pending='',issue,confirmation;
 panel.innerHTML=`<button type="button" aria-expanded="false" aria-controls="plan-content" id="plan-open">${icon('cal')}<span>排期预览与倒排</span><small id="plan-limit"></small>${icon('chevron')}</button>
  <div id="plan-content" hidden>
   <div class="plan-inputs">
    <label class="field">最晚完成（选填）<input id="plan-end" type="datetime-local" min="2020-01-01T00:00" max="2099-12-31T23:59" aria-describedby="deadline-help"></label>
    <div id="deadline-help" class="sub"><small>填写后倒排，收起仍有效。</small><button type="button" class="action" id="plan-clear" hidden>清除截止</button></div>
    <label class="field">最早到场<input id="plan-from" type="time" value="08:00"></label>
    <label class="field">最晚离场<input id="plan-to" type="time" value="18:00"></label>
   </div>
   <section id="plan-conflicts" aria-labelledby="plan-reason" aria-describedby="plan-overlap" tabindex="-1" hidden></section>
   <div id="plan-message" role="status"></div>
   <div id="plan-options" role="group" aria-label="选择开始时间"></div>
   <div class="between plan-actions">
    <button type="button" class="action" id="plan-more" aria-controls="plan-options" aria-expanded="false" hidden>更多可用时间</button>
    <button type="button" class="action" id="plan-confirm" hidden>确认重叠并创建</button>
   </div>
   <div id="plan-detail"></div>
  </div>`;
 const toggle=find('#plan-open'),content=find('#plan-content'),msg=find('#plan-message'),box=find('#plan-options'),detail=find('#plan-detail');
 const conflicts=find('#plan-conflicts'),more=find('#plan-more'),accept=find('#plan-confirm');
 const from=find('#plan-from'),to=find('#plan-to'),deadline=find('#plan-end');
 try{
  const saved=JSON.parse(localStorage.getItem(scope));
  if(saved&&[saved.from,saved.to].every(t=>/^([01]\d|2[0-3]):[0-5]\d$/.test(t))){from.value=saved.from;to.value=saved.to}
 }catch{}
 const limit=find('#plan-limit'),clear=find('#plan-clear');
 clear.onclick=()=>{
  deadline.value='';deadline.dispatchEvent(new Event('input',{bubbles:true}));deadline.focus({preventScroll:true})
 };
 const pretty=t=>t.slice(5).replace('T',' ');
 const range=(s,e)=>pretty(s)+' – '+(s.slice(0,10)===e.slice(0,10)?e.slice(11):pretty(e));
 const late=c=>deadline.value&&c.end>deadline.value;
 const risks=c=>[late(c)?'超过截止时间':'',c.conflicts?c.conflicts+' 项重叠':'',c.night?c.night+' 项在时段外':''].filter(Boolean).join(' · ');
 function showOptions(expanded){
  more.hidden=!issue||choices.length<=2;
  more.setAttribute('aria-expanded',String(expanded));
  more.textContent=expanded?'收起其他时间':'更多可用时间';
  Array.from(box.children).forEach((button,i)=>button.hidden=!!issue&&(i===0||i>1&&!expanded))
 }
 more.onclick=()=>showOptions(more.getAttribute('aria-expanded')!=='true');
 accept.onclick=()=>{
  // Explicit consent lasts for this submit event only. A retry, including
  // Enter on another control, must never silently reuse a confirmation.
  if(!issue?.confirmToken||issue.blocked)return;
  confirmation=issue.confirmToken;
  try{form.requestSubmit()}finally{confirmation=undefined}
 };
 function resetConflict(){
  issue=null;
  conflicts.hidden=accept.hidden=more.hidden=true;
  conflicts.textContent=''
 }
 function revealConflicts(result){
  display(true);update();issue=result;
  const [first,...others]=result.conflicts;
  const describe=c=>`<p>${safe(c.title)} 与${c.runName?'「'+safe(c.runName)+'」':'本实验的'}${safe(c.other)}
   <span>${c.equipment?'设备「'+safe(c.equipment)+'」':'到场'} · ${safe(range(c.start,c.end))}</span></p>`;
  const remaining=result.conflictCount-result.conflicts.length;
  conflicts.innerHTML=`<strong id="plan-reason">${safe(result.error)}</strong>${describe(first)}
   ${others.length?`<details><summary>另有 ${result.conflictCount-1} 处重叠${icon('chevron')}</summary>
    ${others.map(describe).join('')}${remaining>0?`<p>还有 ${remaining} 处，请核对完整安排。</p>`:''}</details>`:''}`;
  conflicts.querySelector('p').id='plan-overlap';
  conflicts.hidden=false;
  conflicts.classList.toggle('blocked',result.blocked);
  accept.hidden=result.blocked||!result.confirmToken;
  conflicts.focus({preventScroll:true});conflicts.scrollIntoView({block:'start'})
 }
 function draw(index){
  const c=choices[index];if(!c)return;
  msg.textContent=index?pending:notice;
  if(!box.childElementCount){
   box.innerHTML=choices.map((v,i)=>`<button type="button" data-candidate="${i}">
    <span class="plan-label"><b>${safe(i?v.label:'原选时间')}</b>${icon('tick')}</span>
    <span class="plan-range">${safe(range(v.start,v.end))}</span>
    <small>${risks(v)?'<span class="plan-risk">'+safe(risks(v))+'</span> · ':''}${v.visits?'到场 '+v.visits+' 次':'无需到场'}</small>
   </button>`).join('')
  }
  showOptions(false);
  Array.from(box.children).forEach((button,i)=>{
   button.setAttribute('aria-pressed',String(i===index));
   if(i)button.querySelector('b').textContent=(issue?'改用':'')+choices[i].label
  });
  const events=c.events||[],expanded=detail.querySelector('details')?.open;
  detail.innerHTML=`<details ${expanded?'open':''}><summary>查看 ${events.length} 项安排${icon('chevron')}</summary>
   <ol role="list" tabindex="0" aria-label="所选安排">${events.map(e=>`<li>
    <strong>${safe(e.title)}</strong><span>${safe(range(e.start,e.end))}</span>
    ${e.fixed?'<small>固定时刻</small>':''}${e.night?'<small class="plan-risk">时段外</small>':''}${e.conflict?'<small class="plan-risk">重叠 · '+safe(e.conflict)+'</small>':''}
    </li>`).join('')}</ol></details>`;
  estimate.hidden=false;
  estimate.classList.toggle('amber',!!(late(c)||c.conflicts));
  estimate.textContent=(late(c)?'超过截止时间':c.conflicts?c.conflicts+' 项重叠':events.length+' 项日程')+' · 预计 '+
    (c.start.slice(0,10)===c.end.slice(0,10)?c.end.slice(11):pretty(c.end))+' 结束'
 }
 box.onclick=e=>{
  const button=e.target.closest('[data-candidate]');if(!button)return;
  const i=Number(button.dataset.candidate),choice=choices[i];
  if(!choice)return;
  resetConflict();plan.value=choice.start;refresh(true);draw(i)
 };
 function invalidate(){
  resetConflict();
  ++version;reveal=null;clearTimeout(delay);request?.abort();choices=[];box.textContent=detail.textContent=msg.textContent='';
  content.removeAttribute('aria-busy');
  msg.classList.remove('plan-risk');
  for(const field of [from,to,deadline])field.removeAttribute('aria-invalid')
 }
 function warn(message){
  msg.classList.add('plan-risk');
  msg.textContent=message
 }
 async function load(n){
  if(n!==version||!panel.isConnected||content.hidden)return;
  const preferences={from:from.value,to:to.value,...(deadline.value?{deadline:deadline.value}:{})};
  if(!from.value||!to.value||from.value===to.value){
   for(const field of [from,to])if(!field.value||from.value===to.value)field.setAttribute('aria-invalid','true');
   return warn('请检查到场时段，起止时间不能相同。')
  }
  if(!deadline.validity.valid){
   deadline.setAttribute('aria-invalid','true');return warn('请检查最晚完成时间。')
  }
  const data=Object.fromEntries(new FormData(form));
  data.name=data.name?.trim()||'排期预览';
  // An automatic preview must never move the cursor to an incomplete field.
  const body=compose(data,reason=>warn(reason));
  if(!body)return;
  const abort=new AbortController();request=abort;
  const timer=setTimeout(()=>abort.abort(),15000);
  content.setAttribute('aria-busy','true');
  try{
   const r=await labFetch('/api/experiments',{method:'POST',signal:abort.signal,headers:{'Content-Type':'application/json','X-Lab-Action':'experiments'},
    body:JSON.stringify({...body,action:'plan',preferences})});
   const value=await r.json();
   if(n!==version||!panel.isConnected)return;
   if(!r.ok)throw Error(value.error||'无法预览，请重试。');
   if(!value.current?.events?.length){msg.textContent='请先添加步骤或选择流程。';return}
   try{localStorage.setItem(scope,JSON.stringify({from:from.value,to:to.value}))}catch{}
   choices=[value.current,...value.candidates.filter(c=>c.start!==value.current.start)];
   pending=value.pending?value.pending+' 个分支待判定':'';
   notice=value.notice||pending;
   if(issue&&!value.current.conflicts){
    resetConflict();notice='原时间已可用，请重试创建。'
   }
   draw(0);
   // Results arrive after the initial disclosure. Do not interrupt someone
   // who has already scrolled or started editing the time window.
   if(reveal&&dialog.scrollTop===reveal.top&&document.activeElement===reveal.focus)toggle.scrollIntoView({block:'start'});
   reveal=null
  }catch(error){if(n===version)warn(error.name==='AbortError'?'预览超时，请重试。':error.message)}
  finally{clearTimeout(timer);if(n===version)content.removeAttribute('aria-busy')}
 }
 function update(){
  invalidate();
  find('#deadline-help small').textContent='填写后倒排，收起仍有效。';
  clear.hidden=!deadline.value&&!deadline.validity.badInput;
  limit.textContent=clear.hidden?'':deadline.validity.valid?'最晚 '+deadline.value.replace('T',' '):'请检查截止时间';
  if(content.hidden)return;
  msg.textContent='正在核对日程…';const n=version;
  delay=setTimeout(()=>load(n),240)
 }
 function display(open){
  content.hidden=!open;toggle.setAttribute('aria-expanded',String(open))
 }
 toggle.onclick=()=>{
  display(content.hidden);
  refresh();
  if(!content.hidden){
   toggle.scrollIntoView({block:'start'});
   reveal={top:dialog.scrollTop,focus:document.activeElement}
  }
 };
 // A close event from the previous form may arrive after this sheet reopens.
 function onClose(){
  if(dialog.open&&panel.isConnected)return;
  dialog.removeEventListener('close',onClose);
  invalidate()
 }
 dialog.addEventListener('close',onClose);
 return {update,revealConflicts,confirmation:()=>confirmation,revealDeadline(){
  if(content.hidden){display(true);update()}
  find('#deadline-help small').textContent=deadline.validity.valid?'超出截止时间，请调整。':'请检查最晚完成时间。'
 }}
}
