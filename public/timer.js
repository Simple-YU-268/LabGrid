(()=>{
'use strict';
const dock=document.createElement('section'), pop=document.createElement('dialog');
dock.id='tc-dock'; dock.hidden=true; dock.setAttribute('aria-label','全局计时');
document.getElementById('head').after(dock);
pop.id='tc-pop';pop.setAttribute('aria-labelledby','tc-title');document.body.append(pop);
const el=id=>document.getElementById('tc-'+id), origTitle=document.title, pad=n=>String(n).padStart(2,'0');
const prefix='lab-clock-'+labAccount.scope+':';
const cache=(k,v)=>{try{if(v===undefined)return localStorage.getItem(prefix+k);
  if(!v)localStorage.removeItem(prefix+k);else localStorage.setItem(prefix+k,v)}catch{}};
let needsRefresh=false;
let experiments=[],rows=[],recent=[],pick=cache('pick'),mode='',writing=null,requestSeq=0,
    lastSync=0,reference=0,offline=false,initial=true,err='',activeStartId='',loading=null;
let bus;try{bus=new BroadcastChannel('lab-timer-sync-v1:'+labAccount.scope);bus.onmessage=()=>{if(loading||writing)needsRefresh=true;else refresh()}}catch{}
const current=()=>rows.find(r=>r.id===pick)||rows[0];
// The active picker omits paused and finished experiments. Keep those clocks
// distinguishable in the global list and history as well.
const runLabels=new Map();
function updateLabels(){
  const all=new Map(experiments.map(r=>[r.id,r]));
  for(const r of [...rows,...recent]){
    if(!all.has(r.experiment))all.set(r.experiment,{id:r.experiment,name:r.experimentName,project:r.experimentProject})
  }
  const groups=new Map();
  for(const r of all.values()){
    const label=(r.project?r.project+' / ':'')+r.name;
    if(!groups.has(label))groups.set(label,[]);
    groups.get(label).push(r.id)
  }
  runLabels.clear();
  for(const [label,ids] of groups){
    const size=new Set(ids.map(id=>id.slice(0,8))).size===ids.length?8:undefined;
    for(const id of ids)runLabels.set(id,label+(ids.length>1?' · '+id.slice(0,size):''))
  }
}
const clockLabel=r=>safe(runLabels.get(r.experiment)+' · '+r.label);
const now=()=>reference+(performance.now()-lastSync);
const elapsed=r=>Math.max(0,(r.paused??r.ended??now())-r.started-r.paused_total);
function asClock(sec){
  const t=Math.max(0,Math.floor(sec));
  return [Math.floor(t/3600),Math.floor(t/60)%60,t%60].map(pad).join(':');
}
function stamp(ms){
  return new Date(ms+28800000).toISOString().slice(0,19).replace('T',' ').replaceAll('-','/');
}
const view=r=>{
  const ms=elapsed(r),delta=ms-r.duration,late=r.duration>0&&delta>=0;
  const display=(!r.duration?asClock(ms/1000):late?'+'+asClock(delta/1000):asClock(Math.ceil(-delta/1000)));
  return {late,display,ms,status:(r.paused?'已暂停 · ':'')+(late?'已超时':r.duration?'倒计时':'正计时')};
};
const button=(act,name,svg='',cls='btn',attr='')=>`<button type="button" class="${cls}" data-tc="${act}" ${attr}>${icon(svg)}${name}</button>`;
const closeButton=()=>button('close','','x','btn only','aria-label="关闭计时窗口"');
const heading=t=>`<div class="between"><h2 id="tc-title">${t}</h2>${closeButton()}</div>`;
const fmtState=(r,large=false)=>`<span class="tc-state" data-status="${r.id}">${view(r).status}</span><span class="tc-num ${large?'tc-big':''}" data-display="${r.id}">${view(r).display}</span>`;
const syncText=()=>initial&&!offline?'正在读取计时记录…':offline?'未连接数据库 · 点击重试':'已同步至数据库';
const syncButton=()=>`<button type="button" class="tc-sync" data-tc="retry">${syncText()}</button>`;
const errorZone=()=>'<div id="tc-error" role="alert"></div>';
const toggle=r=>r.experimentState==='paused'?'<span class="tc-state">实验已暂停</span>':button(r.paused?'resume':'pause',r.paused?'继续':'暂停',r.paused?'play':'pause','btn tc-pause');

// Page alerts work without push permission. Acknowledging a deadline does not
// stop the clock, change a step or discard a form open underneath the dialog.
const alarm=document.createElement('dialog');
alarm.id='tc-alarm';
alarm.setAttribute('role','alertdialog');
alarm.setAttribute('aria-labelledby','tc-alarm-title');
alarm.setAttribute('aria-describedby','tc-alarm-items');
alarm.innerHTML=`<h2 id="tc-alarm-title" class="flex">${icon('bell')}倒计时已到</h2>
  <div id="tc-alarm-items" aria-live="polite"></div>
  <div class="between"><span class="sub">继续记录超时时长</span>
    <button type="button" class="btn primary" autofocus>知道了</button></div>`;
document.body.append(alarm);
const acknowledged=new Set((cache('ack')||'').split(',').filter(Boolean));
let pending=[],audio,wakeAt=null,preWakeSeq=0,hiddenOffset=null,muted=cache('muted')==='1';
function acknowledge(e){
  e.preventDefault();
  for(const id of pending)acknowledged.add(id);
  // Store only active timer IDs, never experiment names or other private text.
  cache('ack',rows.filter(r=>acknowledged.has(r.id)).map(r=>r.id).join(','));
  pending=[];alarm.close();
}
alarm.querySelector('button').addEventListener('click',acknowledge);
alarm.addEventListener('cancel',acknowledge);
window.addEventListener('storage',e=>{
  if(e.key===prefix+'muted'){
    muted=e.newValue==='1';
    if(el('sound'))el('sound').checked=!muted;
  }
  if(e.key!==prefix+'ack')return;
  for(const id of (e.newValue||'').split(','))if(id)acknowledged.add(id);
  checkAlarms();
});
// Unlock sound only during a user gesture. Silent devices and browsers that
// block Web Audio still get the visible, persistent alert.
function prepareSound(){
  if(muted)return;
  try{
    audio??=new AudioContext();
    if(audio.state!=='running')audio.resume().catch(()=>{});
  }catch{}
}
function signal(){
  if(muted||!document.hasFocus())return;
  try{navigator.vibrate?.(180)}catch{}
  if(audio?.state!=='running')return;
  try{
    const tone=audio.createOscillator(),gain=audio.createGain(),start=audio.currentTime;
    tone.frequency.value=880;
    gain.gain.setValueAtTime(0,start);
    gain.gain.linearRampToValueAtTime(.12,start+.02);
    gain.gain.exponentialRampToValueAtTime(.0001,start+.5);
    tone.connect(gain).connect(audio.destination);
    tone.start(start);tone.stop(start+.5);
  }catch{}
}
function checkAlarms(){
  // Recheck remote pauses/stops on return, with a short offline fallback.
  if(document.hidden||(wakeAt!==null&&performance.now()-wakeAt<2000)||document.getElementById('lab-session-lock'))return;
  const due=rows.filter(r=>{
    if(r.id===writing?.id)return false;
    if(!r.duration||r.paused!=null||r.ended!=null||r.experimentState!=='active'||acknowledged.has(r.id))return false;
    const over=elapsed(r)-r.duration;
    return over>=0&&(over<=86400000||pending.includes(r.id));
  });
  if(!due.length){
    if(alarm.open)alarm.close();
    pending=[];return;
  }
  if(alarm.open&&due.length===pending.length&&due.every((r,i)=>r.id===pending[i]))return;
  const fresh=due.some(r=>!pending.includes(r.id));
  pending=due.map(r=>r.id);
  el('alarm-items').innerHTML=due.map(r=>`<div><b>${clockLabel(r)}</b>
      <small>目标时长 ${asClock(r.duration/1000)}</small></div>`).join('');
  if(!alarm.open)alarm.showModal();
  if(fresh)signal();
}
function choose(id){pick=id;cache('pick',id)}
function setMode(next){
  mode=next;pop.className=next==='full'?'tc-focus':'';
  if(!pop.open)pop.showModal();
  pop.scrollTop=0;
  cache('focus',next==='full'?current()?.id:'');
  paint();
}
function dismiss(){
  cache('focus','');mode='';if(pop.open)pop.close();err='';paint();
}
pop.addEventListener('cancel',e=>{e.preventDefault();if(!writing)dismiss()});
function edit(config){
  const preset=config||window.labClockDefaults?.()||{label:'独立计时',seconds:0};
  const preferred=preset.experiment||experimentId;
  let title=preset.label.slice(0,74),i=1;
  while(rows.some(r=>r.experiment===preferred&&r.label===title))title=preset.label.slice(0,74)+' · '+(++i);
  const sec=preset.seconds||0;
  const field=(unit,name,n,m)=>`<label><input id="tc-${unit}" type="number" required min="0" max="${m}" step="1" inputmode="numeric" value="${n}"><span>${name}</span></label>`;
  activeStartId=crypto.randomUUID();
  pop.innerHTML=`${heading('实验计时器')}
    <form id="tc-form">
      <label class="field">所属实验<select id="tc-experiment" required>${experiments.some(x=>x.id===preferred)?'':'<option value="">选择进行中的实验</option>'}${experiments.map(x=>`<option value="${x.id}" ${x.id===preferred?'selected':''}>${safe(runLabels.get(x.id))}</option>`).join('')||'<option value="">请先在工作台新建或恢复实验</option>'}</select></label>
      <label class="field">计时名称<input id="tc-label" value="${safe(title)}" maxlength="80" required placeholder="输入此次计时名称"></label>
      <div class="tc-toggle"><button type="button" data-tc="up">正计时</button><button type="button" data-tc="down">倒计时</button></div>
      <div id="tc-inputs">
        <div class="tc-length">${field('hours','小时',Math.floor(sec/3600),8784)}${field('minutes','分钟',Math.floor(sec/60)%60,59)}${field('seconds','秒',sec%60,59)}</div>
        <div class="row tc-presets">${[[300,'5 分钟'],[900,'15 分钟'],[3600,'1 小时'],[86400,'24 小时']].map(p=>button('set',p[1],'','',`data-sec="${p[0]}"`)).join('')}</div>
        <div class="between tc-options">
          <label class="flex"><input type="checkbox" id="tc-sound" ${muted?'':'checked'}>本机提示音</label>
          <button type="button" class="action" data-lab="push">${icon('bell')}本机推送</button>
        </div>
        <div class="tc-desc">到点在页面内提醒。锁屏或关页后仍计时，接收系统通知请开启本机推送。</div>
      </div>
      ${errorZone()}
      <button type="submit" class="btn primary">${icon('play')}开始计时</button>
    </form><div class="between tc-bottom">${syncButton()}${button('list','全部计时与历史','clock','action')}</div>`;
  direction(sec>0);
  setMode('edit');el('label').select();
}
function direction(down){
  el('inputs').hidden=!down;
  el('inputs').querySelectorAll('input').forEach(input=>input.disabled=!down);
  for(const key of ['up','down'])pop.querySelector('[data-tc="'+key+'"]').setAttribute('aria-pressed',String((key==='down')===down));
}
function newLength(sec){
  [Math.floor(sec/3600),Math.floor(sec/60)%60,sec%60].forEach((n,i)=>{el(['hours','minutes','seconds'][i]).value=n});
}
function paint(){
  let r=current();
  if(!r&&(mode==='full'||mode==='confirm')){mode='list';pop.className='';cache('focus','')}
  if(r&&r.id!==pick)choose(r.id);
  if(!r)cache('focus','');
  dock.hidden=!r&&!offline;document.body.classList.toggle('tc-active',!!r);
  if(!r){
    document.title=origTitle;dock.innerHTML=offline?`<div class="tc-strip">${syncButton()}</div>`:'';
  }else{
    dock.innerHTML=`<div class="tc-strip">
      <button type="button" data-tc="list" class="tc-name">${icon('clock')}<span>${clockLabel(r)}</span>${rows.length>1?`<b>${rows.length}</b>`:''}</button>
      <button type="button" data-tc="full" class="tc-time" aria-label="放大计时器">${fmtState(r)}<svg viewBox="0 0 24 24" stroke="currentColor" fill="none"><path d="M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5"/></svg></button>
      <div class="tc-controls">${toggle(r)}${button('list','全部计时','','btn tc-all')}${button('stop','结束','','btn tc-end')}</div>
      <div class="tc-progress"></div></div>${offline?syncButton():''}`;
  }
  if(mode==='full'){
    pop.innerHTML=`<div class="tc-frame"><div class="between tc-top"><div class="flex"><img src="/apple-touch-icon.png" width="24" height="24" alt="">知格 <span> / </span> 实验计时</div>${button('close','收起计时','x','btn tc-min')}</div>
      <div class="tc-center"><h2 id="tc-title">${clockLabel(r)}</h2>
        <div class="tc-face">${fmtState(r,true)}</div>
        <div class="tc-meta">开始于 ${stamp(r.started)} <span>北京</span></div>
        ${r.duration?`<div class="tc-meter"><div class="tc-progress"></div></div><div class="tc-meta">已计时 <span id="tc-spent"></span>　 /　 目标 ${asClock(r.duration/1000)}</div>`:''}
        ${r.duration?LabReminders.launch(r):''}<div class="tc-row">${toggle(r)}${button('stop','结束计时','','btn tc-end')}</div>${errorZone()}
      </div><div class="between tc-low">${syncButton()}${button('list',`全部计时 (${rows.length})`,'clock','tc-link')}</div></div>`;
  }else if(mode==='confirm'){
    pop.innerHTML=`${heading('结束计时？')}<div class="tc-confirm"><b>${clockLabel(r)}</b><div>实际已计时 <strong id="tc-spent"></strong></div><p class="sub">结束后保留本次记录，不会改变流程进度。</p></div>${errorZone()}<div class="tc-row">${button('full','返回计时')}${button('finish','确认结束','','btn primary')}</div>`;
  }else if(mode==='list'){
    const group=rows.map(x=>`<button class="tc-item" data-tc="choose" data-key="${x.id}"><span><b>${clockLabel(x)}</b><small>${stamp(x.started)}</small></span><span>${fmtState(x)}</span></button>`).join('');
    const past=recent.map(x=>`<div class="tc-item tc-history"><span><b>${clockLabel(x)}</b><small>开始 ${stamp(x.started)}<br>结束 ${stamp(x.ended)}</small></span><span><b>${asClock(elapsed(x)/1000)}</b>${button('again','再计一次','','action',`data-key="${x.id}"`)}</span></div>`).join('');
    pop.innerHTML=`${heading('全部计时器')}${LabReminders.launch()}<div class="between tc-section"><b>当前计时 · ${rows.length}</b>${button('new','新建计时','play','btn primary')}</div>
      ${group||'<p class="sub">暂无进行中的计时</p>'}${errorZone()}
      <div class="tc-section"><b>最近结束</b><span class="fine">　北京时间 · 最多显示 12 条</span></div>${past||'<p class="sub">结束后的记录会显示在这里。</p>'}
      <div class="tc-bottom">${syncButton()}</div>`;
  }
  feedback();tick();
}
function feedback(){
  if(el('error'))el('error').textContent=err||'';
  document.querySelectorAll('.tc-sync').forEach(x=>{x.textContent=syncText();x.classList.toggle('tc-offline',offline)});
  document.querySelectorAll('#tc-pop button,#tc-dock button').forEach(x=>x.disabled=!!writing);
}
function tick(){
  checkAlarms();
  const r=current();if(!r)return;
  const snap=view(r);
  for(const b of document.querySelectorAll('.tc-mini')){
    const title=b.querySelector('span'),digits=b.querySelector('strong');
    if(title.textContent!==r.label)title.textContent=r.label;
    const txt=(r.paused?'Ⅱ  ':'')+snap.display;
    if(digits.textContent!==txt)digits.textContent=txt;
    digits.classList.toggle('tc-late',snap.late);
  }
  for(const item of rows){
    const v=view(item);
    for(const [kind,text] of [['display',v.display],['status',v.status]]){
      document.querySelectorAll('[data-'+kind+'="'+item.id+'"]').forEach(x=>{
        if(x.textContent!==text)x.textContent=text;
        if(x.classList.contains('tc-big'))x.dataset.size=text.length>10?'long':text.length>8?'mid':'short';
        x.classList.toggle('tc-late',v.late);
      });
    }
    if(item!==r)continue;
    if(el('spent'))el('spent').textContent=asClock(v.ms/1000);
    document.querySelectorAll('.tc-progress').forEach(p=>{
      p.hidden=!r.duration;
      if(r.duration)p.style.transform='scaleX('+Math.min(v.ms/r.duration,1)+')';
    });
    const title=v.display+' · '+r.label+' · '+origTitle;
    if(document.title!==title)document.title=title;
  }
}
async function transmit(change,replaceRead=false){
  if(writing||(!change&&loading&&!replaceRead))return;
  const seq=++requestSeq;
  const first=initial;
  loading?.abort();
  if(change){writing=change;err='';feedback()}
  else needsRefresh=false;
  const t=performance.now(),controller=new AbortController(),timer=setTimeout(()=>controller.abort(),31000);
  loading=controller;
  let ok=false,rerender=false;
  try{
    const response=await labFetch('/api/timers?all=1',{method:change?'POST':'GET',cache:'no-store',signal:controller.signal,
      ...(change?{headers:{'Content-Type':'application/json','X-Lab-Action':'timer'},body:JSON.stringify(change)}:{})});
    const data=await response.json();
    if(seq!==requestSeq)return;
    if(!Array.isArray(data.list)||!Number.isFinite(data.now)){
      if(change&&response.status===404){err='实验已移除，请重新选择。';needsRefresh=true;return false}
      throw Error(data.error||'未能获取服务器时间')
    }
    const at=performance.now();
    // A write sent before sleep can still succeed. Its timestamp may already
    // be stale, so retain the bridged clock until the follow-up read.
    if(seq>preWakeSeq){
      const predicted=now(),server=data.now+Math.min(180,(at-t)/2);
      // A delayed response must not rewind a live clock and fire twice.
      // Trust a fresh sync after sleep, reconnect, or a larger clock change.
      const lag=predicted-server;
      reference=!initial&&!offline&&wakeAt===null&&lag>0&&lag<=at-t?predicted:server;
      lastSync=at;
      if(document.hidden)hiddenOffset=Date.now()-at;
    }
    const diff=JSON.stringify([rows,recent,experiments])!==JSON.stringify([data.list,data.recent,data.experiments||[]]);
    experiments=data.experiments||[];
    const old=pick;rows=data.list;recent=data.recent;
    if(diff||initial)updateLabels();
    LabReminders.update(rows,now);
    window.labTimers=rows;
    if(diff||initial)window.dispatchEvent(new CustomEvent('timers-changed'));
    rerender=!!change||diff||offline||initial;
    initial=offline=false;
    if(change&&response.ok&&change.action==='start')choose(change.id);
    if(!current()||!rows.some(x=>x.id===pick))choose(rows[0]?.id||'');
    if(old!==pick&&mode==='confirm'){
      mode='list';
      if(!(change?.action==='stop'&&response.ok))err='原计时已在其他页面结束。';
    }
    if(change){
      ok=response.ok;
      if(!ok)err=data.error||'请重新同步';
      if(!ok&&change.action==='start')activeStartId=crypto.randomUUID();
      bus?.postMessage('refresh');
    }else if(first&&!mode&&pick&&cache('focus')===pick&&!document.querySelector('dialog[open]')){
      setMode('full');
    }
  }catch(e){
    if(seq!==requestSeq)return;
    offline=true;rerender=true;
    if(change)err='未能确认操作是否已保存，请检查网络并重新同步。';
  }finally{
    clearTimeout(timer);
    if(seq===requestSeq){
      writing=loading=null;
      if(audio&&!rows.some(r=>r.duration&&!r.paused&&!acknowledged.has(r.id))){
        audio.close().catch(()=>{});audio=null;
      }
      if(seq>preWakeSeq)wakeAt=null;
      if(rerender)paint();else{feedback();tick()}
      if(needsRefresh){needsRefresh=false;queueMicrotask(refresh)}
    }
  }
  return ok;
}
function refresh(){return transmit()}
window.addEventListener('experiment-updated',refresh);
pop.addEventListener('change',e=>{
  if(e.target.id!=='tc-sound')return;
  muted=!e.target.checked;
  cache('muted',muted?'1':'');
});
pop.addEventListener('submit',async e=>{
  e.preventDefault();if(writing||mode!=='edit')return;
  const label=el('label').value.trim(),down=!el('inputs').hidden;
  const duration=down?1000*(+el('hours').value*3600 + +el('minutes').value*60 + +el('seconds').value):0;
  if(!label||down&&(duration<1000||duration>366*86400000)){
    err=!label?'请输入名称。':'倒计时需在 1 秒至 366 天之间。';feedback();return;
  }
  if(down)prepareSound();
  if(await transmit({action:'start',id:activeStartId,label,duration,experiment:el('experiment').value}))setMode('full');
});
document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-tc]');if(!b||b.disabled||writing)return;
  const act=b.dataset.tc,k=b.dataset.key,r=current();err='';
  switch(act){
    case 'close':dismiss();break;
    case 'manage':if(r)setMode('list');else{await refresh();edit()}break;
    case 'new':{
      await refresh();
      const preset=window.labClockDefaults?.();
      edit({experiment:b.dataset.experiment||preset?.experiment||experimentId,label:preset?.label||'独立计时'});break
    }
    case 'up':case 'down':{
      const previous=pop.querySelector('.tc-toggle [aria-pressed=true]');
      direction(act==='down');feedback();
      LabMotion.segment(previous,pop.querySelector('.tc-toggle [aria-pressed=true]'));break
    }
    case 'set':newLength(+b.dataset.sec);break;
    case 'choose':
      if(!rows.some(x=>x.id===k))await refresh();
      if(rows.some(x=>x.id===k)){choose(k);setMode('full')}else setMode('list');
      break;
    case 'full':case 'list':setMode(act);break;
    case 'again':{const past=recent.find(x=>x.id===k);if(past)edit({experiment:past.experiment,label:past.label,seconds:past.duration/1000});break}
    case 'stop':if(r)setMode('confirm');break;
    case 'retry':await refresh();break;
    case 'pause':case 'resume':case 'finish':
      if(!r)return;
      if(act==='resume'&&r.duration)prepareSound();
      if(await transmit({id:r.id,experiment:r.experiment,action:act==='finish'?'stop':act,version:r.version})){
        if(act==='finish')setMode('list');
      }else if(mode==='')setMode('full');
      break;
  }
});
setInterval(()=>{if(!document.hidden)tick()},200);
setInterval(()=>{if(!document.hidden)refresh()},30000);
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){hiddenOffset=Date.now()-performance.now();return}
  wakeAt=performance.now();preWakeSeq=requestSeq;
  // Some mobile browsers suspend the monotonic clock during sleep. Bridge
  // this gap if offline. The next server timestamp replaces the estimate.
  if(hiddenOffset!==null){
    reference+=Math.max(0,Date.now()-wakeAt-hiddenOffset);
    hiddenOffset=null;
  }
  // Reconcile immediately, even when the suspended page left a read pending.
  // Never cancel or repeat a user action.
  if(writing)needsRefresh=true;else transmit(null,true);
});
for(const name of ['focus','online','pageshow'])window.addEventListener(name,refresh);
function showTimerList(){
  if(!writing&&mode!=='edit'&&mode!=='confirm'&&!document.querySelector('dialog[open]:not(#tc-pop)'))setMode('list');
}
const openList=async()=>{
 if(writing)return;
 await refresh();
 if(alarm.open)alarm.addEventListener('close',showTimerList,{once:true});
 else showTimerList();
};
navigator.serviceWorker?.addEventListener('message',e=>{if(e.data?.type==='open-timers')openList()});
if(new URLSearchParams(location.search).get('timers')==='1'){
 const url=new URL(location.href);url.searchParams.delete('timers');history.replaceState({},'',url);openList()
}else refresh();
})();
