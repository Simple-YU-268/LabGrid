'use strict';
// Fixed runs are opened in a separate dialog so the live chart and any unsaved
// controls underneath stay exactly as the user left them.
const resultUI=(()=>{
 const time=t=>new Date(t+28800000).toISOString().slice(0,16).replace('T',' ');
 const source=r=>safe(r.sourceName)+(r.source==='review'?' · '+r.links.length+' 批':r.sourceVersion?' · v'+r.sourceVersion:'');
 const basis=({config:c,columns})=>safe(LabData.label(columns[c.y]))+' · '+
  ({raw:'原始值',mean:'按行均值',sample:'按样品均值'})[c.aggregate]+(c.error==='none'?'':' ± '+c.error.toUpperCase());
 function download(r,data){
  const a=document.createElement('a'),blob=new Blob([LabData.csv(data)],{type:'text/csv;charset=utf-8'});
  a.href=URL.createObjectURL(blob);a.download=r.name+'-明细.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
 }
 // Preserve raw decimals, leading zeros, row IDs and the frozen record
 // revisions. Names, sample IDs and other text use the shared CSV escaping.
 function reviewRows({batches,metric:m,id,stamp}){
  const names=['项目','批次','实验 ID','角色','步骤','轮次','指标','单位','口径','组别','样品编号','重复编号','观测时间','原始读数',
   '标记异常','批次结果','样品数','有效行','记录版本','记录更新（北京时间）','行 ID','字段 ID','任务键','记录时流程版本','复盘时流程版本','实验版本','结果 ID','保存时间（北京时间）'];
  const columns=names.map(name=>({name,type:['原始读数','批次结果'].includes(name)?'number':'text'}));
  const rows=batches.flatMap((b,i)=>{
   const v=b.value;
   if(!v)return [];
   return v.readings.map(row=>[b.project,b.name,b.id,i?'对比':'基准',m.step,m.round,m.label,m.unit,
    m.type==='samples'?'样品等权均值':'单值',row.group,row.sample,row.repeat,row.observed,row.value,
    v.flagged?'是':'否',v.mean,m.type==='samples'?v.n:'',v.rows,v.version,time(v.stamp),row.id,v.fieldId,v.task,
    v.sourceDraft??'',b.draftVersion,b.version,id,time(stamp)].map(x=>String(x??'')))
  });
  return {columns,rows}
 }
 function reviewContent({batches,metric:m,note,sourceState,stamp,id}){
  const base=batches[0],samples=m.type==='samples';
  const number=n=>String(Number(n.toPrecision(7)));
  const unit=m.unit?' ('+safe(m.unit)+')':'';
  const group=samples?(m.group?'组别 '+safe(m.group):'未分组'):'单值';
  const label=b=>{
   const peers=batches.filter(p=>p!==b&&b.name===p.name&&b.project===p.project);
   const short=b.id.slice(0,8);
   return safe(b.name+(peers.length?' · '+(peers.some(p=>p.id.startsWith(short))?b.id:short):''))
  };
  const flag=v=>v?.flagged?`<span class="amber">${icon('flag')}异常</span>`:'';
  const overview=batches.map((b,i)=>{
   const v=b.value,diff=i&&v&&base.value?v.mean-base.value.mean:null;
   const delta=!i?'基准':!Number.isFinite(diff)?'—':diff===0?'持平':(diff>0?'+':'')+number(diff);
   return `<tr><th scope="row">${label(b)}<small>${safe(b.project)}</small></th>
    <td>${v?`<strong>${number(v.mean)}</strong>${samples?`<small>${v.n} 个样品 · ${v.rows} 行</small>`:''}${flag(v)}`:'无对应读数'}</td>
    <td>${delta}</td></tr>`
  }).join('');
  const count=batches.reduce((n,b)=>n+(b.value?.readings.length||0),0);
  const records=batches.filter(b=>b.value).map(b=>{
   const v=b.value;
   return `<section><h3>${safe(b.project)} / ${label(b)} ${flag(v)}</h3>
    <small>记录 v${v.version} · ${time(v.stamp)} 北京时间 · 流程 v${b.draftVersion}</small>
    <table class="result-review-table" aria-label="${label(b)}原始读数">
    <thead><tr>${samples?'<th>样品编号</th><th>观测时间</th>':''}<th>原始读数${unit}</th></tr></thead>
    <tbody>${v.readings.map(row=>`<tr>${samples?`<td>${safe(row.sample)}${row.repeat?'<small>重复 '+safe(row.repeat)+'</small>':''}</td>
     <td>${row.observed?safe(row.observed.replace('T',' ')):'—'}</td>`:''}<td>${safe(row.value)}</td></tr>`).join('')}</tbody></table></section>`
  }).join('');
  const unavailable=sourceState==='unavailable';
  const state=unavailable?'来源不可用，暂时无法重算。已保留当时的读数。':
   sourceState==='changed'?'来源已更新，以下为保存时的结果。':'与来源一致';
  return `<div class="between"><button class="action" data-list>‹ 已存结果</button>
    <span class="sub">${time(stamp)} 保存（北京）</span></div>
   <div class="between"><div><strong>${safe(m.label)}${unit}</strong>
    <small>${safe(m.step)} · 第 ${m.round} 轮 · ${group}</small></div>
    <button class="btn" data-csv>${icon('down')}明细 CSV</button></div>
   <div class="between"><span class="sub${sourceState==='current'?'':' amber'}">${state}</span>
    ${unavailable?'':`<a class="action" href="/archive.html?experiment=${encodeURIComponent(base.id)}&amp;recompute=${encodeURIComponent(id)}#report" target="_blank" rel="noopener" title="在新页面查看，不会覆盖本次结果">${icon('refresh')}按最新数据重算</a>`}</div>
   <div><table class="result-review-table result-review-overview" aria-label="保存时的批次对比">
    <thead><tr><th>批次</th><th>${samples?'样品均值':'读数'}</th><th>较基准</th></tr></thead>
    <tbody>${overview}</tbody></table>
    ${samples?'<small>同一编号的重复读数先取均值，再按样品等权计算。</small>':''}</div>
   ${note?`<div class="result-review-note"><b>备注</b><p>${safe(note)}</p></div>`:''}
   <details class="result-review-rows"><summary>纳入明细 · ${count} 行</summary>${records}</details>`
 }
 function modal(api,library){
  let query='',selected='',scroll=0,restoreFocus;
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
   finally{
    box.inert=false;
    if(dlg.open)restoreFocus?.focus?.({preventScroll:true});
    restoreFocus=null
   }
  }
  const get=id=>api('?reviews=1&id='+encodeURIComponent(id),null,'results');
  const post=payload=>api('',payload,'results');
  function details(r){
   if(!dlg.isConnected||!dlg.open)return;
   if(r.source==='review'){
    page(r.name,reviewContent(r));
    box.querySelector('[data-list]').onclick=()=>run(list);
    box.querySelector('[data-csv]').onclick=()=>download(r,reviewRows(r));
    return
   }
   const {config:c,columns,rows,analysis,filter:f,links}=r;
   const scope=[r.projectName?'项目范围：'+r.projectMembers.length+' 个实验（保存时）':'',f.query?'搜索「'+f.query+'」':'',f.matchColumn<0?'':LabData.label(columns[f.matchColumn])+' = '+(f.matchValue||'空值'),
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
   box.querySelector('[data-csv]').onclick=()=>download(r,{columns:[{name:'原行号',type:'number',unit:''},...columns],
    rows:rows.map((row,i)=>[String(r.indices[i]+1),...row])});
   if(links.length)box.querySelector('[data-toggle]').onclick=()=>run(async()=>{
    const updated=await post({action:'report',id:r.id,include:!r.include});
    details({...r,...updated})
   })
  }
  async function list(){
   const {results}=await api('?reviews=1',null,'results');
   if(!dlg.isConnected||!dlg.open)return;
   function rows(){
    const matches=library?results.filter(item=>library.matches(item,query)):results;
    return matches.map(r=>`<button class="result-link" data-result="${safe(r.id)}">
     <span><strong>${safe(r.name)}</strong><small>${library?.crossProject(r)?'跨项目 · ':''}${source(r)} · ${time(r.stamp)}${r.include?' · 已加入报告':''}</small></span>${icon('chevron')}</button>`).join('')||
     `<p class="dash-empty">${results.length?'没有匹配的结果':'可在图表下保存结果，也可以在实验报告的复盘中保存对比。'}</p>`
   }
   function bind(){
    for(const b of box.querySelectorAll('[data-result]')){
     if(selected===b.dataset.result)restoreFocus=b;
     b.onclick=()=>run(async()=>{
      selected=b.dataset.result;scroll=dlg.scrollTop;
      details(await get(selected))
     })
    }
   }
   const tools=library?`<div class="result-search"><small>${safe(library.title)}</small>
    <input type="search" aria-label="搜索结果名称或关联实验" placeholder="搜索结果名称或关联实验" value="${safe(query)}"></div>`:'';
   page('已存结果',tools+'<div class="stack result-list">'+rows()+'</div>');
   bind();
   if(selected){dlg.scrollTop=scroll;selected=''}
   if(library)box.querySelector('.result-search input').oninput=e=>{
    query=e.target.value;
    box.querySelector('.result-list').innerHTML=rows();bind()
   }
  }
  return {box,page,list,post,run,details,get}
 }
 function start(api,data,{name,config},filter,runs,library){
  const result=LabResults.freeze(data,config,filter);
  const ids=result.links.filter(id=>runs.some(r=>r.id===id&&!r.deleted));
  const m=modal(api,library);
  m.page('保存本次结果',`<form class="stack">
   <p class="sub">${result.rows.length} 行 · ${basis(result)}<br>保留当前数据与图表，后续更正不会改动本次结果。${data.projectName?'<br>项目范围：'+safe(data.projectName)+' · '+data.projectMembers.length+' 个实验':''}</p>
   <label class="field">名称<input name="name" value="${safe(name.slice(0,100))}" maxlength="100" required></label>
   ${ids.length?`<label class="flex result-include"><input type="checkbox" name="include">加入${ids.length===1?'实验报告':ids.length+' 份关联实验报告'}</label>`:''}
   <div class="row end"><button type="submit" class="btn primary">${icon('save')} 保存结果</button></div></form>`);
  m.box.querySelector('form').onsubmit=e=>{
   e.preventDefault();
   const form=new FormData(e.target);
   m.run(async()=>{
    const saved=await m.post({action:'create',name:form.get('name').trim(),include:form.has('include'),
     source:data.source?data.runId?'run:'+data.runId:data.projectName?'project:'+data.projectName:'all':'dataset:'+data.id,
     token:data.resultToken||String(data.version),config:result.config,filter:result.filter});
    m.details({...result,...saved})
   })
  }
 }
 return {start,list:async (api,library)=>{
  const m=modal(api,library);
  m.page('已存结果','<p class="sub">正在读取…</p>');
  await m.run(m.list)
 }}
})();
