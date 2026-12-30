// A horizontal touch only reveals actions. The existing click handlers still
// own confirmation, version checks and undo, even after a full-width swipe.
(()=>{
 'use strict';
 let open,drag,swiped;
 function settle(row,show){
  const rail=row.querySelector('.swipe-actions');
  row.classList.remove('swipe-dragging');
  if(show){
   row.style.setProperty('--slide',-rail.offsetWidth+'px');
   // Keep the subject visible even if the original title has slid offscreen.
   row.dataset.swipeLabel=row.querySelector('.run-name b')?.textContent||
    row.querySelector('[data-prop=name]')?.value.trim()||'步骤 '+row.querySelector('.qr-grip').textContent
  }else{
   row.style.removeProperty('--slide');
   delete row.dataset.swipeLabel
  }
  rail.inert=!show;
  open=show?row:null
 }
 function close(){
  if(drag)settle(drag.row,false);
  else if(open)settle(open,false);
  drag=null
 }
 document.addEventListener('pointerdown',e=>{
  swiped=null;
  const row=e.target.closest('.swipe-row');
  if(drag||row!==open)close();
  if(!row||e.pointerType!=='touch'||!e.isPrimary||e.clientX<24||innerWidth-e.clientX<24)return;
  // Leave native pickers, text selection and the sorting handle alone.
  if(e.target.closest('select,input:focus,.qr-grip'))return;
  drag={row,id:e.pointerId,x:e.clientX,y:e.clientY,started:false}
 },true);
 document.addEventListener('pointermove',e=>{
  if(!drag||drag.id!==e.pointerId)return;
  const {row,x,y}=drag,dx=x-e.clientX,dy=Math.abs(y-e.clientY);
  if(!drag.started){
   if(Math.max(Math.abs(dx),dy)<12)return;
   if(Math.abs(dx)<dy*1.5||(!open&&dx<0)){drag=null;return}
   drag.started=true;
   drag.width=row.querySelector('.swipe-actions').offsetWidth;
   row.classList.add('swipe-dragging');
   swiped=row
  }
  const distance=Math.min(drag.width,Math.max(0,(open?drag.width:0)+dx));
  row.style.setProperty('--slide',-distance+'px')
 },{passive:true});
 document.addEventListener('pointerup',e=>{
  if(!drag||drag.id!==e.pointerId)return;
  if(drag.started)settle(drag.row,drag.x-e.clientX>=(open?-32:48));
  drag=null
 });
 document.addEventListener('pointercancel',close);
 document.addEventListener('click',e=>{
  // Some browsers synthesize a click on the original link after a drag.
  if(swiped?.contains(e.target)&&e.detail){
   swiped=null;e.preventDefault();e.stopImmediatePropagation();return
  }
  if(!open)return;
  if(open.contains(e.target)&&!e.target.closest('.swipe-actions')){
   e.preventDefault();e.stopImmediatePropagation()
  }
  close()
 },true);
 // A foreground alert must receive the first Escape, even if it opened
 // while a swipe was exposed. Let focus move between visible actions.
 document.addEventListener('focusin',e=>{
  if(open&&!open.querySelector('.swipe-actions').contains(e.target))close()
 });
 document.addEventListener('keydown',e=>{
  if(!open)return;
  if(e.key==='Escape'){
   e.preventDefault();e.stopPropagation();
   open.querySelector('.run-more,.qr-summary')?.focus({preventScroll:true})
  }else if(open.querySelector('.swipe-actions').contains(e.target))return;
  close()
 },true);
 document.addEventListener('scroll',close,true);
 document.addEventListener('visibilitychange',close);
 addEventListener('resize',close);
 addEventListener('hashchange',close)
})();
