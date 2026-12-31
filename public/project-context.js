'use strict';
// Tab-local view preferences only. Never cache records, chart payloads or forms.
// Login changes invalidate even a previous account's back/forward entries.
function projectContext(scope){
 const key='lab-project-view';
 const login=()=>{try{return localStorage.getItem('lab-auth-event')}catch{return null}};
 const auth=login();
 const owns=saved=>!!scope&&saved?.scope===scope&&saved.auth===auth&&auth===login();
 const bookmark=project=>({scope,auth,project});
 let state={};
 try{
  const saved=JSON.parse(sessionStorage.getItem(key));
  if(owns(saved)&&saved.state&&typeof saved.state==='object'&&!Array.isArray(saved.state))state=saved.state;
  else sessionStorage.removeItem(key)
 }catch{}
 function persist(){
  if(!scope||auth!==login())return;
  try{sessionStorage.setItem(key,JSON.stringify({scope,auth,state}))}catch{}
 }
 // Restore by the card's experiment and control, never by list position.
 // "More" links reside in a dialog, so remember the underlying card trigger.
 function capture(board,element){
  const item=element?.closest('a,button');
  if(!item||!board.contains(item))return;
  const link=item.getAttribute('href');
  const id=item.dataset.id||item.closest('.run-card')?.querySelector('[data-do=manage]')?.dataset.id;
  state.position={y:window.scrollY,href:link,id,action:item.dataset.do};
  persist()
 }
 function restore(board){
  const pos=state.position;
  if(!pos)return;
  delete state.position;persist();
  const target=Array.from(board.querySelectorAll('a,button')).find(el=>pos.href?
   el.getAttribute('href')===pos.href:pos.action&&el.dataset.id===pos.id&&el.dataset.do===pos.action);
  if(!target||!Number.isFinite(pos.y))return;
  target.focus({preventScroll:true});
  window.scrollTo({top:pos.y,behavior:'instant'});
  const box=target.getBoundingClientRect();
  if(box.bottom<0||box.top>window.innerHeight)target.scrollIntoView({block:'center'})
 }
 return {state,persist,capture,restore,owns,bookmark}
}

// Use the same display identity everywhere, including tasks in a filtered view.
function experimentNames(runs){
 const counts=new Map(),prefixes=new Set(),collisions=new Set();
 for(const {id,name,deleted} of runs){
  if(deleted)continue;
  counts.set(name,(counts.get(name)||0)+1);
  const prefix=id.slice(0,8);
  if(prefixes.has(prefix))collisions.add(prefix);
  prefixes.add(prefix)
 }
 return run=>{
  if(!(counts.get(run.name)>1))return run.name;
  const prefix=run.id.slice(0,8);
  return run.name+' · '+(collisions.has(prefix)?run.id:prefix)
 }
}
