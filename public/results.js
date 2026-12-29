'use strict';
// Fixed runs are opened in a separate dialog so the live chart and any unsaved
// controls underneath stay exactly as the user left them.
const resultUI=(()=>{
 const time=t=>new Date(t+28800000).toISOString().slice(0,16).replace('T',' ');
 const source=r=>safe(r.sourceName)+(r.sourceVersion?' · v'+r.sourceVersion:'');
 const basis=({config:c,columns})=>safe(LabData.label(columns[c.y]))+' · '+
  ({raw:'原始值',mean:'按行均值',sample:'按样品均值'})[c.aggregate]+(c.error==='none'?'':' ± '+c.error.toUpperCase());
 function modal(api){
  const dlg=document.createElement('dialog');
  dlg.id='result-dialog';dlg.setAttribute('aria-labelledby','result-title');
  dlg.innerHTML=`<div class="between"><h2 id="result-title"></h2>
   <button class="btn only" aria-label="关闭" data-exit>${icon('x')}</button></div>
   <p class="bad" role="alert"></p><section class="stack result-body"></section>`;
  document.body.append(dlg);
  const box=dlg.querySelector('section'),alert=dlg.querySelector('[role=alert]');
  const close=()=>dlg.close();
  dlg.querySelector('[data-exit]').onclick=close;
  dlg.addEventListener('click',dataChart.inspect);
  dlg.addEventListener('keydown',dataChart.inspect);
  addEventListener('hashchange',close);
  dlg.addEventListener('close',()=>{removeEventListener('hashchange',close);dlg.remove()},{once:true});
  function page(title,html){
   dlg.querySelector('h2').textContent=title;
   box.innerHTML=html;alert.textContent='';dlg.scrollTop=0;
   if(!dlg.open)dlg.showModal()
  }
  async function run(fn){
   if(box.inert)return;
   box.inert=true;
   try{await fn()}catch(e){alert.textContent=e.message;dlg.scrollTop=0}
   finally{box.inert=false}
  }
  const get=id=>api('?id='+encodeURIComponent(id),null,'results');
  const post=payload=>api('',payload,'results');
  function details(r){
   if(!dlg.isConnected)return;
   const {config:c,columns,rows,analysis,filter:f,links}=r;
   const scope=[f.query?'搜索「'+f.query+'」':'',f.matchColumn<0?'':LabData.label(columns[f.matchColumn])+' = '+(f.matchValue||'空值'),
    f.sort<0?'':LabData.label(columns[f.sort])+(f.asc?'升序':'降序'),c.groupValues?.join('、')].filter(Boolean);
   page(r.name,`<div class="sub">${source(r)} · ${time(r.stamp)} 北京时间</div>
    <div class="between"><b>${rows.length} 行 · ${basis(r)}</b><button class="btn" data-csv>${icon('down')} 明细 CSV</button></div>
    ${scope.length?'<small class="sub">'+safe(scope.join(' · '))+'</small>':''}
    <div class="row"><button class="action" data-list>‹ 已存结果</button>
     <a class="action" href="/office.html?result=${encodeURIComponent(r.id)}">${icon('table')} 工作簿</a>
     <a class="action" href="/office.html?kind=doc&amp;result=${encodeURIComponent(r.id)}">${icon('file')} 写入文档</a>
     ${links.length?`<button class="action" data-toggle>${r.include?'从报告移出':'加入实验报告'}${links.length>1?'（'+links.length+' 份）':''}</button>`:''}
     ${r.include&&links.length===1?`<a class="action" href="/archive.html?experiment=${encodeURIComponent(links[0])}#report">查看报告 ›</a>`:''}</div>
    <section class="stack dc-output"><h3 data-plot-title hidden>${safe(r.name)}</h3>
    ${dataChart.render(columns,rows,c,{frozen:analysis})}</section>
    <details><summary>纳入明细 · ${rows.length} 行</summary><div class="dc-scroll result-grid"><table><thead><tr><th>原行号</th>
    ${columns.map(k=>'<th>'+safe(LabData.label(k))+'</th>').join('')}</tr></thead><tbody></tbody></table></div>
    <button class="action" data-next>显示更多</button></details>`);
   let pos=0;
   const next=box.querySelector('[data-next]');
   function more(){
    const html=rows.slice(pos,pos+30).map((row,i)=>'<tr><td>'+(r.indices[pos+i]+1)+'</td>'+row.map(v=>'<td>'+safe(v)+'</td>').join('')+'</tr>');
    pos+=html.length;next.hidden=pos>=rows.length;box.querySelector('.result-grid tbody').insertAdjacentHTML('beforeend',html.join(''))
   }
   next.onclick=more;more();
   box.querySelector('[data-list]').onclick=()=>run(list);
   box.querySelector('[data-csv]').onclick=()=>{
    const a=document.createElement('a'),values=rows.map((row,i)=>[String(r.indices[i]+1),...row]);
    const blob=new Blob([LabData.csv({columns:[{name:'原行号',type:'number',unit:''},...columns],rows:values})],{type:'text/csv;charset=utf-8'});
    a.href=URL.createObjectURL(blob);a.download=r.name+'-明细.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
   };
   if(links.length)box.querySelector('[data-toggle]').onclick=()=>run(async()=>{
    const updated=await post({action:'report',id:r.id,include:!r.include});
    details({...r,...updated})
   })
  }
  async function list(){
   const {results}=await api('',null,'results');
   if(!dlg.isConnected)return;
   page('已存结果',results.map(r=>`<button class="result-link" data-result="${safe(r.id)}">
    <span><strong>${safe(r.name)}</strong><small>${source(r)} · ${time(r.stamp)}${r.include?' · 已加入报告':''}</small></span>${icon('chevron')}</button>`).join('')||
     '<p class="dash-empty">在图表下点「保存本次结果」，保留当时的图表和读数。</p>');
   for(const b of box.querySelectorAll('[data-result]'))b.onclick=()=>run(async()=>details(await get(b.dataset.result)))
  }
  return {box,page,list,post,run,details,get}
 }
 function start(api,data,{name,config},filter,runs){
  const result=LabResults.freeze(data,config,filter);
  const ids=result.links.filter(id=>runs.some(r=>r.id===id&&!r.deleted));
  const m=modal(api);
  m.page('保存本次结果',`<form class="stack">
   <p class="sub">${result.rows.length} 行 · ${basis(result)}<br>保留当前数据与图表，后续更正不会改动本次结果。</p>
   <label class="field">名称<input name="name" value="${safe(name.slice(0,100))}" maxlength="100" required></label>
   ${ids.length?`<label class="flex result-include"><input type="checkbox" name="include">加入${ids.length===1?'实验报告':ids.length+' 份关联实验报告'}</label>`:''}
   <div class="row end"><button type="submit" class="btn primary">${icon('save')} 保存结果</button></div></form>`);
  m.box.querySelector('form').onsubmit=e=>{
   e.preventDefault();
   const form=new FormData(e.target);
   m.run(async()=>{
    const saved=await m.post({action:'create',name:form.get('name').trim(),include:form.has('include'),
     source:data.source?data.runId?'run:'+data.runId:'all':'dataset:'+data.id,
     token:data.resultToken||String(data.version),config:result.config,filter:result.filter});
    m.details({...result,...saved})
   })
  }
 }
 return {start,list:async api=>{
  const m=modal(api);
  m.page('已存结果','<p class="sub">正在读取…</p>');
  await m.run(m.list)
 }}
})();
