'use strict';
// Only column definitions travel between datasets. A missing reference must
// stay unresolved until the user explicitly chooses a replacement.
function createChartWorkbench({button,options,request}){
 const {label}=LabData;
 const axes=['x','y','group'];
 const kinds=[['line','折线图'],['bar','柱状图'],['scatter','散点图']];
 const errors=[['none','无'],['sd','标准差 SD'],['sem','标准误 SEM']];
 const match=(a,b)=>a.name===b.name&&a.type===b.type&&a.unit===b.unit;
 let charts,selected,config,name,message,edited,missing;
 function reset(){
  charts=null;select(null)
 }
 // A copied dataset has the same columns but must never update the source chart.
 function detach(){
  selected=null;message='';edited=!!name
 }
 function select(chart,data){
  selected=chart;
  name=chart?.name||'';message='';edited=false;missing={};config=null;
  if(!chart)return;
  config={...chart.config};
  for(const key of axes){
   const ref=chart.config[key];
   if(!ref){config[key]=-1;continue}
   const i=data.columns.findIndex(c=>match(c,ref));
   if(i<0)missing[key]=label(ref);
   config[key]=i<0?-2:i
  }
 }
 function defaults({columns,source}){
  const y=columns.findLastIndex(c=>c.type==='number');
  const x=source?2:columns.findIndex((c,i)=>i!==y&&['time','date','number'].includes(c.type));
  return {kind:'line',x,y,group:source?0:-1,aggregate:'raw',error:'none'}
 }
 // During table edits a removed column must never silently select its neighbour.
 function drop(index,column){
  if(!config)return;
  for(const key of axes){
   if(config[key]===index){missing[key]=label(column);config[key]=-2;edited=true}
   else if(config[key]>index)config[key]--
  }
 }
 function editColumn(index,column){
  if(!config)return;
  if(config.y===index&&column.type!=='number'){
   missing.y=label(column);config.y=-2
  }
  if(axes.some(key=>config[key]===index||config[key]===-2))edited=true
 }
 const pending=()=>edited&&!!(selected||name.trim());
 const owns=data=>!!selected&&selected.datasetId===data.id;
 function choose(id,data){
  if(pending()&&!confirm('切换图表会放弃未保存的图表设置，继续吗？'))return;
  select(charts?.find(c=>c.id===id),data)
 }
 async function load(data,refresh=false){
  if(charts&&!refresh)return;
  if(refresh&&selected&&pending()&&!confirm('重新读取会放弃未保存的图表设置，继续吗？'))return;
  const result=await request();
  charts=result.charts;
  if(refresh&&selected){
   const current=charts.find(c=>c.id===selected.id);
   select(current,data);
   if(!current)message='原图表已移除。'
  }
 }
 function library(data,datasets){
  const labels=new Map(datasets.map(d=>[d.id,d.name]));
  const local=[],other=[];
  for(const c of charts||[]){
   if(c.datasetId===data.id)local.push([c.id,c.name]);
   else other.push([c.id,(labels.get(c.datasetId)||'其他数据集')+' / '+c.name])
  }
  const group=(title,items)=>items.length?`<optgroup label="${title}">${options(items,selected?.id)}</optgroup>`:'';
  return `<div class="between dc-chart-head"><h2>${icon('chart')} 可视化分析工作台</h2>
    <button class="action dc-jump" type="button" data-jump="chart-title">查看图表 ↓</button>
    <div class="row"><select id="dc-chart-list" aria-label="打开已保存图表或复用其他数据集的图表">
     <option value="">${charts?.length?'新图表':'新图表 · 暂无已保存图表'}</option>
     ${group('当前数据集',local)}${group('复用其他数据集的配置',other)}</select>
     ${button('chartRefresh','','only','redo','aria-label="刷新图表列表" title="刷新图表列表"')}</div></div>`
 }
 function settings(data,dirty,readonly){
  const {columns}=data;
  const cols=columns.map((c,i)=>[i,label(c)]);
  const numbers=cols.filter(([i])=>columns[i].type==='number');
  const input=(key,title,items)=>`<label class="field">${title}<select data-plot="${key}"${config[key]===-2?' aria-invalid="true"':''}>
    ${config[key]===-2?`<option value="-2" disabled selected>请重新选择 · ${safe(missing[key])}</option>`:''}
    ${options(items,config[key])}</select></label>`;
  const own=owns(data)&&!readonly;
  const disabled=dirty||!data.id||readonly||!numbers.length||Object.keys(missing).length?'disabled':'';
  const hint=data.source?'先另存筛选结果并保存数据集，即可保存图表。':readonly?'只读预览。请在当前版本中保存图表。':
   dirty||!data.id?'请先保存数据集，再保存图表。':'仅保存图表设置，筛选和排序只影响当前视图。';
  return `<div class="dc-inspector">
   <label class="field">图表名称<input id="dc-chart-name" maxlength="100" placeholder="输入图名以保存" value="${safe(name)}"></label>
   <div class="dc-axis">
    ${input('kind','图形',kinds)}${input('group','分组',[[-1,'不分组'],...cols])}
    ${input('x','横轴',[[-1,config.aggregate==='mean'?'整体汇总':'行序'],...cols])}${input('y','纵轴',numbers)}
    ${input('aggregate','显示方式',[['raw','原始值'],['mean','均值']])}${input('error','误差棒',errors)}
   </div>
   <p class="sub">${config.aggregate==='raw'?'选择误差棒会自动切换到均值。':config.x<0?'每组汇总为一个均值。':'合并同组中横轴相同的有效读数。'}</p>
   <div class="row dc-chart-buttons">
    ${button('chartSave',own?'更新图表':selected?'保存到本表':'保存图表','primary','save',disabled)}
    ${own?button('chartCopy','另存为','','',disabled)+button('chartDelete','','only danger','trash','aria-label="删除图表" title="删除图表"'):''}
   </div>
   <div class="sub" id="dc-chart-state" role="status">${safe(status(data))}</div>
   <p class="sub">${hint}</p>
  </div>`
 }
 function status(data){
  if(selected&&!owns(data))return '复用配置，原图表保持不变。';
  if(pending())return '图表设置尚未保存';
  return message||(selected?'已保存 · v'+selected.version:'')
 }
 function render(data,rows,datasets,dirty,readonly){
  if(!config||config.y===-1)config=defaults(data);
  const head=library(data,datasets);
  const controls=settings(data,dirty,readonly);
  const invalid=Object.values(missing);
  const plot=invalid.length?`<p class="notice warn" role="alert">找不到列名、类型和单位都匹配的列（${safe(invalid.join('、'))}）。请重新选择标记的字段。</p>`:
   config.y<0?'<p class="dash-empty">需要至少一列数值。请在「列与关联」中设置。</p>':dataChart.render(data.columns,rows,config);
  return head+`<div class="dc-workbench">${controls}
   <section class="stack dc-output" aria-label="图表预览与统计">
    <div class="between"><h3 id="dc-chart-title" tabindex="-1">${safe(name.trim()||'图表预览')}</h3><span class="tag neutral">${rows.length} / ${data.rows.length} 行</span></div>
    ${plot}
    <button class="action dc-jump" type="button" data-jump="chart-list">调整图表 ↑</button>
   </section></div>`
 }
 function rename(value,data){
  name=value;edited=true;
  document.getElementById('dc-chart-title').textContent=name.trim()||'图表预览';
  document.getElementById('dc-chart-state').textContent=status(data)
 }
 function change(key,value){
  config[key]=axes.includes(key)?Number(value):value;
  delete missing[key];
  if(key==='error'&&value!=='none')config.aggregate='mean';
  if(key==='aggregate'&&value==='raw')config.error='none';
  edited=true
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
  if(!name.trim())throw Error('请填写图表名称。');
  const update=own&&cmd==='chartSave';
  const title=!update&&own&&name.trim()===selected.name?name.trim().slice(0,95)+' · 副本':name.trim();
  const payload={...config};
  for(const key of axes)payload[key]=data.columns[config[key]]??null;
  const result=await request({action:update?'save':'create',id:update?selected.id:undefined,datasetId:data.id,
    version:update?selected.version:0,name:title,config:payload});
  charts=[result,...(charts||[]).filter(c=>c.id!==result.id)];
  select(result,data)
 }
 reset();
 return {reset,detach,load,render,action,change,rename,choose,drop,editColumn,pending}
}
