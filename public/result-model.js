// Both preview and server resolve the same filter against a specific source version.
// The server never persists client-supplied rows, labels, SVG or aggregates.
'use strict';
globalThis.LabResults=(()=>{
 function subset(data,{query,matchColumn,matchValue,sort,asc}){
  const term=query.trim().toLowerCase();
  const rows=data.rows.map((_,i)=>i).filter(i=>(matchColumn<0||data.rows[i][matchColumn]===matchValue)&&
   (!term||data.rows[i].some(v=>v.toLowerCase().includes(term))));
  if(sort>=0){
   const compare=new Intl.Collator('zh-CN',{numeric:true}).compare;
   rows.sort((a,b)=>{
    const x=data.rows[a][sort],y=data.rows[b][sort];
    if(!x||!y)return +!x- +!y;
    return (asc?1:-1)*(data.columns[sort].type==='number'?Number(x)-Number(y):compare(x,y))
   })
  }
  return rows
 }
 // Only the mounted editor uses this one-entry cache. The server always
 // recomputes the selection when freezing a result. Call clear on row edits.
 function createSubsetCache(){
  let data,key,indices;
  return {
   get(next,filter){
    const signature=JSON.stringify([filter.query,filter.matchColumn,filter.matchValue,filter.sort,filter.asc]);
    if(data!==next||key!==signature){
     const selected=Object.freeze(subset(next,filter));
     data=next;key=signature;indices=selected
    }
    return indices
   },
   clear(){data=key=indices=undefined}
  }
 }
 function freeze(data,input,settings){
  const {columns}=data;
  const {x=-1,y,group=-1,kind,aggregate,error,groupValues}=input||{};
  const {query='',matchColumn=-1,matchValue='',sort=-1,asc=true}=settings||{};
  const index=i=>Number.isInteger(i)&&i>=-1&&i<columns.length;
  if(!index(x)||!index(y)||columns[y]?.type!=='number'||!index(group)||!['line','bar','scatter'].includes(kind)||
    !['raw','mean','sample'].includes(aggregate)||!['none','sd','sem'].includes(error)||aggregate==='raw'&&error!=='none')
    throw Error('请先检查图表设置。');
  if(!index(sort)||!index(matchColumn)||typeof query!=='string'||query.length>4000||typeof matchValue!=='string'||
      matchValue.length>4000||typeof asc!=='boolean')throw Error('请检查表格筛选。');
  const config={x,y,group,kind,aggregate,error},filter={query,matchColumn,matchValue,sort,asc};
  if(groupValues!==undefined){
   const type=columns[group]?.type;
   if(!type||!Array.isArray(groupValues)||!groupValues.length||groupValues.length>8||
    groupValues.some(v=>!LabData.valid(v,type))||new Set(groupValues.map(v=>LabData.groupKey(v,type))).size!==groupValues.length)
    throw Error('请检查选中的分组。');
   config.groupValues=groupValues
  }
  const samples=LabChart.sampleAxes(data,y);
  if(aggregate==='sample'&&!samples)throw Error('请先核对样品编号列。');
  const selected=subset(data,filter);
  const origins=new Map(selected.map(i=>[data.rows[i],i]));
  const analysis=LabChart.analyze(columns,selected.map(i=>data.rows[i]),config,
    {samples,origins,groupLabels:group===7?data.runLabels:null});
  if(analysis.warning)throw Error(analysis.warning);
  if(!analysis.summary.n)throw Error('没有可保存的有效读数。');
  const valid=new Set(analysis.points.flatMap(p=>p.sources));
  const indices=selected.filter(i=>valid.has(i));
  const rows=indices.map(i=>data.rows[i]);
  const sources=indices.map(i=>data.sources?.[i]||null);
  const links=data.source?[...new Set(rows.map(r=>r[7]))]:data.links||[];
  analysis.trace=false;
  return {columns,rows,sources,indices,config,filter,analysis,links,
    sourceName:data.name,sourceVersion:data.source?null:data.version,
    ...(data.projectName?{projectName:data.projectName,projectMembers:data.projectMembers}:{})}
 }
 return {freeze,subset,createSubsetCache}
})();
