'use strict';
// Only this picker owns the selection. Project filters on the dashboard and
// the review's saved sources must never change when browsing other batches.
function chooseProjectBatches({runs,project,nameOf,states,showForm,options,onOpen}){
 const available=runs.filter(x=>!x.deleted);
 if(!project||available.length<2||!available.some(x=>x.project===project))return;
 const names=Array.from(new Set(available.map(x=>x.project)));
 const entries=available.map(x=>{
  const name=nameOf(x);
  const details=[x.project!==project&&x.project,x.record,states[x.state]].filter(Boolean).join(' · ');
  const text=[name,x.record,x.project,x.id].join(' ').toLowerCase();
  return {id:x.id,project:x.project,name,details,text}
 });
 const byId=new Map(entries.map(x=>[x.id,x]));
 const selection=[];
 showForm('对比批次',`<div id="batch-picker">
  <div class="batch-filter">
   <input type="search" id="batch-search" placeholder="实验名或批次" aria-label="搜索实验或批次" autocomplete="off">
   <select id="batch-scope" aria-label="选择批次所在项目">${options([['','全部项目'],...names.map(p=>[p,p])],project)}</select>
  </div>
  <div id="batch-choices" role="group" aria-label="选择 2 至 4 个批次">
   ${entries.map(x=>`<label><input type="checkbox" value="${safe(x.id)}">
    <span><strong>${safe(x.name)}</strong><small>${safe(x.details)}</small></span><b hidden>基准</b></label>`).join('')}
   <p class="sub" id="batch-empty" hidden>没有匹配的批次</p>
   <button type="button" class="action" id="batch-all" hidden>查看全部项目</button>
   <p class="sub" id="batch-kept" hidden>其他已选</p>
  </div>
  <div class="batch-footer form-actions">
   <span class="sub" id="batch-hint">选择 2–4 个批次</span>
   <label id="batch-baseline" hidden>基准<select id="batch-base" aria-label="更换基准批次"></select></label>
   <a class="btn primary" id="batch-open" aria-disabled="true">开始对比</a>
  </div>
 </div>`);
 const $=id=>document.getElementById('batch-'+id);
 const scope=$('scope'),search=$('search'),list=$('choices'),base=$('base'),open=$('open');
 const total=document.createElement('small');
 total.setAttribute('role','status');
 document.getElementById('run-title').append(total);
 const boxes=Array.from(list.querySelectorAll('input'));
 function refresh(){
  const term=search.value.trim().toLowerCase();
  let matches=0,kept=0;
  for(const box of boxes){
   const x=byId.get(box.value),label=box.parentElement;
   const matchesFilter=(!scope.value||scope.value===x.project)&&x.text.includes(term);
   if(matchesFilter)matches++;
   else if(box.checked)kept++;
   label.hidden=!matchesFilter&&!box.checked;
   label.classList.toggle('batch-extra',!matchesFilter&&box.checked);
   label.querySelector('b').hidden=x.id!==selection[0];
   box.disabled=!box.checked&&selection.length>=4
  }
  $('kept').hidden=!kept;
  $('empty').hidden=matches>0;
  $('all').hidden=!scope.value||names.length<2||matches>1||selection.length>=2;
  total.textContent=selection.length===4?'已达上限 4/4':`已选 ${selection.length}/4`;
  $('hint').hidden=!!selection.length;
  $('baseline').hidden=!selection.length;
  base.innerHTML=options(selection.map(id=>{
   const x=byId.get(id);
   return [id,x.project===project?x.name:x.project+' / '+x.name]
  }),selection[0]);
  base.disabled=selection.length<2;
  if(selection.length<2){
   open.removeAttribute('href');open.setAttribute('aria-disabled','true')
  }else{
   // The existing report uses its first experiment as the reference.
   const params=new URLSearchParams({experiment:selection[0]});
   for(const id of selection.slice(1))params.append('compare',id);
   open.href='/archive.html?'+params+'#report';
   open.removeAttribute('aria-disabled')
  }
 }
 search.oninput=scope.onchange=()=>{refresh();list.scrollTop=0};
 $('all').onclick=()=>{
  scope.value='';refresh();list.scrollTop=0;
  scope.focus({preventScroll:true})
 };
 list.onchange=e=>{
  const box=e.target,index=selection.indexOf(box.value);
  if(box.checked&&index<0&&selection.length<4)selection.push(box.value);
  else if(!box.checked&&index>=0)selection.splice(index,1);
  else box.checked=index>=0;
  refresh();
  if(box.parentElement.hidden)scope.focus({preventScroll:true})
 };
 base.onchange=()=>{
  const index=selection.indexOf(base.value);
  if(index>0)selection.unshift(...selection.splice(index,1));
  refresh()
 };
 open.onclick=e=>{
  if(selection.length<2||!open.hasAttribute('href')){e.preventDefault();return}
  if(!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey)onOpen()
 };
 refresh()
}
