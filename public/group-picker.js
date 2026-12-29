'use strict';
// Keep a local selection until Apply. The numeric key matches the chart's
// grouping rules, while the original cell text survives a round trip.
function openGroupPicker({data,group,values=[],onApply}){
 if(document.getElementById('dc-group-dialog'))return;
 const column=data.columns[group],key=v=>LabData.groupKey(v,column.type);
 const label=v=>group===7&&data.runLabels&&Object.hasOwn(data.runLabels,v)?data.runLabels[v]:v||'（空白）';
 const byKey=new Map(),picked=new Map(values.map(v=>[key(v),v]));
 for(const row of data.rows){
  const value=row[group],k=key(value);
  if(!byKey.has(k))byKey.set(k,{key:k,value,index:byKey.size,count:0});
  byKey.get(k).count++
 }
 const items=[...byKey.values()];
 const opener=document.activeElement,dialog=document.createElement('dialog');
 dialog.id='dc-group-dialog';
 dialog.setAttribute('aria-labelledby','dc-group-title');
 dialog.setAttribute('aria-describedby','dc-group-help');
 dialog.innerHTML=`<div class="between">
   <h2 id="dc-group-title">批量选组</h2>
   <button type="button" class="btn only" id="dc-group-close" aria-label="关闭选组">${icon('x')}</button></div>
  <p id="dc-group-help" class="sub">共 ${items.length} 组，按勾选顺序对比。不选则显示全部。</p>
  <input type="search" id="dc-group-search" aria-label="搜索组名" placeholder="搜索组名" autocomplete="off">
  <div class="between"><strong id="dc-group-count" role="status"></strong>
   <button class="btn ghost" type="button" id="dc-group-clear">清空选择</button></div>
  <div id="dc-group-chosen"></div>
  <div id="dc-group-results" role="group" aria-label="可选分组"></div>
  <div class="row end dc-group-actions">
   <button type="button" class="btn" id="dc-group-cancel">取消</button>
   <button type="button" class="btn primary" id="dc-group-apply">应用</button></div>`;
 const el=id=>dialog.querySelector('#dc-group-'+id);
 const search=el('search'),chosen=el('chosen'),results=el('results');
 // Keep the search box in place when the filtered list shrinks.
 results.style.setProperty('--list-height',Math.min(items.length,8)*48+2+'px');
 const page=60;
 let matches=items,shown=0;
 function sync(){
  el('count').textContent='已选 '+picked.size+' / 8 组'+(picked.size===8?' · 已达上限':'');
  el('clear').disabled=!picked.size;
  chosen.innerHTML=[...picked].map(([k,v],i)=>{
   const absent=!byKey.has(k),text=safe(label(v)+(absent?'（本表缺失）':''));
   return `<button type="button" data-group-remove="${i}" class="${absent?'absent':''}" aria-label="移除 ${text}" title="${text}">${dataChart.swatch?.(i)??''}<span>${text}</span>${icon('x')}</button>`
  }).join('');
  for(const box of results.querySelectorAll('[data-group-item]')){
   box.checked=picked.has(items[box.dataset.groupItem].key);
   box.disabled=!box.checked&&picked.size>=8
  }
 }
 function more(){
  el('more')?.remove();
  const batch=matches.slice(shown,shown+page);
  shown+=batch.length;
  results.insertAdjacentHTML('beforeend',batch.map(({value,index,count})=>{
   const text=safe(label(value));
   return `<label><input type="checkbox" data-group-item="${index}"><span title="${text}">${text}</span><small>${count} 行</small></label>`
  }).join('')+(shown<matches.length?`<button type="button" class="btn ghost" id="dc-group-more">显示更多（剩余 ${matches.length-shown} 组）</button>`:''));
  if(!shown)results.innerHTML='<p class="dash-empty" role="status">没有匹配的分组</p>';
  sync()
 }
 search.addEventListener('input',()=>{
  const q=search.value.toLowerCase();
  matches=q?items.filter(item=>label(item.value).toLowerCase().includes(q)):items;
  shown=0;results.replaceChildren();results.scrollTop=0;more()
 });
 results.addEventListener('change',e=>{
  const box=e.target,item=items[box.dataset.groupItem];
  if(!item)return;
  if(!box.checked)picked.delete(item.key);
  else if(picked.size<8)picked.set(item.key,item.value);
  sync();
  if(box.checked)chosen.scrollTop=chosen.scrollHeight
 });
 function close(){
  removeEventListener('hashchange',close);
  dialog.close();dialog.remove();
  if(opener?.isConnected)opener.focus({preventScroll:true})
 }
 dialog.addEventListener('cancel',e=>{e.preventDefault();close()});
 dialog.addEventListener('click',e=>{
  const b=e.target.closest('button');
  if(!b)return;
  if(b===el('cancel')||b===el('close'))return close();
  if(b===el('apply')){
   const next=[...picked.values()];
   close();
   if(next.length!==values.length||next.some((v,i)=>v!==values[i]))onApply(next);
   return
  }
  if(b===el('more')){
   const index=matches[shown].index;
   more();
   (results.querySelector(`[data-group-item="${index}"]:not(:disabled)`)||el('more')||search).focus();return
  }
  if(b===el('clear')){picked.clear();sync();search.focus();return}
  const i=Number(b.dataset.groupRemove);
  if(Number.isInteger(i)){
   picked.delete([...picked.keys()][i]);sync();
   (chosen.children[i]||chosen.lastElementChild||search).focus()
  }
 });
 addEventListener('hashchange',close);
 more();
 if(matchMedia('(pointer:fine)').matches)search.autofocus=true;
 document.body.append(dialog);dialog.showModal()
}
