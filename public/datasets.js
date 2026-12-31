'use strict';
// Project membership controls discovery only. Never trim the rows or links
// of a dataset, chart snapshot or comparison to the currently visible runs.
function projectDataScope(runs,project,filter,nameOf=r=>r.name){
 const known=new Map(runs.map(r=>[r.id,r]));
 const labels=new Map(runs.filter(r=>!r.deleted).map(r=>[r.id,r.project+' / '+nameOf(r)]));
 const visible=runs.filter(r=>!r.deleted&&(!project||project===r.project));
 const ids=new Set(visible.map(r=>r.id));
 const name=id=>labels.get(id)||'已移除的实验';
 const unavailable=!!filter&&!ids.has(filter);
 const title=filter?(unavailable?'实验不可用':name(filter)):project||'全部项目';
 function matches(item,query){
  if(filter||project){
   if(!item.links.some(id=>ids.has(id)&&(!filter||id===filter)))return false
  }
  const text=query.trim().toLowerCase();
  return !text||item.name.toLowerCase().includes(text)||
    item.links.some(id=>name(id).toLowerCase().includes(text))
 }
 function crossProject(item){
  return new Set(item.links.map(id=>known.get(id)?.project).filter(Boolean)).size>1
 }
 return {visible,name,title,matches,crossProject,unavailable,canSummarize:!unavailable&&(!project||!!filter)}
}
const dataCenter=(()=>{
 const {types,label,validate,valid,fromTable,csv}=LabData;
 const $=id=>document.getElementById('dc-'+id);
 const button=(cmd,t,cls='',i='',attrs='')=>`<button type="button" class="btn ${cls}" data-dc="${cmd}" ${attrs}>${icon(i)}${t}</button>`;
 const tool=(cmd,title,glyph)=>button(cmd,'','only ghost',glyph,`aria-label="${title}" title="${title}"`);
 const options=(items,value)=>items.map(([v,t])=>`<option value="${safe(v)}" ${v===value?'selected':''}>${safe(t)}</option>`).join('');
 const date=t=>new Date(t+28800000).toISOString().slice(0,16).replace('T',' ');
 const actions={create:'新建',save:'保存',trash:'移入回收站',restore:'移出回收站',revert:'恢复历史版本'};
 const col=(name,type='text',unit='')=>({name,type,unit});
 const pageSize=30;
 let root,runs=[],list=[],data,history=[],dirty=false,busy=false,trash=false,filter='',search='',view='list',rowIndex=0;
 let metrics=[],page,query,sort,asc,preview,matchColumn,matchValue,revision,savedMessage='';
 let retryReading=null;
 const readonly=()=>!!(data.source||data.deleted||revision);
 // A live run table is immutable here. Its chart definitions are independent.
 const chartReadonly=()=>readonly()&&!data.runId;
 let context={},project='',scope,returnTo;
 function setScope(){
  scope=projectDataScope(runs,project,filter,context.nameOf)
 }
 function remember(){
  if(!context.state)return;
  context.state.data={project,filter,search,trash};
  context.persist?.()
 }
 function runOptions(){
  const choices=[['',project?'选择实验':'全部实验']];
  if(scope.unavailable)choices.push([filter,'实验不可用，请重选']);
  for(const r of scope.visible)choices.push([r.id,project&&context.nameOf?context.nameOf(r):scope.name(r.id)]);
  return options(choices,filter)
 }
 const workbench=createChartWorkbench({button,options,request:body=>api('',body,'charts')});
 const canLeave=()=>!dirty&&!workbench.pending()||confirm('放弃尚未保存的数据集或图表修改？');
 let writes=0;
 function leave(){
  if(!root?.isConnected)return true;
  if(writes){warn('正在保存，请稍后再试。');return false}
  if(view==='import'&&$('raw')?.value&&!confirm('放弃尚未导入的内容？'))return false;
  if(dirty||workbench.pending()){
   if(!canLeave())return false;
   closeEditor()
  }
  return true
 }
 const warn=t=>{
  const el=$('chart-alert')||$('error');
  el.textContent=t;el.scrollIntoView?.({block:'nearest'})
 };
 async function api(query='',body,resource='datasets',signal){
  const mounted=root;
  if(body)writes++;
  try{
   const r=await labFetch('/api/'+resource+query,body?{method:'POST',headers:{'Content-Type':'application/json','X-Lab-Action':resource},body:JSON.stringify(body)}:{cache:'no-store',signal});
   const result=await r.json().catch(()=>({}));
   if(mounted!==root||!mounted.isConnected)throw new DOMException('页面已切换','AbortError');
   if(!r.ok)throw Error(result.error||'读取失败，请检查网络后重试。');
   return result
  }finally{if(body)writes--}
 }
 async function perform(fn){
  if(busy)return;
  const mounted=root;
  busy=true;root.inert=true;root.setAttribute('aria-busy','true');
  try{await fn()}catch(e){if(root===mounted&&root.isConnected)warn(e.message)}
  finally{
   if(root===mounted)busy=false;
   mounted.inert=false;mounted.removeAttribute('aria-busy')
  }
 }
 function mark(){
  dirty=true;savedMessage='';
  if($('state'))$('state').textContent='尚未保存';
 }
 function reset(){
  page=0;query='';sort=-1;asc=true;matchColumn=-1;matchValue='';
 }
 function open(value,changed=false,target='table',version=null,copy=false){
  retryReading=null;
  data=value;dirty=changed;revision=version;view=target;reset();savedMessage='';
  if(copy)workbench.detach();else workbench.reset();
  if(data.source){matchColumn=3;matchValue='已完成'}
  // Resolve any saved axes before drawing the first preview.
  if(view!=='plot')render()
 }
 async function loadCharts(){
  const mounted=root;
  try{await workbench.load(data)}catch(e){if(root===mounted)render();throw e}
 }
 async function records(id,analyze=false,ledger=false){
  const table=await api('?source='+encodeURIComponent(id));
  if(id&&table.runId!==id){await library();throw Error('实验不可用，已返回数据中心。')}
  const numbers=table.columns.flatMap((c,i)=>c.type==='number'?[i]:[]);
  const showLedger=ledger&&table.samples;
  const plot=!showLedger&&analyze&&table.rows.some(r=>r[3]==='已完成'&&numbers.some(i=>r[i]!==''));
  open(table,false,showLedger?'samples':plot?'plot':'table');
  if(plot){await loadCharts();render()}
 }
 // Stable identities, never a point number, sample label or displayed value.
 function readingIndex(table,{id,key,rowId,fieldId}){
  return table.rows.findIndex((row,i)=>{
   if(row[7]!==id||row[8]!==key)return false;
   const origin=table.sources[i];
   if(rowId)return origin.rowId===rowId;
   return !origin.rowId&&(!fieldId||Object.values(table.fieldMap?.[i]||{}).includes(fieldId))
  })
 }
 // Cards group repeated readings by experiment, group and sample. The visible
 // representative of the corrected sample may be a different repeat.
 function sampleKey(i){
  const row=data.rows[i],s=data.samples;
  return JSON.stringify([row[7],row[s.group],row[s.sample]])
 }
 function locateReading(index){
  if(view==='row'){
   if(index>=0)rowIndex=index;
   else view='table'
  }
  if(view==='samples'&&!data.samples)view='table';
  if(index<0||view==='plot')return;
  const rows=subset();
  let offset=rows.indexOf(index);
  if(offset<0)return;
  if(view==='samples'){
   const samples=new Set(rows.filter(i=>data.sources[i].rowId).map(sampleKey));
   offset=[...samples].indexOf(sampleKey(index))
  }
  if(offset>=0)page=Math.floor(offset/pageSize)
 }
 async function refreshReading(target){
  if(!root?.isConnected||!data?.source||data.runId&&data.runId!==target.id)return;
  const mounted=root,previous=data,viewer=root.querySelector('dialog.dc-viewer[open]');
  const state=retryReading||{target,expanded:!!viewer,filters:root.querySelector('.dc-filter-panel')?.open};
  let index=-1,refreshed=false;
  await perform(async()=>{
   if(viewer)viewer.inert=true;
   const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),16000);
   try{
    const next=await api('?source='+encodeURIComponent(previous.runId||''),null,'datasets',controller.signal);
    if(mounted!==root||!root.isConnected||previous!==data)return;
    if(!next.source||next.runId!==previous.runId)throw Error('实验已不可用，请返回数据中心。');
    index=readingIndex(next,target);
    // Replace the whole projection (including its result token) without
    // calling open(), which would drop filters and uncommitted chart settings.
    const mapping=workbench.rebind(previous,next);
    if(matchColumn>=0)matchColumn=mapping[matchColumn]<0?-2:mapping[matchColumn];
    if(sort>=0)sort=mapping[sort];
    data=next;retryReading=null;
    locateReading(index);
    render();
    const filters=root.querySelector('.dc-filter-panel');
    if(filters)filters.open=matchColumn===-2||state.filters;
    refreshed=true
   }catch(error){
    if(mounted!==root||!root.isConnected||previous!==data)return;
    retryReading=state;
    render();
    $('error').textContent=(target.saved===false?'数据尚未刷新。':'更正已保存，数据尚未刷新。')+
     (controller.signal.aborted?'读取超时。':error.name==='TypeError'?'请检查网络后重新读取。':error.message)
   }finally{clearTimeout(timeout)}
  });
  if(mounted!==root||!root.isConnected)return;
  if(!refreshed){
   root.querySelector('[data-dc=retryReading]')?.focus();
   return
  }
  if(view==='plot'){
   const axis=root.querySelector('[data-chart-source]')?.dataset.metric;
   if(target.fieldId&&data.fieldMap?.[index]?.[axis]!==target.fieldId)index=-1;
   if(dataChart.restoreSource(root,index,state.expanded))return;
   $('update').textContent='已更新。当前图表未包含这条读数。';
   $('chart-title')?.focus();return
  }
  const card=view==='samples'&&index>=0&&Array.from(root.querySelectorAll('[data-sample-index]'))
   .find(b=>sampleKey(Number(b.dataset.sampleIndex))===sampleKey(index));
  const row=root.querySelector('[data-dc=row][data-index="'+index+'"]');
  (card||row||root.querySelector('.dc-navigation [aria-pressed=true]'))?.focus()
 }
 function closeEditor(){
  dirty=false;workbench.reset();data=null;view='list';preview=null;retryReading=null;revision=null
 }
 async function library(){
  const result=await api();
  if(route){
   const url=new URL(location.href);url.searchParams.delete('run');url.searchParams.delete('samples');url.searchParams.delete('dataset');
   window.history.replaceState(window.history.state,'',url);
   route=''
  }
  list=result.list;closeEditor();
  render()
 }
 function catalog(){
  const items=list.filter(d=>!!d.deleted===trash&&scope.matches(d,search));
  return items.map(d=>`<article class="dc-item">
    <button class="dc-name" type="button" data-dc="open" data-id="${d.id}" aria-label="${trash?'查看与恢复':'打开'} · ${safe(d.name)}">
     <span><strong>${safe(d.name)}</strong><small>${scope.crossProject(d)?'跨项目 · ':''}${d.row_count} 行 · ${d.col_count} 列${d.links.length?' · '+safe(d.links.map(scope.name).join('、')):''}</small></span>
     <small>v${d.version} · ${date(d.stamp)}</small>${icon('chevron')}</button>
    ${trash?'':button('analyze','分析','tint','chart',`data-id="${d.id}" aria-label="分析 · ${safe(d.name)}"`)}
   </article>`).join('')||
    `<div class="dash-empty">${trash?'回收站中没有匹配的数据集':search||filter||project?'没有匹配的数据集':'还没有数据集。新建表格或从 Excel 导入。'}</div>`
 }
 const countDatasets=()=>list.filter(d=>!d.deleted&&scope.matches(d,'')).length;
 function updateCatalog(){
  $('count').textContent=countDatasets();
  $('list').innerHTML=catalog()
 }
 function index(){
  return `<div class="dc-library-head">
   <h1>实验数据中心</h1>
   <div class="row"><a class="btn ghost" href="/office.html">${icon('table')} 表格与文档</a>${button('results','已存结果','ghost','history')}${button('import','导入数据','','up')}</div>
   ${button('new','新建数据集','primary','plus')}</div>
   <div class="panel dc-source">${context.picker||'<h2>执行记录汇总</h2>'}
    <div class="row"><select id="dc-filter" aria-label="按关联实验筛选记录、数据集和已存结果">${runOptions()}</select>
     ${button('source','<span><span>查看</span>汇总</span>','tint','chart','aria-label="查看汇总" title="每轮取最新记录"'+(scope.canSummarize?'':' disabled'))}</div></div>
   <section class="panel dc-box"><div class="between dc-catalog-bar">
    <div role="group" aria-label="数据集范围" class="row dc-tabs">${['数据集 <span id="dc-count">'+countDatasets()+'</span>','回收站'].map((t,i)=>button('trashTab',t,'ghost','','data-trash="'+i+'" aria-pressed="'+(trash===!!i)+'"')).join('')}</div>
    <div class="row"><input type="search" id="dc-search" placeholder="搜索名称或实验" aria-label="搜索数据集" value="${safe(search)}">${tool('reload','刷新','refresh')}</div></div>
    <div id="dc-list">${catalog()}</div></section>`
 }
 const filtersNow=()=>({query,matchColumn,matchValue,sort,asc});
 const subset=()=>matchColumn===-2?[]:LabResults.subset(data,filtersNow());
 const filtered=()=>!!query||matchColumn!==-1||sort>=0;
 const doneOnly=()=>data.runId&&matchColumn===3&&matchValue==='已完成'&&!query&&sort<0;
 const filterTitle=()=>doneOnly()?'仅已完成 · 筛选与导出':filtered()?'筛选与导出 · 已应用':'筛选与导出';
 function filters(){
  if(data.runId&&!data.rows.length)return '';
  const values=matchColumn<0?[]:[...new Set(data.rows.map(r=>r[matchColumn]))];
  if(matchColumn>=0&&!values.includes(matchValue))values.unshift(matchValue);
  const tools=`<div class="row dc-tools"><input id="dc-query" type="search" placeholder="查找" aria-label="查找表格内容" value="${safe(query)}">
    <select id="dc-match" aria-label="筛选列">${matchColumn===-2?'<option selected disabled value="-2">筛选列已变更，请重选</option>':''}${options([[-1,'全部行'],...data.columns.map((c,i)=>[i,label(c)])],matchColumn)}</select>
    ${matchColumn<0?'':`<select id="dc-value" aria-label="筛选值">${options(values.map((v,i)=>[i,v||'空值']),values.indexOf(matchValue))}</select>`}
    ${tool('clear','重置筛选和排序','reset')}${button('export','<span>导出 CSV</span>','','down','aria-label="导出 CSV" title="导出 CSV"')}</div>`;
  if(view!=='plot'&&view!=='samples')return tools;
  return `<details class="dc-filter-panel" ${filtered()&&!doneOnly()?'open':''}><summary id="dc-filter-title">${filterTitle()}</summary>${tools}</details>`
 }
 function cell(v,i,j,hasNext=false){
  const c=data.columns[j],title='第 '+(i+1)+' 行 '+label(c);
  if(readonly()&&view!=='row')return `<span>${safe(v)}</span>`;
  const attrs=`data-r="${i}" data-c="${j}" aria-label="${safe(title)}" aria-invalid="${!valid(v,c.type)}" ${readonly()?'readonly':''}`;
  if(c.type==='text'||/[\n\r]/.test(v))return `<textarea rows="${view==='row'?3:1}" ${attrs}>${safe(v)}</textarea>`;
  const type=!valid(v,c.type)?'text':c.type==='date'?'date':c.type==='time'?'datetime-local':'text';
  return `<input type="${type}" value="${safe(v)}" ${attrs}${hasNext&&type==='text'?' enterkeyhint="next"':''}>`
 }
 function displayOrder(){
  const ids=data.columns.map((_,i)=>i);
  // Show the user's fields before the bookkeeping columns on narrow screens.
  return data.runId?[...ids.slice(9),1,2,3,4,5,6,0,7,8]:ids
 }
 function grid(indices){
  const order=displayOrder();
  if(data.runId&&!data.rows.length){
   const fields=data.columns.slice(9);
   return `<div class="dc-schema"><strong>${fields.length?'记录字段 · '+fields.length:'还没有记录'}</strong>
    <div class="row">${fields.map(c=>`<span class="tag neutral">${safe(label(c))}</span>`).join('')}</div>
    <p class="sub">填写后会在这里显示每轮的最新记录。</p></div>`
  }
  const total=Math.max(1,Math.ceil(indices.length/pageSize));
  page=Math.min(page,total-1);
  const rows=indices.slice(page*pageSize,(page+1)*pageSize);
  return `<div class="between"><span class="sub">${indices.length===data.rows.length?indices.length:indices.length+' / '+data.rows.length} 行 · ${data.columns.length} 列</span>
    <div class="row">${readonly()?'':button('append','新增行','tint','plus')+button('import','粘贴 / 导入')}
    ${total>1?button('prev','上一页','','',page?'':'disabled')+(page+1)+' / '+total+button('next','下一页','','',page+1<total?'':'disabled'):''}</div></div>
   <div class="dc-scroll dc-grid" tabindex="0" aria-label="数据表格"><table><thead><tr><th>行号</th>${order.map(j=>`<th scope="col" ${sort===j?'aria-sort="'+(asc?'ascending':'descending')+'"':''}><button data-dc="sort" data-index="${j}" title="按此列排序">${safe(label(data.columns[j]))} <span aria-hidden="true">${sort===j?asc?'↑':'↓':'↕'}</span><small>${types[data.columns[j].type]}</small></button></th>`).join('')}</tr></thead>
   <tbody>${rows.map((i,index)=>`<tr><th scope="row">${button('row',(i+1)+icon('chevron'),'ghost','','data-index="'+i+'" aria-label="查看第 '+(i+1)+' 行"')}</th>${order.map(j=>`<td>${cell(data.rows[i][j],i,j,index+1<rows.length)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
   ${!rows.length?'<p class="dash-empty">'+(doneOnly()?'目前只显示已完成记录。重置筛选可查看草稿和已跳过的记录。':'没有符合条件的行。')+'</p>':''}
   ${filtered()?'<p class="sub">筛选与排序只影响当前视图和导出。</p>':''}`
 }
 function content(){
  if(view==='settings')return settings();
  if(view==='history')return versions();
  if(view==='row')return single();
  const indices=subset();
  if(view==='samples')return sampleLedger.ledger(data,indices,page);
  if(view!=='plot')return grid(indices);
  const sources=runs.filter(x=>!x.deleted).map(x=>({id:'run:'+x.id,name:scope.name(x.id)+' · 实验数据'}));
  return workbench.render(data,indices.map(i=>data.rows[i]),[...list,...sources],dirty,chartReadonly())
 }
 function settings(){
  return `<div class="fields"><label class="field">名称<input id="dc-name" value="${safe(data.name)}" maxlength="100"></label>
   <label class="field">说明<textarea id="dc-description" rows="1" maxlength="1000">${safe(data.description)}</textarea></label></div>
   <details ${data.id?'':'open'}><summary>关联实验 · ${data.links.length} 个</summary><div class="dc-links">${runs.filter(r=>!r.deleted||data.links.includes(r.id)).map(r=>`<label><input type="checkbox" data-link="${safe(r.id)}" ${data.links.includes(r.id)?'checked':''}>${safe(r.deleted?r.project+' / '+r.name+'（回收站）':scope.name(r.id))}</label>`).join('')}</div></details>
   <div class="between"><h2>列设置</h2><div class="row">${button('metrics','复用指标')}${button('column','添加列','','plus')}</div></div>
   <div id="dc-metrics" role="status"></div>
   <p class="sub">修改单位仅更新标签，不换算数值。</p>
   ${data.columns.map((c,i)=>`<div class="dc-column">
   <label class="field">列 ${i+1}<input data-field="name" data-index="${i}" maxlength="100" value="${safe(c.name)}"></label>
   <label class="field">类型<select data-field="type" data-index="${i}">${options(Object.entries(types),c.type)}</select></label>
   <label class="field">单位<input data-field="unit" data-index="${i}" maxlength="32" value="${safe(c.unit)}"></label>
   ${button('drop','删除','ghost danger','','data-index="'+i+'" '+(data.columns.length===1?'disabled':''))}</div>`).join('')}
   ${!data.id?'<div class="row end">'+button('table','进入表格','tint')+'</div>':''}`
 }
 function editor(){
  if(retryReading)return `<div class="row">${button('retryReading','重新读取','primary','refresh')}${button('back','返回数据中心')}</div>`;
  const ro=readonly();
  const tabs=[['table','数据表','表格'],...(data.samples?[['samples','样品','样品']]:[]),['plot','可视化分析','分析'],...(!ro?[['settings','列与关联','设置']]:[]),...(data.id&&!data.source?[['history','历史版本','历史']]:[])];
  const status=data.runId?'自动记录表':data.source?'只读汇总':revision?'历史预览 · v'+data.version:data.deleted?'回收站':data.id?'v'+data.version:'新建数据集';
  const run=runs.find(x=>x.id===data.runId&&!x.deleted);
  const active=run?.state==='active';
  const hasNumbers=data.columns.some(c=>c.type==='number');
  const info=data.runId&&!data.rows.length?(hasNumbers?'填写第一条数值记录后，这里会自动推荐图表。':'提交执行记录后会自动成表。在流程中添加数值字段还可生成图表。'):data.description;
  const more=[
   !dirty&&!revision&&!data.deleted&&data.id?button('workbook','在工作簿中打开副本','ghost','table'):'',
   data.runId&&!data.rows.length?'':button('copy',data.source?'另存筛选结果':'另存副本','ghost','copy'),
   data.id&&!ro?button('trash','移入回收站','ghost danger','trash'):''
  ].filter(Boolean);
  const primary=!ro?(view==='plot'?'':button('save','保存数据集','primary','save')):
   revision?(history[0].deleted?'':button('revert','恢复此版本','primary')):data.deleted?button('restore','恢复数据集','primary'):tool('reload','刷新汇总','refresh');
  const detail=data.runId?scope.name(data.runId)+' · '+data.rows.length+' 条记录':
   data.source?'全部实验':(scope.crossProject(data)?'跨项目 · ':'')+data.links.map(scope.name).join('、');
  const tools=['table','plot','samples'].includes(view)?filters():'';
  return `<div class="dc-editor-head">
   ${button('back','数据中心','ghost','chevron')}
   <div class="row dc-actions">
    <span id="dc-state" role="status" class="sub">${dirty?'尚未保存':savedMessage}</span>
    ${active?`<a class="action dc-execute" href="/?run=${encodeURIComponent(run.id)}#execute">${icon('edit')} 去记录</a>`:''}
    ${revision?button('latest','返回当前版本'):''}${primary}
    ${more.length?`<details class="dc-more"><summary class="btn only" title="更多数据集操作" aria-label="更多数据集操作">${icon('more')}</summary>
      <div class="panel">${more.join('')}</div></details>`:''}
   </div>
   <div class="dc-title">
    <h1 id="dc-heading">${safe(data.name||'未命名数据集')}</h1>
    ${info?`<details ${data.runId&&!data.rows.length?'open':''}><summary>${safe(status)}${detail?' · '+safe(detail):''}</summary><p class="sub">${safe(info)}</p></details>`:
     `<small>${safe(status)}${detail?' · '+safe(detail):''}</small>`}
   </div>
   </div>
   <section class="panel dc-box">
   <div class="dc-navigation">
    <div role="group" aria-label="数据集视图" class="row dc-tabs${data.samples?' has-samples':''}">${tabs.map(([cmd,t,short])=>button(cmd,`<span>${t}</span><span>${short}</span>`,'ghost',({table:'table',samples:'samples',plot:'chart',history:'history',settings:'columns'})[cmd],`aria-label="${t}" aria-pressed="${cmd===(view==='row'?'table':view)}"`)).join('')}</div>
    ${tools}
   </div>
   <div id="dc-content" class="stack">${content()}</div></section>`
 }
 function single(){
  return `<div class="between"><h2>第 ${rowIndex+1} 行</h2>${readonly()?'':button('delete','删除行','ghost danger','trash')}</div>
   ${data.source?sampleLedger.timing(data.sources?.[rowIndex])+sampleLedger.history(data.rows[rowIndex]):''}<div class="fields">${displayOrder().map(j=>`<label class="field">${safe(label(data.columns[j]))}${cell(data.rows[rowIndex][j],rowIndex,j)}</label>`).join('')}</div>
   <div class="row end">${button('table','返回表格','tint')}${readonly()?'':button('append','再录一行')}</div>`
 }
 function versions(){
  return history.map(h=>`<div class="between"><div><b>v${h.version} · ${actions[h.action]}</b>　${safe(h.name)} · ${h.row_count} 行
   <p class="sub">${date(h.stamp)} · ${safe(h.actor)}　${safe(h.reason)}</p></div>${button('preview','查看','','','data-index="'+h.version+'"')}</div>`).join('')
 }
 function importer(){
  return `<section class="panel dc-box"><div class="between"><h2>${data?'追加到当前表格':'从表格新建'}</h2>${button('cancel','取消')}</div>
    <p class="sub">粘贴 Excel 选区，或读取 UTF-8 CSV / TSV 文件。${data?'带表头时按列名与单位匹配，否则按列顺序追加。':'导入后可修改列类型与单位。'}</p>
    <input type="file" id="dc-file" aria-label="选择文件" accept=".csv,.tsv,.txt">
    <textarea id="dc-raw" rows="6" aria-label="粘贴表格" placeholder="在此粘贴数据"></textarea>
    <div class="row"><label><input type="checkbox" id="dc-header" checked> 首行为列名</label>
    <select id="dc-sep" aria-label="分隔符"><option value="">自动识别</option><option value=",">逗号</option><option value="tab">制表符</option></select>
    ${button('parse','预览数据','tint')}</div><div id="dc-preview"></div></section>`
 }
 function parse(){
  preview=null;$('preview').innerHTML='';
  const sep=$('sep').value;
  const p=fromTable($('raw').value,data?.columns,$('header').checked,sep==='tab'?'\t':sep);
  if(data){
   const error=validate({...data,name:data.name||'导入',rows:data.rows.concat(p.rows)});
   if(error)throw Error(error)
  }
  preview=p;
  $('preview').innerHTML=`<div class="between"><b>${p.rows.length} 行 × ${p.columns.length} 列 · 预览前 5 行</b>${button('apply','确认导入','primary')}</div>
   <div class="dc-scroll"><table><thead><tr>${p.columns.map(c=>'<th>'+safe(label(c))+' · '+types[c.type]+'</th>').join('')}</tr></thead>
   <tbody>${p.rows.slice(0,5).map(r=>'<tr>'+r.map(v=>'<td>'+safe(v)+'</td>').join('')+'</tr>').join('')}</tbody></table></div>`
 }
 function revealChart(){
  // Axes, tick labels and the active readout stay in place. One animation
  // covers all series and their error bars even on a 5,000-point scatter.
  const series=root.querySelector('.dc-series');
  if(series)LabMotion.chart(series)
 }
 function render(){
  if(!root?.isConnected)return;
  const previous=root.dataset.view;
  const tab=root.querySelector('.dc-tabs [aria-pressed=true]');
  root.dataset.view=view==='list'&&trash?'trash':view;
  root.innerHTML=`<p id="dc-error" role="alert" class="bad"></p><div id="dc-update" role="status"></div>${view==='list'?index():view==='import'?importer():editor()}`;
  if(previous===root.dataset.view)return;
  if(tab)LabMotion.segment(tab,root.querySelector('.dc-tabs [aria-pressed=true]'));
  // The dashboard handles a fresh mount, except for direct run links.
  if(view==='plot'&&(previous||route))revealChart();
  else if(previous)LabMotion.page($('content')||$('list')||root.querySelector('.dc-box'))
 }
 function download(){
  const blob=new Blob([csv({columns:data.columns,rows:subset().map(i=>data.rows[i])})],{type:'text/csv;charset=utf-8'});
  const a=document.createElement('a');
  a.href=URL.createObjectURL(blob);a.download=(data.name||'数据集')+'.csv';a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
 }
 async function write(cmd){
  if(cmd==='trash'&&!confirm('将已保存的版本移入回收站？未保存内容会丢失。'))return;
  const {id,version=0,name,description,columns,rows,links}=data;
  let body={action:cmd,id,version};
  if(cmd==='save'){
   const error=validate(data);
   if(error)throw Error(error);
   body={...body,action:id?'save':'create',name,description,columns,rows,links}
  }
  if(cmd==='revert'){
   const reason=prompt('请填写恢复原因，系统会创建新版本。')?.trim();
   if(!reason)return;
   Object.assign(body,{version:revision,target:version,reason})
  }
  const result=await api('',body);
  dirty=false;
  if(cmd==='trash'||cmd==='restore'){
   trash=cmd==='trash';remember();closeEditor();render();return library()
  }
  Object.assign(data,result,{name:name.trim()});revision=null;savedMessage='已保存 · v'+result.version;
  if(view==='settings')view='table';
  render()
 }
 async function action(b){
  const {dc:cmd,id,index}=b.dataset,i=Number(index);
  $('error').textContent='';
  if($('chart-alert'))$('chart-alert').textContent='';
  switch(cmd){
   case 'back':if(canLeave())await library();return;
   case 'reload':
    if(!data)return library();
    if(canLeave())return records(data.runId||'',view==='plot',view==='samples');
    return;
   case 'workbook':
    if(canLeave())location.assign('/office.html?'+(data.runId?'run='+encodeURIComponent(data.runId):'dataset='+encodeURIComponent(data.id))+'&v='+encodeURIComponent(data.resultToken||data.version));
    return;
   case 'results':return resultUI.list(api,scope);
   case 'freeze':return resultUI.start(api,data,workbench.current(data),filtersNow(),runs,scope);
   case 'source':
    if(!scope.canSummarize)throw Error('请选择要汇总的实验。');
    return records(filter,!!filter);
   case 'new':return open({name:'',description:'',links:filter&&!scope.unavailable?[filter]:[],columns:[col('样品','sample'),col('组别','category'),col('时间','number','h'),col('读数','number')],rows:[]},true,'settings');
   case 'trashTab':trash=!!Number(b.dataset.trash);remember();break;
   case 'open':return open(await api('?id='+id));
   case 'analyze':
    open(await api('?id='+id),false,'plot');
    await loadCharts();break;
   case 'chartSave':case 'chartCopy':case 'chartDelete':case 'chartRefresh':
    await workbench.action(cmd,data,dirty,chartReadonly());
    redrawChart(cmd==='chartRefresh'||cmd==='chartDelete'?'#dc-chart-list':'[data-dc=chartSave]',false);return;
   case 'latest':if(canLeave())return open(await api('?id='+data.id));return;
   case 'save':case 'trash':case 'restore':case 'revert':return write(cmd);
   case 'copy':{
    const copy={name:(data.name.slice(0,95)+' · 副本'),description:data.description,
     links:data.links.filter(id=>runs.some(r=>r.id===id&&!r.deleted)),columns:data.columns,
     rows:data.source?subset().map(i=>data.rows[i]):data.rows};
    const error=validate(copy);if(error)throw Error(error);
    return open(copy,true,'settings',null,true)
   }
   case 'history':history=(await api('?id='+data.id+'&history')).history;view=cmd;break;
   case 'preview':{
    if(!canLeave())return;
    const latest=history[0].version;
    const old=await api('?id='+data.id+'&version='+i);
    return open(old,false,'table',i!==latest?latest:null)
   }
   case 'samples':page=0;view=cmd;break;
   case 'table':case 'settings':case 'plot':
    if(cmd==='plot'&&!readonly()){
     const error=validate({...data,name:data.name||'预览'});if(error)throw Error(error)
    }
    view=cmd;
    if(cmd==='plot')await loadCharts();
    break;
   case 'metrics':{
    const result=await api('?metrics');
    metrics=result.metrics.filter(m=>!data.columns.some(c=>label(c)===label(m)));
    $('metrics').innerHTML=metrics.length?`<div class="row"><select id="dc-metric" aria-label="已有数值指标">${options(metrics.map((m,j)=>[j,label(m)]),0)}</select>${button('reuse','添加指标','tint')}</div>`:
      '<p class="sub">没有可添加的新指标。保存包含数值列的数据集后，可在其他表格沿用其名称和单位。</p>';
    return
   }
   case 'reuse':
   case 'column':
    if(data.columns.length>=64)throw Error('最多 64 列。');
    data.columns.push(cmd==='reuse'?{...metrics[Number($('metric').value)],type:'number'}:col('指标 '+(data.columns.length+1),'number'));data.rows.forEach(r=>r.push(''));mark();break;
   case 'drop':
    if(data.columns.length<2||!confirm('删除该列及其所有内容？保存后可从历史版本恢复。'))return;
    workbench.drop(i,data.columns[i]);
    data.columns.splice(i,1);data.rows.forEach(r=>r.splice(i,1));mark();reset();break;
   case 'append':
    if(data.rows.length>=5000||(data.rows.length+1)*data.columns.length>100000)throw Error('已达行数或单元格上限，请拆分数据集。');
    reset();rowIndex=data.rows.length;page=Math.floor(rowIndex/pageSize);
    data.rows.push(data.columns.map(()=>''));mark();
    if(view==='row'||window.innerWidth<720)view='row';break;
   case 'row':rowIndex=i;view='row';break;
   case 'delete':
    if(!confirm('删除当前行？'))return;
    data.rows.splice(rowIndex,1);mark();view='table';break;
   case 'prev':page--;break;
   case 'next':page++;break;
   case 'clear':reset();break;
   case 'sort':asc=sort===i?!asc:true;sort=i;page=0;break;
   case 'export':return download();
   case 'import':view=cmd;preview=null;break;
   case 'parse':return parse();
   case 'cancel':view=data?'table':'list';preview=null;break;
   case 'apply':
    if(!preview)return;
    if(!data){
     const next={name:$('file').files?.[0]?.name.replace(/\.[^.]+$/,'').slice(0,100)||'导入数据',description:'',links:filter&&!scope.unavailable?[filter]:[],...preview};
     preview=null;return open(next,true,'settings')
    }
    data.rows.push(...preview.rows);mark();reset();preview=null;view='table';break
  }
  render();
  if(cmd==='append'||cmd==='column'||cmd==='reuse')setTimeout(()=>{
   const el=cmd==='append'?root.querySelector(`[data-r="${rowIndex}"]`):root.querySelector('[data-field="name"]:last-of-type[data-index="'+(data.columns.length-1)+'"]');
   el?.focus()
  },0)
 }
 function keydown(e){
  if(e.defaultPrevented||e.isComposing||e.keyCode===229||e.altKey||e.ctrlKey||e.metaKey)return;
  // Navigate the displayed rows so filtering or sorting never changes direction.
  if(e.key==='Enter'&&e.target.matches('.dc-grid input[type=text][data-c]')){
   const row=e.target.closest('tr');
   const adjacent=e.shiftKey?row.previousElementSibling:row.nextElementSibling;
   const next=adjacent?.querySelector(`[data-c="${e.target.dataset.c}"]`);
   if(next){e.preventDefault();next.focus()}
   return
  }
  if(e.target.matches('[data-kind]')&&['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){
   const items=[...root.querySelectorAll('[data-kind]:enabled')];
   const index=items.indexOf(e.target)+(e.key==='ArrowLeft'?-1:1);
   const next=e.key==='Home'?items[0]:e.key==='End'?items.at(-1):items[(index+items.length)%items.length];
   e.preventDefault();next.focus();next.click();return
  }
  if(e.key!=='Escape')return;
  const menu=root.querySelector('.dc-more[open]');
  if(menu){e.preventDefault();menu.open=false;menu.querySelector('summary').focus()}
 }
 function input(e){
  const t=e.target,{r,c,index,field,link}=t.dataset;
  if(view==='import'){preview=null;$('preview').innerHTML='';return}
  if(t===$('search')){search=t.value;remember();$('list').innerHTML=catalog();return}
  if(t===$('query')){
   query=t.value;page=0;
   if($('filter-title'))$('filter-title').textContent=filterTitle();
   $('content').innerHTML=content();return
  }
  if(t===$('chart-name')){workbench.rename(t.value,data);return}
  if(!data||readonly())return;
  if(r!==undefined){
   data.rows[r][c]=t.value;t.setAttribute('aria-invalid',String(!valid(t.value,data.columns[c].type)))
  }else if(field){
   const column=data.columns[index],oldType=column.type;
   column[field]=t.value;workbench.editColumn(Number(index),column,oldType);reset()
  }else if(t===$('name')){
   data.name=t.value;$('heading').textContent=t.value.trim()||'未命名数据集'
  }
  else if(t===$('description'))data.description=t.value;
  else if(link)data.links=t.checked?[...data.links,link]:data.links.filter(id=>id!==link);
  else return;
  mark()
 }
 function redrawChart(selector,animate=true){
  // A preview can appear or disappear above the phone controls. Keep the
  // edited field in place when changing a group or resolving a missing axis.
  const field=root.querySelector(selector);
  const kind=root.querySelector('.dc-kinds [aria-pressed=true]');
  const scrollTop=$('chart-controls')?.scrollTop;
  const reveal=animate&&workbench.plotChanged();
  const anchor=window.innerWidth<=960&&field?.closest('.dc-inspector')?field.getBoundingClientRect().top:null;
  $('error').textContent='';
  $('content').innerHTML=content();
  if(kind)LabMotion.segment(kind,root.querySelector('.dc-kinds [aria-pressed=true]'));
  if(scrollTop&&$('chart-controls'))$('chart-controls').scrollTop=scrollTop;
  if(reveal)revealChart();
  const next=root.querySelector(selector+':not(:disabled)')||
    (selector==='#dc-group-pick'&&$('group-all'))||
    root.querySelector('.dc-chart-toolbar button:not([data-kind]):enabled')||$('chart-list');
  if(anchor!==null&&anchor>=0&&anchor<window.innerHeight)
   window.scrollBy({top:next.getBoundingClientRect().top-anchor,behavior:'instant'});
  const focus=()=>next?.focus({preventScroll:true});
  if(busy)setTimeout(focus,0);else focus()
 }
 function change(e){
  const t=e.target;
  if(t===$('file'))return perform(async()=>{
   const f=t.files?.[0];if(!f)return;
   if(f.size>4194304)throw Error('文件超过 4 MiB，请拆分后重试。');
   $('raw').value=new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer());
   $('sep').value=/\.tsv$/i.test(f.name)?'tab':'';
   parse()
  });
  if(t===$('filter')){
   filter=t.value;setScope();remember();updateCatalog();
   root.querySelector('[data-dc=source]').disabled=!scope.canSummarize;
   return
  }
  if(t===$('group-pick')&&t.value!==''){
   workbench.pick(Number(t.value));redrawChart('#dc-group-pick');return
  }
  if(t.dataset.plot||t===$('chart-list')){
   const key=t.dataset.plot;
   if(key)workbench.change(key,t.value,data);
   else workbench.choose(t.value,data);
   redrawChart(key?`[data-plot="${key}"]`:'#dc-chart-list');return
  }
  if(t===$('match')){
   matchColumn=Number(t.value);matchValue=data.rows[0]?.[matchColumn]??''
  }else if(t===$('value')){
   const values=[...new Set(data.rows.map(r=>r[matchColumn]))];
   if(!values.includes(matchValue))values.unshift(matchValue);
   matchValue=values[Number(t.value)]
  }else return;
  const wasOpen=root.querySelector('.dc-filter-panel')?.open;
  page=0;render();
  const filters=root.querySelector('.dc-filter-panel');
  if(wasOpen&&filters)filters.open=true;
  document.getElementById(t.id)?.focus({preventScroll:true})
 }
 // Poll only summaries. A remote change must never replace an open editor.
 let checking=false;
 async function checkVersions(){
  if(!root?.isConnected||busy||checking||document.hidden||view==='import'||data?.source||revision)return;
  const mounted=root;
  checking=true;
  try{
   const result=await api();
   if(busy||mounted!==root||!root.isConnected||revision)return;
   list=result.list;
   if(view==='list'&&$('list')&&!$('list').contains(document.activeElement))updateCatalog();
   const remote=data?.id&&list.find(d=>d.id===data.id);
   if(remote&&remote.version>data.version&&$('update')){
    $('update').innerHTML=`<div class="notice">其他设备已保存 v${remote.version}。${dirty?'建议先另存副本。':''}${button('latest','读取最新版本')}</div>`
   }
  }catch{if(root===mounted&&$('state'))$('state').textContent='暂时无法检查更新'}
  finally{checking=false}
 }
 setInterval(checkVersions,20000);
 addEventListener('focus',checkVersions);
 function paste(e){
  const {r,c}=e.target.dataset;
  if(r===undefined||readonly()||busy)return;
  const raw=e.clipboardData?.getData('text/plain')||'';
  if(!raw.includes('\t')&&!(/\r?\n./.test(raw)&&data.columns[c].type!=='text'))return;
  e.preventDefault();
  try{
   const block=LabData.parse(raw,'\t');
   if(sort>=0||query||matchColumn>=0)throw Error('请先重置排序与筛选，再粘贴多行数据。');
   const width=block[0].length;
   if(block.some(a=>a.length!==width)||Number(c)+width>data.columns.length)throw Error('粘贴区域列数不匹配，请检查表格。');
   const rows=data.rows.slice();
   let replacing=false;
   for(const [k,values] of block.entries()){
    const i=Number(r)+k;
    const row=rows[i]?.slice()||data.columns.map(()=>'');
    if(row.splice(Number(c),width,...values).some(Boolean))replacing=true;
    rows[i]=row
   }
   const error=validate({...data,name:data.name||'粘贴',rows});
   if(error)throw Error(error);
   if(replacing&&!confirm('将覆盖所选区域已有的值，继续粘贴？'))return;
   data.rows=rows;mark();render()
  }catch(err){warn(err.message)}
 }
 // These controls replace their own DOM. Keep keyboard focus on the matching
 // command after the async handler removes inert, including horizontally scrolled tables.
 async function activate(b){
  if(busy)return;
  const mounted=root,{dc:cmd,index}=b.dataset;
  if(view==='list'&&['open','analyze','source','new','import'].includes(cmd))
   returnTo={cmd,id:b.dataset.id,y:window.scrollY};
  if(cmd==='retryReading')return refreshReading(retryReading.target);
  const more=b.closest('.dc-more'),grid=b.closest('.dc-grid');
  const previousLeft=grid?.scrollLeft;
  if(more)more.open=false;
  await perform(()=>action(b));
  if(root!==mounted||!root.isConnected||document.activeElement!==document.body)return;
  let next;
  if(more?.isConnected)next=more.querySelector('summary');
  else if(b.isConnected)next=b;
  else if(cmd==='sort'){
   const table=root.querySelector('.dc-grid');
   if(table)table.scrollLeft=previousLeft;
   next=table?.querySelector('[data-dc=sort][data-index="'+index+'"]')
  }else if(cmd==='trashTab')next=root.querySelector('.dc-catalog-bar [aria-pressed=true]');
  else if(cmd==='new')next=$('name');
  else if(cmd==='import')next=$('raw');
  else if(cmd==='back'){
   if(returnTo){
    next=Array.from(root.querySelectorAll('[data-dc]')).find(el=>el.dataset.dc===returnTo.cmd&&el.dataset.id===returnTo.id);
    if(next)window.scrollTo({top:returnTo.y,behavior:'instant'});
    returnTo=null
   }
   next||=$('search')
  }
  else if(cmd==='row')next=root.querySelector('[data-r]');
  else if(cmd==='clear')next=root.querySelector('#dc-filter-title,#dc-query');
  else if(cmd==='prev'||cmd==='next')next=root.querySelector('[data-dc="'+cmd+'"]:enabled')||root.querySelector('.dc-grid');
  else if(!['column','append','reuse'].includes(cmd))next=root.querySelector('.dc-navigation [aria-pressed=true]');
  next?.focus({preventScroll:true})
 }
 function closeMenu(e){
  const menu=root?.querySelector('.dc-more[open]');
  if(menu&&!menu.contains(e.target))menu.open=false
 }
 document.addEventListener('pointerdown',closeMenu);
 document.addEventListener('focusin',closeMenu);
 let route='';
 function mount(board,items,runId='',next={}){
  const changedProject=project!==(next.project||'');
  const refreshList=changedProject||context.picker!==next.picker||runs!==items;
  context=next;runs=items;project=context.project||'';
  if(!root?.isConnected||changedProject){
   returnTo=null;
   const saved=context.state?.data;
   if(saved?.project===project){
    filter=typeof saved.filter==='string'?saved.filter:'';
    search=typeof saved.search==='string'?saved.search:'';
    trash=saved.trash===true
   }else if(changedProject||context.state){filter=search='';trash=false}
   if(changedProject&&!dirty&&!workbench.pending())closeEditor()
  }
  setScope();
  const target=new URLSearchParams(location.search).get('dataset');
  runId=target?'dataset:'+target:runId||'';
  if(root?.isConnected&&route===runId){
   if(refreshList&&view==='list'&&!busy){
    const focus=root.contains(document.activeElement)&&document.activeElement.id;
    render();
    if(focus)document.getElementById(focus)?.focus({preventScroll:true})
   }
   return
  }
  const direct=target||runId&&runs.some(r=>r.id===runId&&!r.deleted);
  const changed=route!==runId||runId&&!direct;
  route=runId;
  busy=false;
  root=document.createElement('section');root.id='data-center';board.replaceChildren(root);
  root.addEventListener('paste',paste);root.addEventListener('input',input);root.addEventListener('change',change);
  root.addEventListener('keydown',dataChart.inspect);
  root.addEventListener('keydown',keydown);
  root.addEventListener('click',dataChart.inspect);
  root.addEventListener('chart-source',e=>{
   sampleLedger.show(data,e.detail,Number(e.target.dataset.metric),e.target,runs)
  });
  root.addEventListener('click',e=>{
   const card=e.target.closest('[data-sample-index]');
   if(card&&view==='samples')return sampleLedger.open(data,subset(),Number(card.dataset.sampleIndex),card,runs);
   if(e.target.closest('[data-chart-recommend]')){
    workbench.recommend(data,subset().map(i=>data.rows[i]));
    redrawChart('[data-chart-recommend]');return
   }
   const tool=e.target.closest('[data-kind],[data-chart-undo],[data-chart-redo],[data-group-batch]');
   if(tool){
    if(tool.hasAttribute('data-group-batch')){
     workbench.batch(data,()=>redrawChart('[data-group-batch]'));return
    }
    if(tool.dataset.kind){
     if(tool.getAttribute('aria-pressed')==='true')return;
     workbench.change('kind',tool.dataset.kind);redrawChart('[data-kind][aria-pressed=true]');return
    }
    const redo=tool.hasAttribute('data-chart-redo');
    workbench.step(redo);redrawChart(redo?'[data-chart-redo]':'[data-chart-undo]');return
   }
   const unpick=e.target.closest('[data-unpick],#dc-group-all');
   if(unpick){
    workbench.unpick(unpick.id==='dc-group-all'?null:Number(unpick.dataset.unpick));redrawChart('#dc-group-pick');return
   }
   const jump=e.target.closest('[data-jump]');
   if(jump){
    const target=$(jump.dataset.jump);
    target.focus({preventScroll:true});target.scrollIntoView({block:'start'});return
   }
   const b=e.target.closest('[data-dc]');if(b)activate(b)
  });
  if(view==='import')view=data?'table':'list';
  if((direct||changed)&&!dirty&&!workbench.pending()){
   const mounted=root;
   closeEditor();
   root.innerHTML='<p id="dc-error" role="alert" class="bad"></p><p class="sub" role="status">正在读取实验数据…</p>';
   perform(async()=>{
    try{
     if(target){
      const item=await api('?id='+encodeURIComponent(target));
      const plot=!item.deleted&&item.columns.some(c=>c.type==='number');
      open(item,false,plot?'plot':'table');
      if(plot){await loadCharts();render()}
     }else if(direct)await records(runId,true,new URLSearchParams(location.search).get('samples')==='1');
     else{
      await library();
      if(runId)throw Error('实验不可用，请重新选择。')
     }}
    catch(e){if(root===mounted)render();throw e}
   })
  }else if(view==='list'){render();perform(library)}
  else render()
 }
 addEventListener('beforeunload',e=>{
  if(dirty||workbench.pending()){e.preventDefault();e.returnValue=true}
 });
 return {mount,refreshReading,canLeave:leave}
})();
