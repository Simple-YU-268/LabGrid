'use strict';
const safe=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const paths={
 refresh:'M20 11a8 8 0 0 0-13.7-4L4 9m0-5v5h5m-5 4a8 8 0 0 0 13.7 4l2.3-2m0 5v-5h-5',
 left:'m15 5-7 7 7 7',
 downArrow:'m5 9 7 7 7-7',
 today:['M6 5h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Zm2-2v4m8-4v4M4 10h16','M9 15l2 2 4-4'],
 samples:'M3 3h8m2 0h8M5 3v15a2 2 0 1 0 4 0V3m6 0v15a2 2 0 0 0 4 0V3M5 10h4m6 3h4',
 table:'M3 5a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1ZM3 9h18M3 15h18M10 9v11',
 history:'M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v5l3 2',
 chevron:'m9 5 7 7-7 7',
 columns:'M4 5h16v14H4ZM10 5v14m5-14v14',
 reset:'M3 5v6h6M3 11a9 9 0 1 1 2 7',
 copy:'M9 8h10a1 1 0 0 1 1 1v11H9ZM5 16H4V4h11v1',
 search:'M18 10a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0m-2 6 5 5',
 file:'M5 3h9l5 5v13H5ZM14 3v6h5M9 13h6m-6 4h4',
 attach:'M20 11 11 20a5 5 0 0 1-7-7L14 3a3.5 3.5 0 0 1 5 5L9 18a2 2 0 0 1-3-3l9-9',
 help:'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0M9 9a3 3 0 1 1 4.7 2.45c-1 .64-1.7 1-1.7 2.55m0 3h.01',
 overdue:'M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18M12 7v6m0 3h.01',
 chart:['M3 3v18h18','M8 16v-4','M13 16V5','M18 16V9'],
 trash:'M4 6h16M6 6l1 15h10l1-15M9 6V3h6v3m-5 4v7m4-7v7',
 plus:'M12 5v14M5 12h14',
 up:'M4 16v4h16v-4M12 15V3m-5 5 5-5 5 5',
 bell:'M4 17h16q-2-2-2-7a6 6 0 10-12 0q0 5-2 7M10 21h4',
 flask:'M9 3h6m-5 0v6L4 19q-.8 2 2 2h12q2.8 0 2-2L14 9V3M7 14q3-2 5 0t5 0M18 4v4m-2-2h4',
 flow:'M9 5h11M9 12h11M9 19h11M3 5l1 1 2-2M3 12l1 1 2-2M3 19l1 1 2-2',
 cal:['M4 5h16q1 0 1 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 1-2M3 10h18M8 3v4m8-4v4','M7 14h2','M13 14h2','M7 17h2'],
 tube:'M8 3h8M9 3v15a3 3 0 0 0 6 0V3M9 11h6m-2-4h2M4 6v10m16-10v10',
 book:'M6 3h14v18H6a2 2 0 0 1 0-4h14M4 19V5q0-2 2-2m3 5h7m-7 4h4',
 more:'M5 12h.1m6.9 0h.1m6.9 0h.1',down:'M12 3v12m-5-5 5 5 5-5M4 15v4q0 2 2 2h12q2 0 2-2v-4',
 clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 6v6l4 2',user:'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 6 0 0 1 16 0',
 tick:'M5 12l4 4L19 6',x:'M6 6l12 12M18 6 6 18',edit:'m4 16 12-12q1-1 2 0l2 2q1 1 0 2L8 20H4zm10-10 4 4M13 20h7',
 save:'M20 12V6l-3-3H4v18h7M8 3v6h8V3M9 20v-6h4M14 18l2 2 5-5',
 info:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 11v5m0-9v.2',
 flag:'M5 21V4q4-2 8 0t7 0v10q-3 2-7 0t-8 0',
 pause:'M9 5v14M15 5v14',play:'M6 4l13 8-13 8z',grid:'M4 4h16v16H4zM4 10h16M10 4v16m5-10v10M4 15h16',note:'M5 4h14v16H5zM9 9h6m-6 4h4',redo:'M3 5v6h6m-6 0a9 9 0 1 1 3 8',
};
const icon=(name,split=false)=>{
 if(!name||!Object.hasOwn(paths,name))return '';
 const data=paths[name];
 const parts=Array.isArray(data)?data:[data];
 const strokes=(split?parts:[parts.join('')]).map((d,i)=>`<path d="${d}"${i?' pathLength="1"':name==='more'?' style="stroke-width:3.8"':''}/>`).join('');
 return `<svg class="lab-icon" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${strokes}</svg>`
};
const btn=(a,t,i='',cls='btn',disabled=false)=>`<button type="button" class="${cls}" data-a="${a}" ${disabled?'disabled':''}>${icon(i)}${t}</button>`;

function miniTimer(){return '<button class="tc-mini" type="button" data-tc="full" aria-label="放大当前计时">'+icon('clock')+'<span></span><strong></strong></button>'}

const mainViews=[
 ['guide','实验引导','引导','flow'],['studio','流程编辑器','流程','grid'],
 ['calendar','实验日历','日历','cal'],['samples','样品台账','台账','tube'],['log','实验日志','日志','book']
];
function mainNavigation(active){
 const home=active==='studio'?'index.html'+experimentQuery:location.pathname+location.search;
 const links=mainViews.map(([id,label,short,glyph])=>{
   const target=id==='studio'?'editor.html'+experimentQuery:home+'#'+id;
   return `<a class="tab${active===id?' active':''}" href="${safe(target)}" aria-label="${label}" ${active===id?'aria-current="page"':''}>${icon(glyph)}<span class="full-name">${label}</span><span class="short-name">${short}</span></a>`;
 });
 return '<nav class="nav" aria-label="当前实验">'+links.join('')+'</nav>';
}
function setViewHash(hash){
 const url=new URL(location.href);
 url.hash=hash;
 if(url.href!==location.href)history.pushState(null,'',url);
}

// Navigation, focus and data changes always commit before motion starts.
const LabMotion=(()=>{
 const allowed=globalThis.matchMedia?.('screen and (prefers-reduced-motion: no-preference) and (forced-colors: none)');
 const active=new Map();
 function play(el,frames,duration,id='lab-step',easing='cubic-bezier(.2,.75,.24,1)'){
  if(!allowed?.matches||!el?.animate||document.hidden)return;
  // A fast second action takes over from an enclosing page transition.
  if(id!=='lab-step')for(const [parent,animation] of active){
   if(animation.id==='lab-page'&&parent!==el&&parent.contains(el))animation.cancel()
  }
  active.get(el)?.cancel();
  const animation=el.animate(frames,{duration,easing,id});
  active.set(el,animation);
  animation.onfinish=animation.oncancel=()=>{
   if(active.get(el)===animation)active.delete(el)
  }
  return animation
 }
 function stop(){
  for(const animation of active.values())animation.cancel();
  active.clear()
 }
 allowed?.addEventListener?.('change',()=>{if(!allowed.matches)stop()});
 addEventListener('beforeprint',stop);
 addEventListener('pagehide',stop);
 addEventListener('visibilitychange',()=>{if(document.hidden)stop()},true);
 // A redraw replaces the buttons. Read both positions in the new group so a
 // change of layout, scroll position or label width cannot move the text.
 function segment(previous,current){
  if(!allowed?.matches||document.hidden||!previous?.parentElement||!current?.animate)return;
  const group=current.parentElement;
  if(!group||group.getAttribute('aria-label')!==previous.parentElement.getAttribute('aria-label'))return;
  const oldIndex=Array.prototype.indexOf.call(previous.parentElement.children,previous);
  const from=group.children[oldIndex];
  if(!from||from===current)return;
  const a=from.getBoundingClientRect(),b=current.getBoundingClientRect(),box=group.getBoundingClientRect();
  if(!a.width||!b.width||Math.abs(a.top-b.top)>1)return; // never fly across wrapped rows
  const last=group.querySelector('.lab-slider');
  if(last){active.get(last)?.cancel();last.remove()}
  const plate=document.createElement('i');
  plate.className='lab-slider';plate.setAttribute('aria-hidden','true');
  Object.assign(plate.style,{left:b.left-box.left+group.scrollLeft+'px',top:b.top-box.top+'px',
   width:b.width+'px',height:b.height+'px',borderRadius:getComputedStyle(current).borderRadius});
  group.append(plate);
  const animation=play(plate,[{transform:`translateX(${a.left-b.left}px) scaleX(${a.width/b.width})`},
   {transform:'none'}],160,'lab-segment');
  const remove=()=>plate.remove();
  if(animation)animation.finished.then(remove,remove);else remove()
 }
 function datePicked(el){
  play(el,[{backgroundColor:'var(--surface)'},{backgroundColor:'var(--primary-bg)'}],140,'lab-date')
 }
 // Adapted from lucide-animated calendar-check, calendar-days, play,
 // chart-column-increasing and flask (pqoqubbw/icons c7324af9).
 /*
  MIT License

  Copyright (c) 2024-2026 pqoqubbw

  Permission is hereby granted, free of charge, to any person obtaining a copy
  of this software and associated documentation files (the "Software"), to deal
  in the Software without restriction, including without limitation the rights
  to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
  copies of the Software, and to permit persons to whom the Software is
  furnished to do so, subject to the following conditions:

  The above copyright notice and this permission notice shall be included in all
  copies or substantial portions of the Software.

  THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
  IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
  FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
  AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
  LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
  OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
  SOFTWARE.
 */
 function selectTab(link){
  for(const a of active.values())if(a.id==='lab-tab')a.cancel();
  if(!allowed?.matches||document.hidden||!link)return;
  const svg=link.querySelector('svg');
  if(!svg)return;
  const move=(target,frames,ms)=>play(target,frames,ms,'lab-tab','ease-in-out');
  if(link.hash==='#execute'){
   move(svg,[{transform:'none'},{offset:.2,transform:'translateX(-1px) rotate(-6deg)'},
    {offset:.5,transform:'translateX(2px)'},{transform:'none'}],200)
  }else if(link.hash==='#runs'){
   move(svg,[0,5,-3,0].map(angle=>({transform:'rotate('+angle+'deg)'})),210)
  }else{
   // Keep the calendar frame or chart axes still. Each detail has unit length.
   const dots=link.hash==='#calendar';
   svg.querySelectorAll('path[pathLength]').forEach((mark,i)=>{
    const start=i*.13;
    const initial=dots?{opacity:1}:{opacity:.35,strokeDasharray:'1 1',strokeDashoffset:1};
    const end=dots?{opacity:1}:{opacity:1,strokeDasharray:'1 1',strokeDashoffset:0};
    move(mark,[initial,{...initial,offset:start},...(dots?[{opacity:.3,offset:start+.3}]:[]),
     {...end,offset:start+.72},end],210)
   })
  }
 }
 function page(el){
  play(el,[{opacity:.6,translate:'0 4px'},{opacity:1,translate:'none'}],160,'lab-page')
 }
 // Remember the rendered view, not render calls (polls, edits and focus events).
 // A link to another document can also enter once, without capturing the old page.
 function route(){
  const activation=globalThis.navigation?.activation;
  let previous=activation?.from&&activation.navigationType==='push'?null:undefined;
  return (key,el)=>{
   if(previous!==undefined&&previous!==key)page(el);
   previous=key
  }
 }
 function calendar(el,direction){
  // Narrow calendars have only 5px of space outside the date grid.
  const distance=globalThis.innerWidth<=370?4:8;
  const translate=direction?Math.sign(direction)*distance+'px 0':'0 4px';
  play(el,[{opacity:.5,translate},{opacity:1,translate:'none'}],180,'lab-calendar')
 }
 function chart(el){
  // Keep axes, mark positions and error ranges fixed throughout the reveal.
  play(el,[{opacity:.28},{opacity:1}],220,'lab-chart')
 }
 function enter(el){
  play(el,[{opacity:.35,translate:'0 -4px'},{opacity:1,translate:'none'}],150)
 }
 // FLIP by step key. The editor rebuilds the nodes, while the quick list
 // moves existing ones. Measure relative to the list to exclude scrolling.
 function beforeMove(list,selector){
  if(!allowed?.matches||!list.animate)return ()=>{};
  const top=list.getBoundingClientRect().top;
  const rows=Array.from(list.querySelectorAll(selector));
  const before=new Map(rows.map(el=>[el.dataset.key,el.getBoundingClientRect().top-top]));
  for(const el of rows)active.get(el)?.cancel();
  return ()=>{
   const origin=list.getBoundingClientRect().top;
   const moves=Array.from(list.querySelectorAll(selector),el=>[el,before.get(el.dataset.key)-(el.getBoundingClientRect().top-origin)]);
   for(const [el,dy] of moves){
    if(!Number.isFinite(dy)||Math.abs(dy)<1)continue;
    // Long drags and tall expanded steps must not fly across the window.
    const offset=Math.abs(dy)>180?Math.sign(dy)*14:dy;
    play(el,[{translate:'0 '+offset+'px'},{translate:'none'}],195)
   }
  }
 }
 return {enter,beforeMove,route,page,calendar,chart,selectTab,segment,datePicked}
})();

// Compare form values, including changes reverted by the user, without storing drafts on disk.
const modalGuard=(()=>{
 const form=document.getElementById('modal');
 const prompt=document.createElement('dialog');
 prompt.id='discard-dialog';
 prompt.setAttribute('aria-labelledby','discard-title');
 prompt.innerHTML=`<h2 id="discard-title">放弃未保存的修改？</h2><p class="sub">关闭后，本次修改将丢失。</p>
   <div class="row end"><button type="button" class="btn" value="discard">放弃修改</button>
   <button type="button" class="btn primary" value="edit" autofocus>继续编辑</button></div>`;
 document.body.append(prompt);
 let initial;
 const values=()=>JSON.stringify(Array.from(form.querySelectorAll('input,textarea,select'),el=>
   el.matches('[type=checkbox],[type=radio]')?el.checked:el.value));
 const dirty=()=>form.open&&values()!==initial;
 function close(){
   if(!dirty())return form.close();
   if(!prompt.open)prompt.showModal();
 }
 prompt.addEventListener('click',e=>{
   const button=e.target.closest('button');
   if(!button)return;
   prompt.close();
   if(button.value==='discard')form.close();
 });
 form.addEventListener('cancel',e=>{e.preventDefault();close()});
 window.addEventListener('beforeunload',e=>{
   if(dirty()){e.preventDefault();e.returnValue=true}
 });
 return {close,show(){
   initial=values();
   if(!form.open)form.showModal();
   else form.querySelector('input:not([type=hidden]),textarea,select,[data-a=close]')?.focus();
   form.scrollTop=0;
 }};
})();

// The visual viewport may stay smaller than the layout after the keyboard
// closes or an installed app resumes. Sheets and navigation need its bottom
// even when the active element is a button, or the dialog itself.
(()=>{
 const view=window.visualViewport;
 if(!view||!(matchMedia('(any-pointer:coarse)').matches||navigator.standalone))return;
 const root=document.documentElement;
 let frame;
 function align(){
  const usable=view.height>0&&Math.abs(view.scale-1)<.02;
  const height=view.height,offset=Math.max(0,view.offsetTop);
  if(root.toggleAttribute('data-visual-viewport',usable)){
   root.style.setProperty('--visible-height',height+'px');
   root.style.setProperty('--visible-bottom',height+offset+'px')
  }else{
   root.style.removeProperty('--visible-height');
   root.style.removeProperty('--visible-bottom')
  }
  const field=document.activeElement;
  const panel=field?.matches('input,textarea,select')&&
    field.closest('#run-form[open],#modal[open],#ws-panel[open],#lab-settings[open],#file-pop[open],.show-inspector #inspector');
  const editing=panel&&usable;
  root.toggleAttribute('data-short-sheet',!!editing&&height<320);
  root.toggleAttribute('data-keyboard',!!editing&&innerHeight-height>80);
  if(!editing||!field.getClientRects().length)return;
  const scroller=field.closest('.modal-body,.lab-body');
  const box=scroller&&scroller.scrollHeight>scroller.clientHeight&&getComputedStyle(scroller).overflowY!=='visible'?scroller:panel;
  const r=box.getBoundingClientRect(),target=field.getBoundingClientRect();
  let top=Math.max(r.top,view.offsetTop),bottom=Math.min(r.bottom,view.offsetTop+view.height);
  const title=panel.querySelector('form>.between:first-child,.insTitle');
  const actions=panel.querySelector('.form-actions,.insFoot');
  if(title&&getComputedStyle(title).position==='sticky')top=Math.max(top,title.getBoundingClientRect().bottom);
  if(actions&&getComputedStyle(actions).position==='sticky')bottom=Math.min(bottom,actions.getBoundingClientRect().top);
  const hint=field.id==='qr-project'&&field.getAttribute('aria-expanded')==='true'?panel.querySelector('#qr-projects'):
   field.id==='qr-find'?panel.querySelector('#qr-matches'):
   field.id==='plan-end'&&field.hasAttribute('aria-invalid')&&panel.querySelector('#deadline-help small');
  const end=hint?hint.getBoundingClientRect().bottom:target.bottom;
  if(target.top<top)box.scrollTop+=target.top-top-8;
  else if(end>bottom)box.scrollTop+=Math.min(target.top-top,end-bottom+8)
 }
 function update(){
  cancelAnimationFrame(frame);
  frame=requestAnimationFrame(align)
 }
 document.addEventListener('input',e=>{if(e.target.matches?.('.qr-name input,#qr-project,#qr-find'))update()});
 document.addEventListener('focusin',update);
 document.addEventListener('focusout',update);
 document.addEventListener('visibilitychange',update);
 addEventListener('pageshow',update);
 addEventListener('resize',update);
 addEventListener('orientationchange',update);
 view.addEventListener('resize',update);
 view.addEventListener('scroll',update);
 align()
})();

// Bind every API call to the workspace that rendered this page, even after another tab logs in.
const labAccount=Object.freeze({username:document.body.dataset.username,admin:document.body.dataset.admin==='true',scope:document.body.dataset.scope});
const primaryExperiment=document.body.dataset.primary;
const experimentId=new URLSearchParams(location.search).get('experiment')??primaryExperiment;
const experimentQuery='?experiment='+encodeURIComponent(experimentId);
function notifyLoginChange(){
  try{sessionStorage.removeItem('lab-project-view')}catch{}
  try{localStorage.setItem('lab-auth-event',crypto.randomUUID())}catch{}
}
function lockSession(){
  if(document.getElementById('lab-session-lock'))return;
  document.documentElement.classList.add('lab-locked');
  const dialog=document.createElement('dialog');
  dialog.id='lab-session-lock';
  dialog.innerHTML='<h2>登录状态已变化</h2><p>为保护记录，此页面已锁定。请重新打开工作区。</p><a class="btn primary" href="/">重新打开</a>';
  dialog.addEventListener('cancel',e=>e.preventDefault());
  document.body.append(dialog);
  dialog.showModal();
}
addEventListener('storage',e=>{if(e.key==='lab-auth-event')lockSession()});
addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
async function labFetch(path,options={}){
  const headers=new Headers(options.headers);
  headers.set('X-Lab-Scope',labAccount.scope);
  if(/^\/api\/(workspace|import|timers)\b/.test(path))headers.set('X-Lab-Experiment',experimentId);
  const r=await fetch(path,{...options,headers});
  if(r.status===401||r.status===403&&r.headers.get('X-Lab-Session')==='changed')lockSession();
  return r;
}
