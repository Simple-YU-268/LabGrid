(()=>{
'use strict';
const $=id=>document.getElementById(id),root=$('archive-content'),choose=$('choose-run'),pop=$('file-pop');
const {api,blob,save,size,preview,picker,upload}=LabFiles;
const {stamp,sections,csv,markdown,spreadsheet,archive,filePath}=LabExport;
const tell=t=>$('archive-status').textContent=t;
const button=(key,label,i='',cls='btn')=>`<button type="button" data-file-action="${key}" data-index="${i}" class="${cls}">${label}</button>`;
const option=(v,title)=>`<option value="${safe(v)}">${safe(title)}</option>`;
const blank=t=>`<p class="file-empty">${t}</p>`;
const view=()=>['#trash','#report'].includes(location.hash)?location.hash.slice(1):'files';
let diagram,current=experimentId,generation=0,run,files=[],groups,experiments=[],busy=false,observer;
const urls=new Set();
let disposeReview,reportRevision,refreshReview,reportName;
function objectURL(data){
 const url=URL.createObjectURL(data);urls.add(url);return url
}
function clear(){
 disposeReview?.();disposeReview=null;refreshReview=null;reportRevision=null;
 observer?.disconnect();
 for(const url of urls)URL.revokeObjectURL(url);
 urls.clear()
}
function lock(on){
 busy=on;choose.disabled=on;
 root.inert=on;
 document.querySelector('.file-tabs').inert=on;
}
async function operate(job){
 if(busy)return;
 const original=location.hash;
 lock(true);tell('');
 try{await job()}catch(e){tell(e.message||'操作失败，请刷新后重试。')}
 finally{lock(false);if(original!==location.hash)load()}
}
function fileCard(f,i){
 const thumb=preview(f)?`<button class="file-thumb" data-file-action="preview" data-index="${i}" aria-label="预览 ${safe(f.name)}"><img data-thumb="${i}" alt="加载预览"></button>`:
  `<div class="file-thumb">${icon('note')}${safe(f.name.split('.').at(-1).toUpperCase())}</div>`;
 return `<article class="panel file-card">${thumb}<div><h3>${safe(f.name)}</h3><small>${size(f.bytes)} · ${stamp(f.created)} · ${safe(f.actor)}</small>
   <p>${safe(f.caption)}</p><span class="tag">${safe(f.title||'整个实验')}</span>
   <div class="row">${button('download','下载',i,'action')}${run.state==='active'?button('caption','编辑说明',i,'action')+button('trash','移入回收站',i,'action danger'):''}</div></div></article>`
}
function gallery(){
 clear();
 const filter=$('file-filter').value,query=$('file-search').value.trim().toLowerCase();
 const visible=files.map((f,i)=>({f,i})).filter(({f})=>(filter==='*'||f.task===filter)&&[f.name,f.title,f.caption].some(t=>t.toLowerCase().includes(query)));
 $('file-grid').innerHTML=visible.map(({f,i})=>fileCard(f,i)).join('')||blank(files.length?'没有匹配的附件':'尚未添加图片或附件');
 const hydrate=async node=>{
  const f=files[node.dataset.thumb];if(!f||!node.isConnected)return;
  try{
   const data=await blob(f);
   if(!node.isConnected)return;
   node.onerror=()=>node.alt='无法预览，请下载原件';
   node.src=objectURL(data);node.alt=f.name
  }catch{node.alt='加载失败，请刷新'}
 };
 if(window.IntersectionObserver)observer=new IntersectionObserver(entries=>{
  for(const e of entries)if(e.isIntersecting){observer.unobserve(e.target);hydrate(e.target)}
 });
 root.querySelectorAll('[data-thumb]').forEach(n=>observer?observer.observe(n):hydrate(n));
}
function filePage(result){
 files=result.files;
 const steps=run.items.filter(i=>i.step).map(i=>[i.key,i.title]);
 const options=new Map([['','整个实验'],...steps]);
 const filters=new Map([...files.map(f=>[f.task,f.title]),...options]);
 root.innerHTML=`<section class="panel file-upload">
  <div class="between"><h2>${files.length} 个附件</h2><small>已用 ${size(result.used)} / ${size(result.quota)}，含回收站</small></div>
  ${run.state==='active'?`<div class="upload-fields">
   <label class="field">关联位置<select id="file-task">${[...options].map(([v,t])=>option(v,t)).join('')}</select></label>
   <label class="field">说明<input id="file-caption" maxlength="500" placeholder="可选，应用于本次选择的文件"></label></div>
   <div class="between">${picker()}<small>选择后立即上传 · 支持多选 · 每个文件 ≤ 12 MiB</small></div>
   <small>JPG、PNG、GIF、WebP、HEIC、TIFF、PDF、CSV、XLSX 和 TXT。保留原件及照片元数据。</small>`:
    '<p class="sub">只读实验，恢复进行后可管理附件。</p>'}
  </section><div class="between file-filters"><input type="search" id="file-search" aria-label="查找附件" placeholder="搜索文件名、说明或步骤">
  <select id="file-filter" aria-label="按位置筛选">${option('*','全部位置')}${[...filters].map(([v,t])=>option(v,t)).join('')}</select></div>
  <div id="file-grid"></div>`;
 $('file-filter').onchange=gallery;$('file-search').oninput=gallery;gallery()
}
function bin(result){
 files=result.files;experiments=result.experiments;
 const row=(name,t,actions)=>`<div class="between bin-row"><div><b>${safe(name)}</b><small>${safe(t)}</small></div><div class="row">${actions}</div></div>`;
 root.innerHTML=`<p class="file-info">仅显示当前账号的内容，不会自动清空。已移除的实验需先恢复，才能查看其中的附件。</p>
  <section class="panel file-upload"><h2>实验 · ${experiments.length}</h2>
  ${experiments.map((e,i)=>row(e.name,e.project+' · '+stamp(e.deleted),button('restoreRun','恢复实验',i))).join('')||blank('没有已移除的实验')}</section>
  <section class="panel file-upload"><h2>附件 · ${files.length}</h2>
  ${files.map((f,i)=>row(f.name,[f.run,f.title,size(f.bytes),stamp(f.deleted)].filter(Boolean).join(' · '),f.state==='active'?button('restore','恢复',i)+button('purge','彻底删除',i,'action danger'):'实验只读，请先恢复进行')).join('')||blank('没有已移除的附件')}</section>`
}
const showPage=LabMotion.route();
// Only accept a complete selection from this account. Missing a peer must
// not turn a comparison into a different comparison or a single-run report.
function comparisonPeers(available){
 const params=new URLSearchParams(location.search),ids=params.getAll('compare');
 if(!ids.length)return [];
 if(ids.length>3||params.getAll('experiment').length!==1||params.get('experiment')!==current||
    params.has('recompute')||params.has('focus')||new Set([current,...ids]).size!==ids.length+1)return null;
 const peers=ids.map(id=>available.find(r=>r.id===id));
 return peers.every(Boolean)?peers:null
}
async function load(message=''){
 if(busy)return;
 const ticket=++generation,tab=view();
 clear();tell(message);pop.close();root.textContent='正在读取…';
 let previous,selected;
 document.querySelectorAll('.file-tabs a').forEach(a=>{
  if(a.hasAttribute('aria-current'))previous=a;
  if(a.hash==='#'+tab){selected=a;a.setAttribute('aria-current','page')}else a.removeAttribute('aria-current')
 });
 if(previous)LabMotion.segment(previous,selected);
 choose.hidden=tab==='trash';
 try{
  if(tab==='trash'){
   const data=await api(current,'recycle');
   if(ticket===generation){bin(data);showPage(tab,root)}
   return
  }
  const {runs}=await api(current,'experiments');
  if(ticket!==generation)return;
  const available=runs.filter(x=>!x.deleted);
  const nameOf=LabReview.batchNames(available);
  choose.innerHTML=available.map(x=>option(x.id,x.project+' / '+nameOf(x))).join('');
  run=available.find(x=>x.id===current);
  if(!run&&!location.search)run=available[0];
  const peers=tab==='report'?comparisonPeers(available):[];
  if(!peers||peers.length&&!run){
   choose.selectedIndex=-1;
   root.innerHTML=blank('对比链接无效或批次已不可用。请返回实验，重新选择 2 至 4 个批次。');
   return
  }
  if(!run){choose.selectedIndex=-1;root.innerHTML=blank('实验不可用，请切换实验或在回收站恢复。');return}
  choose.value=current=run.id;
  const data=await api(current,tab==='files'?'attachments':'report');
  if(ticket!==generation)return;
  if(tab==='files')filePage(data);
  else{
   if(data.run?.id!==current)throw Error('报告核对失败，请刷新。');
   report(data,{available,nameOf,peers})
  }
  showPage(tab,root);
 }catch(e){if(ticket===generation){root.innerHTML=button('retry','重新读取');tell(e.message)}}
}
function snapshots(results){
 if(!results?.length)return '';
 return `<section class="report-results"><h2>固定分析结果 · ${results.length}</h2>
  <small>保留保存时的读数和统计方式。下方执行记录显示最新版本。</small>
  ${results.map((r,i)=>`<section class="dc-output stack" data-result="${i}">
   <div class="between"><h3>${safe(r.name)}</h3>
    <div class="row">${button('readings','明细 CSV',i,'action')}${button('figure','图表 SVG',i,'action')}</div></div>
   <small>${stamp(r.stamp)} · ${safe(LabExport.resultSource(r))} · ${safe(LabExport.resultBasis(r.config))}</small>
   ${dataChart.render(r.columns,r.rows,r.config,{frozen:r.analysis})}
  </section>`).join('')}</section>`
}
// Serialize only the local chart geometry. SVG downloads must be readable
// without the app stylesheet and must not depend on the current color scheme.
function figure(i){
 const box=root.querySelector('[data-result="'+i+'"]');
 const plot=box.querySelector('svg.dc-chart');
 const {width:w,height:h}=plot.viewBox.baseVal;
 const lines=[box.querySelector('h3').textContent,box.querySelector('.dc-plot b').textContent];
 const keys=[...box.querySelectorAll('.dc-legend span')];
 const mark=el=>{
  const copy=el.cloneNode(true);
  if(copy.localName==='svg'){
   copy.removeAttribute('style');copy.setAttribute('width',w);copy.setAttribute('height',h);
   copy.removeAttribute('role');copy.removeAttribute('tabindex')
  }
  for(const node of [copy,...copy.querySelectorAll('[fill],[stroke]')])for(const attr of ['fill','stroke']){
   const value=node.getAttribute(attr);
   if(value?.startsWith('var(')){
    const [name,fallback]=value.slice(4,-1).split(',');
    node.setAttribute(attr,fallback||({'--surface':'#fff','--ink':'#16181d','--muted':'#515768','--line':'#d9dee7'})[name])
   }
  }
  return new XMLSerializer().serializeToString(copy)
 };
 const text=(s,y)=>`<text x="36" y="${y}"${s.length*16>w-60?' textLength="'+(w-60)+'" lengthAdjust="spacingAndGlyphs"':''}>${safe(s)}</text>`;
 const height=h+110+keys.length*23;
 return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${height}" width="${w}" height="${height}" fill="#242a35" font-family="sans-serif" font-size="15">
  <rect fill="white" width="${w}" height="${height}"/>${text(lines[0],24)}${text(lines[1],47)}
  <g transform="translate(0 60)">${mark(plot)}</g>
  ${text(box.querySelector('.dc-caption').textContent,85+h)}
  ${keys.map((el,k)=>`<g transform="translate(18 ${h+104+k*23})">${mark(el.querySelector('path'))}</g>${text(el.textContent,h+109+k*23)}`).join('')}
 </svg>`
}
// Retain the review panel itself (selection, focus and outstanding requests)
// when the underlying report changes. Never apply a response to another run.
async function syncReport(expected,valid=()=>true){
 const id=current,ticket=generation;
 if(expected&&expected===reportRevision)return false;
 const data=await api(id,'report?known='+encodeURIComponent(reportRevision));
 if(ticket!==generation||!valid()||current!==id||view()!=='report')throw Error('已切换实验，请重新选择。');
 if(expected&&data.revision!==expected)throw Error('实验已再次更新，请刷新复盘。');
 if(data.unchanged||data.revision===reportRevision)return false;
 if(data.run?.id!==id)throw Error('报告核对失败，请刷新。');
 report(data);
 return true
}
function report(data,initial){
 reportRevision=data.revision;
 run=data.run;files=data.files;groups=sections(data);
 diagram=data.draft?.nodes.length?LabExport.flow(data.draft,Schedule):'';
 const images=files.filter(preview),fixed=groups.findIndex(s=>s.name==='固定结果');
 const repeatAt=groups.some(s=>s.name==='用时复盘')?'用时复盘':'实验概况';
 const heading=name=>{
  const title=`<h2>${safe(name)}</h2>`;
  if(name!==repeatAt||!(run.stepCount||run.record))return title;
  return `<div class="between report-reuse">${title}
    <a class="action" href="/#again=${encodeURIComponent(run.id)}">${icon('redo')}再做一次</a></div>`
 };
 document.title=run.name+' · 实验报告';
 const markup=`<div class="export-box">
  <a class="btn primary" href="/office.html?kind=doc&amp;run=${encodeURIComponent(current)}">${icon('edit')}生成可编辑副本</a>
  <details class="export-formats">
   <summary class="btn">${icon('down')}导出与打印${icon('downArrow')}</summary>
   <div class="export-options">
    ${button('print','打印 / 存为 PDF')}${button('excel','Excel')}${button('markdown','Markdown')}${button('csv','字段 CSV')}${diagram?button('svg','流程图 SVG'):''}${button('bundle','报告与原件 ZIP')}
    ${images.length?button('photos','在打印报告中加入照片（'+images.length+'）','','action'):''}
    <small>每轮使用最新记录。ZIP 含报告、表格和未删除的附件原件。</small>
   </div>
  </details></div>
  <details class="panel" id="batch-review">
    <summary>${icon('chart')}实验复盘<span>跨批次对比</span>${icon('downArrow')}</summary>
    <div class="review-body"></div>
  </details>
  <article id="paper" class="panel"><p>实验报告　 /　${safe(run.project)}</p><h1>${safe(run.name)}</h1>
  <small>北京时间 · ${stamp(data.generated)}　｜　${data.records.length} 条执行记录 · ${files.length} 个附件</small>
  ${Object.values(data.guide?.samples||{}).some(x=>x.demo)?'<p class="file-info">含模拟值，仅供演示。</p>':''}
  ${snapshots(data.results)}
  ${LabExport.preview(fixed<0?groups:groups.slice(0,fixed),heading)}<div id="print-photos"></div></article>`;
 if(!initial){
  const template=document.createElement('template');
  template.innerHTML=markup;
  const formats=template.content.querySelector('.export-formats');
  formats.open=root.querySelector('.export-formats').open;
  root.querySelector('.export-box').replaceWith(template.content.querySelector('.export-box'));
  $('paper').replaceWith(template.content.querySelector('#paper'));
  if(choose.selectedOptions[0])choose.selectedOptions[0].textContent=run.project+' / '+reportName(run);
  return
 }
 root.innerHTML=markup;
 const {available,nameOf,peers}=initial;
 reportName=nameOf;
 const review=$('batch-review');
 if(review){
  // Put a requested comparison before the single-report exports. Keep the
  // return link visible and let the sticky timer occupy its normal space.
  if(peers.length)root.prepend(review);
  const instance=LabReview.mount(review,run,available,nameOf,syncReport,peers);
  disposeReview=instance.dispose;refreshReview=instance.refresh;
  if(peers.length)review.querySelector('summary').focus({preventScroll:true})
 }
 if(new URLSearchParams(location.search).get('focus')==='again'){
  history.replaceState(null,'','?experiment='+encodeURIComponent(run.id)+'#report');
  const link=root.querySelector('.report-reuse a');
  link?.focus({preventScroll:true});
  link?.scrollIntoView({block:'center'})
 }
}
async function photos(){
 const area=$('print-photos');
 if(area.childElementCount){area.replaceChildren();return}
 const images=files.filter(preview);
 const section=document.createElement('section');section.innerHTML='<h2>照片</h2>';
 for(const [i,f] of images.entries()){
  tell('正在生成照片预览 '+(i+1)+' / '+images.length);
  const img=new Image(),src=URL.createObjectURL(await blob(f));
  try{
   img.src=src;await img.decode();
   const canvas=document.createElement('canvas'),scale=Math.min(1,1280/Math.max(img.width,img.height));
   canvas.width=Math.max(1,Math.round(scale*img.width));canvas.height=Math.max(1,Math.round(scale*img.height));
   const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
   ctx.drawImage(img,0,0,canvas.width,canvas.height);
   const el=document.createElement('figure');
   el.innerHTML=`<img alt=""><figcaption>${safe([f.name,f.title,f.caption].filter(Boolean).join(' · '))}</figcaption>`;
   el.firstChild.src=canvas.toDataURL('image/jpeg',.86);await el.firstChild.decode();section.append(el);canvas.width=0;
  }catch{throw Error(f.name+' 无法生成预览，请下载原件。')}
  finally{URL.revokeObjectURL(src)}
 }
 area.append(section);tell('照片预览已加入报告，原始文件保留在 ZIP。')
}
async function download(key,index){
 const prefix=run.name.replace(/[\\/:*?"<>|\x00-\x1f]/g,'_')+'-实验报告';
 if(key==='readings')return save(csv(groups.find(s=>s.name===LabExport.detailName(+index))),prefix+'-'+LabExport.detailName(+index)+'.csv','text/csv;charset=utf-8');
 if(key==='figure')return save(figure(index),prefix+'-图表 '+(+index+1)+'.svg','image/svg+xml');
 if(key==='svg')return save(diagram,prefix+'.svg','image/svg+xml');
 if(key==='excel')return save(spreadsheet(groups),prefix+'.xlsx');
 if(key==='markdown')return save(markdown(groups),prefix+'.md','text/markdown;charset=utf-8');
 if(key==='csv')return save(csv(groups.find(x=>x.name==='字段明细')),prefix+'-字段.csv','text/csv;charset=utf-8');
 const zip=archive();
 for(const section of root.querySelectorAll('[data-result]')){
  const i=section.dataset.result;
  zip.add('图表/图表 '+(+i+1)+'.svg',figure(i))
 }
 if(diagram)zip.add('流程图.svg',diagram);
 zip.add('实验报告.md',markdown(groups));
 zip.add('实验报告.xlsx',new Uint8Array(await spreadsheet(groups).arrayBuffer()));
 for(const s of groups)zip.add('CSV/'+s.name+'.csv',csv(s));
 for(const [i,f] of files.entries()){
  tell('正在打包原件 '+(i+1)+' / '+files.length);
  const data=await blob(f);
  const bytes=new Uint8Array(await data.arrayBuffer());
  if(data.size!==f.bytes)throw Error('附件发生变化，请重新载入报告。');
  if(crypto.subtle){
   const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
   if([...hash].map(v=>v.toString(16).padStart(2,'0')).join('')!==f.digest)throw Error('附件校验失败，请重新载入报告。');
  }
  zip.add(filePath(f,i),bytes)
 }
 save(zip.finish(),prefix+'.zip');tell('打包完成，含 '+files.length+' 个原件。')
}
function ask(key,f){
 const title={caption:'编辑说明',trash:'移入回收站',restore:'恢复附件',purge:'彻底删除',restoreRun:'恢复实验',preview:'图片预览'}[key];
 pop.innerHTML=`<form class="stack"><div class="between"><h2 id="file-name">${title}</h2><button type="button" class="action">关闭</button></div>
  <strong>${safe(f.name)}</strong>
  ${key==='caption'?`<label class="field">说明<textarea name="caption" rows="4" maxlength="500">${safe(f.caption)}</textarea></label>`:''}
  ${key==='purge'?'<label class="field">无法撤销。输入完整文件名以确认<input name="confirm" required autocomplete="off"></label>':''}
  ${key==='trash'?'<p>移除后不再出现在报告中，可以在回收站恢复。</p>':''}
  ${key==='preview'?`<img alt="${safe(f.name)}"><p>${safe(f.caption)}</p>`:`<button type="submit" class="btn ${key==='purge'?'danger':'primary'}">确认${title}</button>`}
  <span role="alert"></span></form>`;
 pop.querySelector('button').onclick=()=>pop.close();
 pop.showModal();
 const alert=pop.querySelector('[role=alert]');
 if(key==='preview'){
  const img=pop.querySelector('img');
  img.onerror=()=>alert.textContent='无法预览，请下载原件。';
  pop.addEventListener('close',()=>{
   if(img.src){URL.revokeObjectURL(img.src);urls.delete(img.src)}
  },{once:true});
  blob(f).then(data=>{if(img.isConnected&&pop.open)img.src=objectURL(data)}).catch(e=>alert.textContent=e.message);
  return
 }
 pop.querySelector('form').onsubmit=async e=>{
  e.preventDefault();if(busy)return;
  const args=Object.fromEntries(new FormData(e.target));
  lock(true);
  try{
   if(key==='restoreRun')await api(f.id,'experiments',{action:'restore',id:f.id,version:f.version});
   else await api(f.experiment,'attachments',{action:key,id:f.id,version:f.version,...args});
   pop.close();
  }catch(e){alert.textContent=e.message;return}
  finally{lock(false)}
  load(title+'成功')
 }
}
root.addEventListener('keydown',dataChart.inspect);
root.addEventListener('click',dataChart.inspect);
root.addEventListener('click',e=>{
 const b=e.target.closest('[data-file-action]');if(!b||busy)return;
 const {fileAction:key,index}=b.dataset,f=files[index];
 if(key==='retry')return load();
 if(['print','csv','bundle','markdown','excel','svg','readings','figure'].includes(key))return operate(async()=>{
  if(await syncReport()){
   if($('batch-review')?.open)await refreshReview?.();
   tell('报告已同步到最新版本。');
   if(['readings','figure','print','svg'].includes(key)){
    tell('内容已更新，请核对新版报告后重新选择导出或打印。');return
   }
  }
  if(key==='print')return window.print();
  await download(key,index)
 });
 if(key==='photos')return operate(async()=>{
  await photos();
  b.textContent=$('print-photos').childElementCount?'移除打印照片':'在打印报告中加入照片'
 });
 if(key==='download')return operate(async()=>save(await blob(f),f.name));
 ask(key,key==='restoreRun'?experiments[index]:f);
});
root.addEventListener('change',e=>{
 if(!e.target.matches('[data-files]')||!e.target.files.length)return;
 operate(async()=>{
  const message=await upload(run,$('file-task').value,$('file-caption').value,[...e.target.files],tell);
  filePage(await api(current));tell(message)
 })
});
choose.onchange=()=>{
 current=choose.value;
 history.replaceState(null,'','?experiment='+encodeURIComponent(current)+location.hash);load()
};
addEventListener('beforeunload',e=>{if(busy){e.preventDefault();e.returnValue=''}});
addEventListener('hashchange',()=>load());
addEventListener('pagehide',e=>{if(!e.persisted)clear()});
load()
})();
