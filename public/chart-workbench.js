'use strict';
// Resolve saved columns by definition, including the unit. A missing reference must
// stay unresolved until the user explicitly chooses a replacement.
function createChartWorkbench({button,options,request}){
 const {label,groupKey}=LabData;
 const axes=['x','y','group'];
 const kinds=[['line','折线图'],['bar','柱状图'],['scatter','散点图']];
 const errors=[['none','无'],['sd','标准差 SD'],['sem','标准误 SEM']];
 const match=(a,b)=>a.name===b.name&&a.type===b.type&&a.unit===b.unit;
 let charts,selected,config,name,message,missing,baseline,editable,rendered,available=[];
 // History contains only plot settings. Table edits invalidate column indices.
 const past=[],future=[];
 const snapshot=()=>JSON.stringify([config,missing]);
 const plotChanged=()=>rendered!==snapshot();
 function checkpoint(){
  past.length=future.length=0;
  baseline=snapshot()
 }
 function record(before){
  if(before===snapshot())return;
  past.push(before);
  if(past.length>30)past.shift();
  future.length=0;message=''
 }
 function step(redo){
  const from=redo?future:past,to=redo?past:future;
  if(!from.length)return;
  to.push(snapshot());
  [config,missing]=JSON.parse(from.pop())
 }
 function reset(){
  charts=null;select(null)
 }
 // A copied dataset has the same columns but must never update the source chart.
 function detach(){
  selected=null;message='';checkpoint()
 }
 function select(chart,data){
  selected=chart;available=[];
  name=chart?.name||'';message='';missing={};config=null;
  if(!chart)return checkpoint();
  config={...chart.config};
  for(const key of axes){
   const ref=chart.config[key];
   if(!ref){config[key]=-1;continue}
   const i=data.columns.findIndex(c=>match(c,ref));
   if(i<0)missing[key]=label(ref);
   config[key]=i<0?-2:i
  }
  checkpoint()
 }
 // The latest measurement moves to the end of the projection. Its columns
 // can move too, including columns referenced only by undo or redo.
 function rebind(before,after){
  const mapping=before.columns.map((column,i)=>after.columns.findIndex((c,j)=>
   match(column,c)&&!!before.samples?.metrics.includes(i)===!!after.samples?.metrics.includes(j)));
  function remap(saved){
   if(!saved)return saved;
   const [settings,unresolved]=JSON.parse(saved);
   if(!settings)return saved;
   for(const key of axes){
    const i=settings[key];
    if(i<0)continue;
    const j=mapping[i];
    if(j<0)unresolved[key]=label(before.columns[i]);
    settings[key]=j<0?-2:j
   }
   return JSON.stringify([settings,unresolved])
  }
  if(config){
   [config,missing]=JSON.parse(remap(snapshot()));
   baseline=remap(baseline);
   for(const stack of [past,future])stack.forEach((item,i)=>stack[i]=remap(item))
  }
  return mapping
 }
 // Recommend a time series, a relationship between two measurements, or
 // a category comparison. Only use pairs present in the current view.
 const sampleAxes=(data,y)=>dataChart.sampleAxes?dataChart.sampleAxes(data,y):null;
 function defaults(data,rows){
  const {columns,source,runId,runLabels,samples}=data;
  const time=c=>c.type==='date'||c.type==='time'||c.type==='number'&&/时间|时长|^(time|hour|day|minute)s?$/i.test(c.name);
  const indices=columns.map((_,i)=>i);
  const numeric=indices.filter(i=>columns[i].type==='number');
  const populated=numeric.filter(i=>rows.some(r=>r[i]!==''));
  const values=populated.length?populated:numeric;
  const y=samples?.metrics.find(i=>values.includes(i))??values.findLast(i=>!time(columns[i]))??values.at(-1)??-1;
  const pairs=y<0?[]:rows.filter(r=>r[y]!=='');
  const complete=i=>pairs.every(r=>r[i]!=='');
  const groupable=i=>{
   const n=new Set(pairs.map(r=>r[i])).size;
   return n>1&&n<=8
  };
  const field=i=>!source||i>=9;
  const categories=indices.filter(i=>field(i)&&i!==y&&
   (columns[i].type==='category'||columns[i].type==='text'&&/组别|分组|^(group|condition)$/i.test(columns[i].name))&&groupable(i));
  // Identity, never a mutable display name. Keep >8 runs grouped so the
  // picker can request an explicit subset instead of pooling all rows.
  const byRun=source&&!runId&&runLabels&&new Set(pairs.map(r=>r[7])).size>1;
  const sample=sampleAxes(data,y);
  if(sample){
   const timed=sample.observed??indices.find(i=>field(i)&&i!==y&&time(columns[i]));
   const x=timed!=null&&complete(timed)&&new Set(pairs.map(r=>r[timed])).size>1?timed:-1;
   const group=byRun?7:sample.group>=0?sample.group:categories[0]??-1;
   return {kind:'scatter',x,y,group,aggregate:'raw',error:'none'}
  }
  const group=byRun?7:categories[0]??-1;
  let x=indices.findIndex(i=>field(i)&&i!==y&&time(columns[i])&&complete(i));
  let kind='line',aggregate='raw';
  if(x<0&&group>=0){kind='bar';aggregate='mean'}
  else if(x<0){
   x=values.find(i=>i!==y&&complete(i))??-1;
   if(x>=0)kind='scatter';
   else if(source&&new Set(pairs.map(r=>r[2])).size>1)x=2;
   else if(pairs.length<2)kind='bar'
  }
  return {kind,x,y,group,aggregate,error:'none'}
 }
 function recommend(data,rows){
  const before=snapshot();
  config=defaults(data,rows);missing={};record(before)
 }
 // During table edits a removed column must never silently select its neighbour.
 function drop(index,column){
  if(!config)return;
  past.length=future.length=0;
  for(const key of axes){
   if(config[key]===index){missing[key]=label(column);config[key]=-2}
   else if(config[key]>index)config[key]--
  }
 }
 function editColumn(index,column,oldType){
  if(!config)return;
  past.length=future.length=0;
  if(config.group===index&&oldType!==column.type)delete config.groupValues;
  if(config.y===index&&column.type!=='number'){
   missing.y=label(column);config.y=-2
  }
  if(axes.some(key=>config[key]===index||config[key]===-2))baseline=null
 }
 const changed=()=>snapshot()!==baseline||name.trim()!==(selected?.name||'');
 const pending=()=>editable&&!!config&&changed();
 const owns=data=>!!selected&&selected.datasetId===data.id;
 function choose(id,data){
  if(pending()&&!confirm('切换图表会放弃未保存的图表设置，继续吗？'))return;
  select(charts?.find(c=>c.id===id),data)
 }
 async function load(data,refresh=false){
  if(charts&&!refresh)return;
  if(refresh&&selected&&pending()&&!confirm('重新读取会放弃未保存的图表设置，继续吗？'))return;
  const initial=!charts;
  const result=await request();
  charts=result.charts;
  if(initial&&data.runId){
   const local=charts.filter(c=>c.datasetId===data.id);
   const compatible=local.find(c=>axes.every(k=>!c.config[k]||data.columns.some(col=>match(col,c.config[k]))));
   // Imported configurations keep unresolved axes visible until explicitly mapped.
   if(local.length)select(compatible||local[0],data)
  }
  if(refresh&&selected){
   const current=charts.find(c=>c.id===selected.id);
   select(current,data);
   if(!current)message='原图表已移除。'
  }
 }
 function suggested(data){
  if(selected)return selected.name;
  const kind=kinds.find(k=>k[0]===config.kind)[1];
  const metric=data.columns[config.y]?.name||'读数';
  const title=metric.slice(0,80).toWellFormed()+' · '+(config.group>=0?'分组':'')+kind;
  const taken=new Set(charts?.filter(c=>c.datasetId===data.id).map(c=>c.name));
  let value=title;
  for(let i=2;taken.has(value);i++)value=title+' '+i;
  return value
 }
 function toolbar(showRecommend){
  const paths={line:'M3 17l6-8 5 4 7-9',bar:'M3 20h18M6 16V9m6 7V4m6 12v-5',
   scatter:'M4 16h1m3-7h1m3 5h1m2-9h1m3 5h1'};
  const buttons=kinds.map(([kind,title])=>`<button type="button" data-kind="${kind}" aria-pressed="${kind===config.kind}" aria-label="${title}">
   <svg viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="${kind==='scatter'?3.5:1.75}" fill="none"><path d="${paths[kind]}"/></svg>${title.slice(0,2)}</button>`).join('');
  return `<div class="dc-chart-toolbar">
    <div class="dc-kinds" role="group" aria-label="图表类型">${buttons}</div>
    ${showRecommend?'<button type="button" class="action" title="根据当前有值的列重新选图" data-chart-recommend>自动选图</button>':''}
    <button type="button" class="btn only ghost" data-chart-undo aria-label="撤销图表设置" title="撤销图表设置" ${past.length?'':'disabled'}>${icon('redo')}</button>
    <button type="button" class="btn only ghost" data-chart-redo aria-label="重做图表设置" title="重做图表设置" ${future.length?'':'disabled'}>${icon('redo')}</button>
   </div>`
 }
 function library(data,datasets,canRecommend){
  const labels=new Map(datasets.map(d=>[d.id,d.name]));
  const local=[],other=[];
  for(const c of charts||[]){
   if(c.datasetId===data.id)local.push([c.id,c.name]);
   else other.push([c.id,(labels.get(c.datasetId)||'其他数据集')+' / '+c.name])
  }
  const group=(title,items)=>items.length?`<optgroup label="${title}">${options(items,selected?.id)}</optgroup>`:'';
  return `<div class="dc-chart-head">
    <div class="row dc-chart-library"><select id="dc-chart-list" aria-label="打开已保存图表或复用其他数据集的图表">
     <option value="">新图表</option>
     ${group('当前数据集',local)}${group('复用其他数据集的配置',other)}</select>
     ${button('chartRefresh','','only ghost','refresh','aria-label="刷新图表列表" title="刷新图表列表"')}</div>
    ${toolbar(canRecommend)}</div>`
 }
 // Build the picker from the whole dataset so temporary table filters cannot
 // erase a saved comparison. Only the matching rows feed the chart and tables.
 function comparison(data,rows){
  const {group,groupValues=[]}=config;
  if(group<0)return {count:rows.length,controls:'',notice:''};
  const key=v=>groupKey(v,data.columns[group].type);
  const display=v=>group===7&&data.runLabels&&Object.hasOwn(data.runLabels,v)?data.runLabels[v]:v||'（空白）';
  const picked=new Set(groupValues.map(key)),groups=new Map();
  for(const row of data.rows){
   const value=row[group],k=key(value);
   if(!groups.has(k))groups.set(k,value)
  }
  available=[];
  for(const [k,value] of groups)if(!picked.has(k))available.push(value);
  const selected=groupValues.length,full=selected===8;
  const hint=full?'已选满 8 组':!available.length?'没有更多分组':selected?'添加分组':'全部分组';
  const tags=groupValues.map((v,i)=>{
   const missing=!groups.has(key(v)),title=display(v)+(missing?'（本表缺失）':'');
   return `<button type="button" class="dc-picked${missing?' dc-absent':''}" data-unpick="${i}" aria-label="移除分组 ${safe(title)}" title="${safe(title)}">
    ${dataChart.swatch?.(i)??''}<span>${safe(title)}</span>${icon('x')}</button>`
  }).join('');
  const controls=`<div class="dc-group-tools">
   <div class="between"><label for="dc-group-pick">对比分组 <small class="sub">${selected?'已选 '+selected+' / 8':'共 '+groups.size+' 组'}</small></label>
    <button type="button" class="action" aria-haspopup="dialog" data-group-batch>${icon('grid')} 批量选组</button></div>
   <div class="row"><select id="dc-group-pick" ${full||!available.length?'disabled':''}>
    <option value="" disabled selected>${hint}</option>${full?'':options(available.map((v,i)=>[i,display(v)]),-1)}</select>
    ${selected?'<button type="button" class="btn ghost" id="dc-group-all">全部</button>':''}</div>
   ${tags?'<div class="row dc-picks">'+tags+'</div>':''}
  </div>`;
  if(!selected)return {count:rows.length,controls,notice:''};
  const count=rows.reduce((n,r)=>n+Number(picked.has(key(r[group]))),0);
  const absent=groupValues.filter(v=>!groups.has(key(v)));
  const msg=absent.length?'本表缺少 '+absent.length+' 个已选分组。仅统计匹配的组，可移除缺失项或重新选择。':
   !count?'筛选范围内没有选中分组的记录。请重置表格筛选或更改对比分组。':'';
  return {count,controls,notice:msg?`<p role="status" class="notice warn">${msg}</p>`:''}
 }
 function setGroups(values){
  const before=snapshot();
  if(values.length)config.groupValues=values;
  else delete config.groupValues;
  record(before)
 }
 function batch(data,redraw){
  openGroupPicker({data,group:config.group,values:config.groupValues,onApply:values=>{
   setGroups(values);redraw()
  }})
 }
 function pick(index){
  const values=config.groupValues||[];
  if(values.length===8||available[index]===undefined)return;
  setGroups([...values,available[index]])
 }
 function unpick(index){
  const values=(config.groupValues||[]).filter((_,i)=>index!==null&&i!==index);
  setGroups(values)
 }
 function settings(data,dirty,readonly,groups,sample,unbound){
  const modes=[['raw','原始值'],['mean',sample?'按行均值':'均值']];
  if(sample||unbound)modes.push(['sample','按样品均值']);
  const {columns}=data;
  const cols=columns.map((c,i)=>[i,label(c)]);
  const numbers=cols.filter(([i])=>columns[i].type==='number');
  const input=(key,title,items)=>`<label class="field">${title}<select data-plot="${key}"${config[key]===-2?' aria-invalid="true"':''}>
    ${config[key]===-2?`<option value="-2" disabled selected>请重新选择 · ${safe(missing[key])}</option>`:''}
    ${options(items,config[key])}</select></label>`;
  const own=owns(data)&&!readonly;
  const disabled=dirty||!data.id||readonly||unbound||!numbers.length||Object.keys(missing).length?'disabled':'';
  const hint=readonly?(data.source?'将筛选结果另存为数据集后可保存图表。':'只读预览。请在当前版本中保存图表。'):
    dirty||!data.id?'先保存数据集，再保存图表。':data.runId?'图表随执行记录更新。':'图表保留对比分组，不保存临时筛选。';
  return `<div class="dc-inspector" id="dc-chart-controls" tabindex="-1">
   <div class="dc-axis">
    ${input('x','横轴',[[-1,config.aggregate==='raw'?'行序':'整体汇总'],...cols])}${input('y','纵轴',numbers)}
    ${input('aggregate','统计方式',modes)}${input('error','误差棒',errors)}
   </div>
   <p class="sub" role="status">${config.aggregate==='sample'?'先对同一样品取均值，再按样品统计。':config.aggregate==='raw'?(sample&&data.source?'选误差棒后按样品计算均值。':'选误差棒后自动计算均值。'):config.x<0?'每组汇总为一个均值。':'组内横轴相同的读数取均值。'}</p>
   ${input('group','分组依据',[[-1,'不分组'],...cols])}
   ${groups}
   <div class="dc-chart-save">
    <label class="field">图表名称<input id="dc-chart-name" maxlength="100" placeholder="${safe(suggested(data))}" value="${safe(name)}"></label>
    <div class="sub" id="dc-chart-state" role="status">${safe(status(data))}</div>
    <div class="row dc-chart-buttons">
     ${!readonly&&(dirty||!data.id)?button('save','保存数据集','primary','save'):''}
     ${data.source||(!dirty&&data.id&&!readonly)?button('freeze','保存本次结果',readonly?'primary':'tint','history',unbound||config.y<0||Object.keys(missing).length?'disabled':''):''}
     ${!readonly&&data.id&&!dirty?button('chartSave',own?'更新图表':selected?'保存到本表':'保存图表','primary','save',disabled):''}
     ${own&&!dirty?button('chartCopy','另存为','','copy',disabled)+button('chartDelete','','only ghost danger','trash','aria-label="删除图表" title="删除图表"'):''}
    </div>
    <p class="bad" id="dc-chart-alert" role="alert"></p>
    <p class="sub">${hint}</p>
   </div>
   <button class="action dc-jump" type="button" data-jump="chart-title">返回预览 ↑</button>
  </div>`
 }
 function status(data){
  if(selected&&!owns(data))return '复用配置，原图表保持不变。';
  if(!selected)return message||(changed()?'图表设置尚未保存':'');
  return changed()?'图表设置尚未保存':'已保存 · v'+selected.version
 }
 function render(data,rows,datasets,dirty,readonly){
  editable=!readonly;
  if(!config){config=defaults(data,rows);checkpoint()}
  else if(config.y===-1){
   // A newly added numeric column must not clear a previously removed X or group.
   const y=data.columns.findLastIndex(c=>c.type==='number');
   if(y>=0){
    const fresh=!changed();
    config.y=y;
    if(fresh)checkpoint()
   }
  }
  rendered=snapshot();
  const head=library(data,datasets,!Object.keys(missing).length&&config.y>=0);
  const comparisonView=comparison(data,rows);
  const sample=sampleAxes(data,config.y);
  const unbound=config.aggregate==='sample'&&(!sample||config.sample&&!match(data.columns[sample.sample],config.sample));
  const controls=settings(data,dirty,readonly,comparisonView.controls,sample,unbound);
  const invalid=Object.values(missing);
  let plot='';
  if(invalid.length)plot=`<p class="notice warn" role="alert">找不到列名、类型和单位都匹配的列（${safe(invalid.join('、'))}）。请重新选择标记的字段。</p>`;
  else if(unbound)plot='<p class="notice warn" role="alert">当前指标缺少匹配的样品编号。请改用原始值，核对编号列后重新选择统计方式。</p>';
  else if(config.y<0)plot='<p class="dash-empty">'+(data.source?'在流程中添加数值字段并填写记录，即可分析。':'需要至少一列数值。请在「列与关联」中设置。')+'</p>';
  else if(data.runId&&!rows.length)plot='<p class="dash-empty">'+(data.rows.length?'没有符合筛选条件的记录。请重置筛选后再试。':'还没有执行记录。可先保存图表设置，记录后重新打开即可查看。')+'</p>';
  else if(comparisonView.count||!comparisonView.notice){
   // The filtered rows retain object identity even after sorting and grouping.
   // Ordinary datasets (including copied snapshots) never link to live records.
   const origins=data.source?new Map(data.rows.map((row,i)=>[row,i])):null;
   plot=dataChart.render(data.columns,rows,config,{groupLabels:config.group===7?data.runLabels:null,samples:sample,origins});
   if(data.source&&config.group===0&&!data.runId){
    const names=new Map();
    if(rows.some(r=>names.has(r[0])?names.get(r[0])!==r[7]:(names.set(r[0],r[7]),false)))
     plot='<p class="notice warn" role="status">同名实验将合并。要分开比较，请按「实验 ID」分组。</p>'+plot
   }
  }
  return head+`<div class="dc-workbench">${controls}
   <section class="stack dc-output" aria-label="图表预览与统计">
    <div class="between dc-plot-heading"><h2 id="dc-chart-title" tabindex="-1">${safe(name.trim()||suggested(data))}</h2>
     ${comparisonView.count!==data.rows.length?`<span class="sub">${comparisonView.count} / ${data.rows.length} 行</span>`:''}
     <button class="action dc-jump" type="button" data-jump="chart-controls">调整图表 ↓</button></div>
    ${comparisonView.notice}${plot}
   </section></div>`
 }
 function rename(value,data){
  name=value;message='';
  document.getElementById('dc-chart-alert').textContent='';
  document.getElementById('dc-chart-title').textContent=name.trim()||suggested(data);
  document.getElementById('dc-chart-state').textContent=status(data)
 }
 function change(key,value,data){
  const valueForKey=axes.includes(key)?Number(value):value;
  if(config[key]===valueForKey)return;
  const before=snapshot();
  config[key]=valueForKey;
  delete missing[key];
  if(key==='group')delete config.groupValues;
  if(key==='aggregate')delete config.sample;
  if(key==='error'&&value!=='none'&&config.aggregate==='raw'){
   // For sample records, repeated rows may come from the same specimen.
   config.aggregate=data?.source&&sampleAxes(data,config.y)?'sample':'mean'
  }
  if(key==='aggregate'&&value==='raw')config.error='none';
  record(before)
 }
 async function action(cmd,data,dirty,readonly){
  if(cmd==='chartRefresh')return load(data,true);
  if(!data.id||readonly)throw Error('请先打开已保存的数据集。');
  const own=owns(data);
  if(cmd==='chartDelete'){
   if(!own||!confirm('删除已保存的图表「'+selected.name+'」？数据集和其他图表都会保留。'))return;
   await request({action:'delete',datasetId:data.id,id:selected.id,version:selected.version});
   charts=charts.filter(c=>c.id!==selected.id);
   select(null);message='图表已删除';return
  }
  if(dirty||config.y<0||Object.keys(missing).length)throw Error('请检查坐标轴并先保存数据集。');
  const requested=name.trim()||suggested(data);
  if(config.groupValues&&new TextEncoder().encode(JSON.stringify(config.groupValues)).length>32768)
   throw Error('选中的分组名称合计超过 32 KiB，请减少分组或缩短组名。');
  const update=own&&cmd==='chartSave';
  const title=!update&&own&&requested===selected.name?requested.slice(0,95).toWellFormed()+' · 副本':requested;
  const payload={...config};
  if(config.aggregate==='sample'){
   const sample=sampleAxes(data,config.y);
   if(!sample||config.sample&&!match(data.columns[sample.sample],config.sample))throw Error('请核对样品编号列。');
   payload.sample=data.columns[sample.sample]
  }
  for(const key of axes)payload[key]=data.columns[config[key]]??null;
  const result=await request({action:update?'save':'create',id:update?selected.id:undefined,datasetId:data.id,
    version:update?selected.version:0,name:title,config:payload});
  charts=[result,...(charts||[]).filter(c=>c.id!==result.id)];
  select(result,data)
 }
 reset();
 function current(data){
  if(!config||Object.keys(missing).length)throw Error('请先检查图表设置。');
  return {config:structuredClone(config),name:name.trim()||suggested(data)}
 }
 return {current,reset,detach,load,render,action,change,rename,choose,drop,editColumn,pending,pick,unpick,batch,step,recommend,plotChanged,rebind}
}
