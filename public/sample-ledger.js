'use strict';
// A live, read-only view of the selected execution revisions, not another store.
const sampleLedger=(()=>{
 const stamp=value=>value?safe(value.replace('T',' ')):'—';
 const count=30;
 function identity(data,row){
  return JSON.stringify([row[7],row[data.samples.group],row[data.samples.sample]])
 }
 function timing(info){
  if(!info)return '';
  return `<div class="sample-times">${[['计划',info.planned],['观测',info.observed],['登记',info.recorded],['更新',info.updated]]
   .map(([k,v])=>`<span>${k} <time>${stamp(v)}</time></span>`).join('')}</div>`
 }
 function history(row){
  return `<button class="action sample-history" type="button" data-do="taskHistory" data-id="${safe(row[7])}" data-key="${safe(row[8])}">${icon('history')} 原记录</button>`
 }
 function ledger(data,indices,page){
  const s=data.samples,groups=new Map(),keys=new Set();
  let total=0;
  for(const i of indices){
   const row=data.rows[i],info=data.sources[i];
   if(!info.rowId)continue;
   const key=identity(data,row);
   if(!groups.has(key))groups.set(key,{i,rows:0,readings:0});
   const sample=groups.get(key);
   keys.add(row[s.group]);sample.rows++;total++;
   if(row[info.metric]!=='')sample.readings++;
   const last=data.sources[sample.i];
   if((info.observed||info.recorded)>=(last.observed||last.recorded))sample.i=i
  }
  const pages=Math.max(1,Math.ceil(groups.size/count));
  page=Math.min(page,pages-1);
  const line=({i,rows,readings})=>{
   const row=data.rows[i],info=data.sources[i],metric=info.metric;
   const note=readings===rows?'':`<span class="sample-gap">${rows-readings} 待补</span>`;
   const result=row[metric]===''?'—':safe(row[metric])+' '+safe(data.columns[metric].unit);
   return `<button class="sample-card" type="button" data-sample-index="${i}" aria-haspopup="dialog">
    <span class="sample-badge">${icon('samples')}</span>
    <span><strong>${safe(row[s.sample])}</strong>
    <small>${safe(row[s.group]||'未分组')} · ${rows} 条 ${note}</small>
    ${data.runId?'':'<small>'+safe(data.runLabels[row[7]])+'</small>'}</span>
    <span class="sample-latest"><b>${result}</b><small>${safe(data.columns[metric].name)}</small></span>${icon('chevron')}
   </button>`
  };
  return `<div class="between"><b>${keys.size} 组 · ${groups.size} 份样品</b><small class="sub">共 ${total} 条 · 最近记录</small></div>
   <div class="sample-cards">${[...groups.values()].slice(page*count,(page+1)*count).map(line).join('')||
     '<p class="dash-empty">当前没有样品。请先填写多样品读数，或调整筛选。</p>'}</div>
   ${pages>1?`<div class="row end"><button class="btn" data-dc="prev" ${page?'':'disabled'}>上一页</button>${page+1} / ${pages}<button class="btn" data-dc="next" ${page+1===pages?'disabled':''}>下一页</button></div>`:''}`
 }
 function show(data,indices,metric,opener,runs=[]){
  if(!data?.source||!data.sources||!indices.length||document.getElementById('sample-origin'))return;
  const s=data.samples,dlg=document.createElement('dialog');
  const sample=metric==null;
  const title=sample?data.rows[indices[0]][s.sample]:'数据来源';
  dlg.id='sample-origin';
  dlg.setAttribute('aria-labelledby','sample-origin-title');
  dlg.innerHTML=`<div class="between"><h2 id="sample-origin-title">${safe(title)}</h2>
   <button class="btn only" type="button" data-dismiss aria-label="关闭" autofocus>${icon('x')}</button></div>
   <p class="sub">${indices.length} 条${sample?'记录':'原始明细'} · 北京时间</p><div class="origin-list"></div>
   <button type="button" data-more class="action">显示更多</button>`;
  const more=dlg.querySelector('[data-more]');
  let cursor=0;
  const active=new Map(runs.filter(r=>!r.deleted&&r.state==='active').map(r=>[r.id,r]));
  function correction(i,row,info,m,sampleId){
   const run=active.get(row[7]),fieldId=data.fieldMap?.[i]?.[m];
   if(!run||row[3]!=='已完成'||!run.items.some(item=>item.step&&item.key===row[8]))return '';
   if(info.rowId?info.metric!==m:!fieldId)return '';
   const col=data.columns[m];
   return `<button type="button" class="action sample-correct" data-do="correctReading"
     data-id="${safe(row[7])}" data-key="${safe(row[8])}" data-version="${safe(row[6])}"
     data-row-id="${safe(info.rowId)}" data-field-id="${safe(fieldId)}" data-sample="${safe(sampleId)}"
     data-label="${safe(col.name)}" data-unit="${safe(col.unit)}" data-value="${safe(row[m])}"
     aria-label="更正${safe(sampleId||row[1])}的${safe(col.name)}读数" aria-haspopup="dialog">${icon('edit')}更正</button>`
  }
  function append(){
   const rows=indices.slice(cursor,cursor+count).map(i=>{
    const row=data.rows[i],info=data.sources[i],m=metric??info.metric;
    const sampleId=info.rowId?[row[s.group],row[s.sample],row[s.repeat]?'重复 '+row[s.repeat]:''].filter(Boolean).join(' · '):'';
    return `<article><small>${safe(data.runLabels[row[7]])}</small><h3>${safe(row[1])} · ${safe(row[6])}</h3>
      ${sampleId?'<p>'+safe(sampleId)+'</p>':''}
      <div class="between"><span>${safe(data.columns[m].name)}</span><strong>${safe(row[m]===''?'—':row[m])} ${safe(data.columns[m].unit)}</strong></div>
      ${timing(info)}<div class="between origin-actions"><small>${safe(row[3])}${row[4]==='是'?' · 异常':''}</small>
       ${history(row)}${correction(i,row,info,m,sampleId)}</div></article>`
   });
   const list=dlg.querySelector('.origin-list');
   list.insertAdjacentHTML('beforeend',rows.join(''));
   if(cursor)list.children[cursor]?.querySelector('button')?.focus({preventScroll:true});
   cursor+=rows.length;more.hidden=cursor>=indices.length
  }
  append();more.onclick=append;
  function close(){
   if(!dlg.isConnected)return;
   removeEventListener('hashchange',close);
   if(dlg.open)dlg.close();
   dlg.remove();
   if(opener.isConnected&&!document.querySelector('#run-form[open]'))opener.focus({preventScroll:true})
  }
  dlg.addEventListener('click',e=>{
   if(e.target.closest('[data-dismiss],.sample-history,.sample-correct'))close()
  });
  addEventListener('hashchange',close);
  dlg.addEventListener('close',close,{once:true});
  document.body.append(dlg);dlg.showModal()
 }
 function open(data,indices,index,opener,runs){
  const id=identity(data,data.rows[index]);
  const selected=indices.filter(i=>data.sources[i].rowId&&identity(data,data.rows[i])===id);
  show(data,selected,null,opener,runs)
 }
 return {ledger,show,open,timing,history}
})();
