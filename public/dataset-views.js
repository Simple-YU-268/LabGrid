'use strict';
// Stateless markup for the catalog and editor; only pagination clamping is reported to the controller.
function datasetViews({button,tool,options,date,actions,pageSize,readonly,chartReadonly,subset,workbench,label,valid,types,runOptions,setPage},{runs,list,data,history,dirty,trash,filter,search,view,rowIndex,query,sort,asc,matchColumn,matchValue,revision,savedMessage,retryReading,scope,context,project,page:currentPage}){
 let page=currentPage;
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
 function index(){
  return `<div class="dc-library-head">
   <h1>实验数据中心</h1>
   <div class="row"><a class="btn ghost" href="/office.html">${icon('table')} 表格与文档</a>${button('results','已存结果','ghost','history')}${button('import','导入数据','','up')}</div>
   ${button('new','新建数据集','primary','plus')}</div>
   <div class="panel dc-source">${context.picker||'<h2>执行记录汇总</h2>'}
    <div class="row"><select id="dc-filter" aria-label="按关联实验筛选记录、数据集和已存结果">${runOptions()}</select>
     ${button('source','<span><span>查看</span>汇总</span>','tint','chart','aria-label="查看汇总" title="每轮取最新记录"'+(scope.canSummarize?'':' disabled'))}</div>
    ${project?'<div class="row">'+button('projectSource','汇总本项目','tint','chart','aria-label="汇总本项目" title="仅当前项目的最新执行记录（含归档）"'+(scope.canSummarizeProject?'':' disabled'))+'</div>':''}</div>
   <section class="panel dc-box"><div class="between dc-catalog-bar">
    <div role="group" aria-label="数据集范围" class="row dc-tabs">${['数据集 <span id="dc-count">'+countDatasets()+'</span>','回收站'].map((t,i)=>button('trashTab',t,'ghost','','data-trash="'+i+'" aria-pressed="'+(trash===!!i)+'"')).join('')}</div>
    <div class="row"><input type="search" id="dc-search" placeholder="搜索名称或实验" aria-label="搜索数据集" value="${safe(search)}">${tool('reload','刷新','refresh')}</div></div>
    <div id="dc-list">${catalog()}</div></section>`
 }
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
  page=Math.min(page,total-1);setPage(page);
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
   data.source?(data.projectName?'项目：'+data.projectName+' · '+data.projectMembers.length+' 个实验（含归档）':'全部实验'):(scope.crossProject(data)?'跨项目 · ':'')+data.links.map(scope.name).join('、');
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
 return {catalog,countDatasets,index,filters,filterTitle,content,editor,importer};
}
