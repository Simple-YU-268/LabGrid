'use strict';
// An optional preview. The selected start is the only value written into the
// original creation form. Reading a preview never creates or edits a run.
function planPicker({form,plan,compose,refresh}){
 const panel=form.querySelector('#plan-picker');
 const find=s=>panel.querySelector(s);
 const scope='planning-hours:'+labAccount.scope;
 let version=0,request,delay,choices=[];
 panel.innerHTML=`<button type="button" class="action" aria-expanded="false" aria-controls="plan-content" id="plan-open">${icon('cal')} 排期预览与倒排</button>
  <div id="plan-content" hidden>
   <div class="plan-inputs">
    <label class="field">可到场时间<input id="plan-from" type="time" value="08:00"></label>
    <label class="field">至<input id="plan-to" type="time" value="18:00"></label>
    <label class="field">最晚完成（选填）<input id="plan-end" type="datetime-local" min="2020-01-01T00:00" max="2099-12-31T23:59"></label>
   </div>
   <small class="sub">不填截止时间时，从所选起点起向后找。填写后从截止时间向前倒排。</small>
   <div id="plan-message" role="status"></div><div id="plan-options"></div>
   <div id="plan-detail"></div>
  </div>`;
 const toggle=find('#plan-open'),content=find('#plan-content'),msg=find('#plan-message'),box=find('#plan-options'),detail=find('#plan-detail');
 const from=find('#plan-from'),to=find('#plan-to'),deadline=find('#plan-end');
 try{
  const saved=JSON.parse(localStorage.getItem(scope));
  if(saved&&[saved.from,saved.to].every(t=>/^([01]\d|2[0-3]):[0-5]\d$/.test(t))){from.value=saved.from;to.value=saved.to}
 }catch{}
 const pretty=t=>t.slice(5).replace('T',' ');
 const range=(s,e)=>pretty(s)+' – '+(s.slice(0,10)===e.slice(0,10)?e.slice(11):pretty(e));
 const stats=c=>[c.conflicts?c.conflicts+' 项重叠':'',c.night?c.night+' 项在时段外':'',deadline.value&&c.end>deadline.value?'超过截止时间':''].filter(Boolean).join(' · ')||'时段内，无重叠';
 function draw(index){
  const c=choices[index];if(!c)return;
  box.innerHTML=choices.map((v,i)=>`<button type="button" data-candidate="${i}" aria-pressed="${i===index}">
   <span><b>${safe(i?v.label:'原选时间')}</b>　${safe(range(v.start,v.end))}</span>
   <small>${safe(stats(v))} · ${v.visits?'到场 '+v.visits+' 次':'无需到场'}</small></button>`).join('');
  const events=c.events||[];
  detail.innerHTML=`<details><summary>查看 ${events.length} 项安排</summary><ol>${events.map(e=>`<li>
    <strong>${safe(e.title)}</strong><span>${safe(range(e.start,e.end))}</span>
    ${e.fixed?'<small>固定时刻</small>':''}${e.night?'<small>时段外</small>':''}${e.conflict?'<small>重叠 · '+safe(e.conflict)+'</small>':''}
    </li>`).join('')}</ol></details>`
 }
 box.onclick=e=>{
  const button=e.target.closest('[data-candidate]');if(!button)return;
  const i=Number(button.dataset.candidate),choice=choices[i];
  if(!choice)return;
  plan.value=choice.start;refresh(true);
  draw(i);box.querySelector('[aria-pressed=true]').focus({preventScroll:true})
 };
 function invalidate(){
  ++version;clearTimeout(delay);request?.abort();choices=[];box.textContent=detail.textContent=msg.textContent=''
 }
 async function load(n){
  if(n!==version||!panel.isConnected||content.hidden)return;
  const preferences={from:from.value,to:to.value,...(deadline.value?{deadline:deadline.value}:{})};
  if(!from.value||!to.value||from.value===to.value||!deadline.validity.valid){
   msg.textContent='请检查到场时段与截止时间。';return
  }
  const data=Object.fromEntries(new FormData(form));
  data.name=data.name?.trim()||'排期预览';
  const body=compose(data,true);
  if(!body){msg.textContent='请先核对步骤和起点。';return}
  const abort=new AbortController();request=abort;
  const timer=setTimeout(()=>abort.abort(),15000);
  try{
   const r=await labFetch('/api/experiments',{method:'POST',signal:abort.signal,headers:{'Content-Type':'application/json','X-Lab-Action':'experiments'},
    body:JSON.stringify({...body,action:'plan',preferences})});
   const value=await r.json();
   if(n!==version||!panel.isConnected)return;
   if(!r.ok)throw Error(value.error||'无法预览，请重试。');
   if(!value.current?.events?.length){msg.textContent='请先添加步骤或选择流程。';return}
   try{localStorage.setItem(scope,JSON.stringify({from:from.value,to:to.value}))}catch{}
   choices=[value.current,...value.candidates.filter(c=>c.start!==value.current.start)];
   msg.textContent=[value.notice,value.pending&&!value.notice?value.pending+' 个分支待判定':'',choices.length>1?'点选即更新开始时间':''].filter(Boolean).join(' · ');
   draw(0)
  }catch(error){if(n===version)msg.textContent=error.name==='AbortError'?'预览超时，请重试。':error.message}
  finally{clearTimeout(timer)}
 }
 function update(){
  invalidate();
  if(content.hidden||!panel.closest('details').open)return;
  msg.textContent='正在核对日程…';const n=version;
  delay=setTimeout(()=>load(n),240)
 }
 toggle.onclick=()=>{
  content.hidden=!content.hidden;toggle.setAttribute('aria-expanded',String(!content.hidden));update()
 };
 panel.closest('details').addEventListener('toggle',update);
 form.closest('dialog').addEventListener('close',invalidate,{once:true});
 return update
}
