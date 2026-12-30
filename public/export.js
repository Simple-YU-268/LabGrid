'use strict';
// Build downloads locally. No remote conversion service or third-party script.
const LabExport=(()=>{
 const encoder=new TextEncoder();
 const encode=s=>encoder.encode(s);
 const table=Uint32Array.from({length:256},(_,n)=>{
  for(let i=0;i<8;i++)n=(n>>>1)^(n&1?0xedb88320:0);
  return n;
 });
 function crc32(bytes){
  let crc=-1;
  for(let j=0;j<bytes.length;j++)crc=(crc>>>8)^table[(crc^bytes[j])&255];
  return (crc^-1)>>>0;
 }
 // ZIP STORE, UTF-8 names. Long images are already compressed.
 function header(size,fields){
  const view=new DataView(new ArrayBuffer(size));
  let offset=0;
  for(const [width,n] of fields){
   if(width===4)view.setUint32(offset,n,true);else view.setUint16(offset,n,true);
   offset+=width;
  }
  return view;
 }
 function archive(){
  let offset=0,length=0,count=0;
  const files=[],directory=[];
  return {
   add(name,source){
    const path=encode(name),data=typeof source==='string'?encode(source):source;
    const metadata=[[2,20],[2,2048],[2,0],[2,0],[2,33],[4,crc32(data)],[4,data.length],[4,data.length],[2,path.length],[2,0]];
    files.push(header(30,[[4,0x04034b50],...metadata]),path,data);
    directory.push(header(46,[[4,0x02014b50],[2,20],...metadata,[2,0],[2,0],[2,0],[4,0],[4,offset]]),path);
    offset+=30+path.length+data.length;length+=46+path.length;count++;
   },
   finish(type='application/zip'){
    return new Blob([...files,...directory,header(22,[[4,0x06054b50],[2,0],[2,0],[2,count],[2,count],[4,length],[4,offset],[2,0]])],{type});
   }
  }
 }
 const esc=s=>String(s??'').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
 const sheetType='application/vnd.openxmlformats-officedocument.spreadsheetml.';
 const main='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
 const rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
 // A result can carry more than 26 columns, including source identifiers.
 function columnName(i){
  let name='';
  do{name=String.fromCharCode(65+i%26)+name;i=Math.floor(i/26)-1}while(i>=0);
  return name
 }
 function spreadsheet(sections){
  const z=archive(),refs=[],sheets=[],types=[];
  const relations=links=>`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${links.join('')}</Relationships>`;
  z.add('_rels/.rels',relations([`<Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/>`]));
  for(const [index,section] of sections.entries()){
   const id=index+1,path='worksheets/sheet'+id+'.xml';
   types.push(`<Override PartName="/xl/${path}" ContentType="${sheetType}worksheet+xml"/>`);
   refs.push(`<Relationship Id="rId${id}" Type="${rel}/worksheet" Target="${path}"/>`);
   sheets.push(`<sheet name="${esc(section.name)}" sheetId="${id}" r:id="rId${id}"/>`);
   // Untrusted free text is always an inline string, never an Excel formula.
   const rows=[section.head,...section.rows].map((row,i)=>`<row r="${i+1}">${row.map((v,j)=>{
    const address=columnName(j)+(i+1);
    if(typeof v==='number'&&Number.isFinite(v))return `<c r="${address}"><v>${v}</v></c>`;
    if(String(v??'').length>32767)throw Error('某个单元格超过 Excel 字数限制，请使用 Markdown 导出。');
    return `<c r="${address}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`
   }).join('')}</row>`).join('');
   z.add('xl/'+path,`<worksheet xmlns="${main}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="${section.head.length}" width="25" customWidth="1"/></cols><sheetData>${rows}</sheetData></worksheet>`);
  }
  z.add('[Content_Types].xml',`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${sheetType}sheet.main+xml"/>${types.join('')}</Types>`);
  z.add('xl/_rels/workbook.xml.rels',relations(refs));
  z.add('xl/workbook.xml',`<workbook xmlns="${main}" xmlns:r="${rel}"><sheets>${sheets.join('')}</sheets></workbook>`);
  return z.finish(sheetType+'sheet');
 }
 const stamp=t=>t==null?'':new Date(t+28800000).toISOString().slice(0,19).replace('T',' ');
 const wall=t=>String(t||'').replace('T',' ');
 const status={active:'进行中',paused:'暂停',finished:'结束',archived:'归档',skip:'跳过',open:'待完成',done:'完成',hold:'待核对',taken:'已登记',empty:'未登记'};
 const filePath=(file,i)=>'attachments/'+String(i+1).padStart(3,'0')+'-'+file.name;
 // Only the stored snapshot contributes to these sheets, including when
 // the live report contains a more recent version of the same task.
 const resultBasis=c=>({raw:'原始值',mean:'按行均值',sample:'按样品均值'})[c.aggregate]+(c.error==='none'?'':' ± '+c.error.toUpperCase());
 const resultSource=r=>r.sourceName+(r.sourceVersion==null?' · 版本见明细':' · v'+r.sourceVersion);
 const metric=c=>c.name+(c.unit?' ['+c.unit+']':'');
 const detailName=i=>'结果明细 '+(i+1);
 function resultSections(results){
  if(!results?.length)return [];
  const overview={name:'固定结果',head:['明细表','结果名称','保存时间（北京时间）','来源','统计方式','纵轴','横轴','分组依据','图形','有效行','样品数','n','忽略行','筛选列','筛选值','搜索','排序','结果 ID','来源标识'],rows:[]};
  const summary={name:'分组统计',head:['明细表','分组','统计方式','指标','单位','有效行','样品数','n','均值','中位数','最小值','最大值','SD','SEM'],rows:[]};
  const points={name:'图表点位',head:['明细表','分组','横轴','指标','单位','数值','n','SD','SEM'],rows:[]};
  const details=results.map((r,i)=>{
   const {columns,config:c,analysis:a,filter:f}=r,s=a.summary,y=columns[c.y],id=detailName(i);
   const axis=(k,fallback='')=>k>=0?metric(columns[k]):fallback;
   overview.rows.push([id,r.name,stamp(r.stamp),resultSource(r),resultBasis(c),metric(y),axis(c.x,c.aggregate==='raw'?'行序':'整体汇总'),
    axis(c.group,'不分组'),({bar:'柱状图',line:'折线图',scatter:'散点图'})[c.kind],r.rows.length,s.sampleCount,s.n,a.skipped,axis(f.matchColumn),f.matchValue,f.query,
    f.sort>=0?axis(f.sort)+(f.asc?' ↑':' ↓'):'',r.id,r.source]);
   for(const {name,summary:g,points:list} of a.series){
    summary.rows.push([id,name,resultBasis(c),y.name,y.unit,g.rowCount??g.n,g.sampleCount,g.n,g.mean,g.median,g.min,g.max,g.sd,g.sd==null?null:g.sd/Math.sqrt(g.n)]);
    for(const p of list)points.rows.push([id,name,p.raw,y.name,y.unit,p.py,p.n,p.sd,p.sem])
   }
   // Keep the original decimal strings and zero-padded identifiers intact.
   const meta=['原表行号','行标识','计划时间','观测时间（来源）','登记时间','更新时间','来源标识','来源版本','统计方式'];
   const head=[...meta,...columns.map(metric)];
   const rows=r.rows.map((row,j)=>{
    const origin=r.sources[j];
    return [r.indices[j]+1,origin?.rowId,origin?.planned,origin?.observed,origin?.recorded,origin?.updated,r.source,r.sourceVersion==null?row[6]:'v'+r.sourceVersion,resultBasis(c),...row]
   });
   return {name:id,head,rows,numeric:columns.flatMap((c,j)=>c.type==='number'?[j+meta.length]:[])}
  });
  return [overview,summary,points,...details]
 }
 function sections(data){
  const {guide:g,run:r,draft:d,records,files,timers,generated}=data;
  const groups=[],include=(name,head,rows)=>groups.push({name,head,rows});
  const samples=Object.entries(g?.samples||{}).sort(([a],[b])=>a.localeCompare(b,'en',{numeric:true}));
  const tasks=new Map(r.items.filter(i=>i.step).map(i=>[i.key,i]));
  const nodes=new Map(d?.nodes.map(n=>[n.key,n]));
  const step=id=>nodes.get(id)?.name||id;
  include('实验概况',['项目','内容'],[
   ['实验名称',r.name],['所属项目',r.project],['状态',status[r.state]],['负责人',r.assignee],['标签',r.tag],
   ['批次编号',g?.id],['记录人',g?.owner],['计划时间',wall(g?.plan)],['实际起点',wall(g?.zero)],['收尾时间',wall(g?.end)],
   ['流程',d?.title],['流程版本',r.draftVersion],['批次版本',r.docsVersion],['分组',g?.groups.slice(0,g.n).join(' / ')],
   ['参考文档',g?.strain],['版本与登记表',[g?.medLot,g?.medium].filter(Boolean).join(' / ')],['存放位置',g?.place],['数据文件',g?.file],
   ['模拟数据',samples.some(([,v])=>v.demo)?'含模拟值，仅供演示':'未标记'],['实验小结',g?.memo],['导出时间（北京时间）',stamp(generated)]
  ]);
  include('流程关系',['步骤','前置或基准','关系','重复次数','每次分钟','说明'],(d?.nodes||[]).map(n=>[
    n.name,n.mode==='relative'?'T0':n.mode==='fixed'?wall(n.fixed):[n.base,...(n.flow?.wait||[])].map(step).join('、'),
    [({parallel:'并行',relative:'相对时间',fixed:'固定时间',after:'跟随'})[n.mode],n.flow?.path==='yes'?'是分支':n.flow?.path==='no'?'否分支':'',n.flow?.condition?.label].filter(Boolean).join(' · '),n.count,n.len,n.details]));
  include('排期',['时间','类型','事项','处理','延期','异常'],r.items.map(i=>[
    stamp(i.start),i.group,i.title,status[i.status]||(i.done?'完成':'待处理'),i.deferred?'是':'',i.flagged?'是':'']));
  include('执行记录',['事项','同步时间','操作人','版本','状态','备注','原因','异常','离线记录时间'],records.map(v=>[
    v.title,stamp(v.stamp),v.actor,v.version,status[v.status]+(tasks.has(v.task)?'':'（已移出排期）'),v.note,v.reason,v.flagged?'是':'',stamp(v.captured)]));
  const cells=[],measurements=[];
  for(const v of records)for(const f of v.fields){
    const value=Object.hasOwn(v.values,f.id)?v.values[f.id]:undefined;
    const add=(val,row='',column='')=>cells.push([v.title,stamp(v.stamp),f.label,row,column,val,f.unit||'',v.task]);
    if(f.type==='samples'){
     for(const [i,row] of (value||[]).entries()){
      measurements.push([v.title,f.label,row.group,row.sample,row.repeat,row.value,f.unit,wall(row.observed),v.version,v.task,row.id]);
      for(const [k,label] of [['group','组别'],['sample','样品编号'],['repeat','重复编号'],['value','读数'],['observed','观测时间']])
       cells.push([v.title,stamp(v.stamp),f.label,i+1,label,row[k],k==='value'?f.unit:'',v.task])
     }
    }else if(f.type==='table'&&value?.length)value.forEach((row,i)=>row.forEach((x,j)=>add(x,i+1,f.options[j])));
    else add(Array.isArray(value)?value.join('、'):typeof value==='boolean'?(value?'是':'否'):value);
  }
  include('字段明细',['事项','记录时间','字段','行号','列名','原始值','单位','任务标识'],cells);
  if(measurements.length)include('多样品读数',['事项','指标','组别','样品编号','重复编号','读数','单位','观测时间','版本','任务标识','行标识'],measurements);
  include('样品台账',['样品编号','组别','状态','实际时间','指标 A','指标 B','说明','来源'],samples.map(([key,v])=>{
   const [h,w]=key.split('-');
   return [g.id+'-'+h.padStart(3,'0')+'H-'+w,g.groups[w.charCodeAt(0)-65],v.status==='skip'?'缺样':status[v.status]||v.status,wall(v.time),v.od,v.gas,[v.why,v.reason].filter(Boolean).join(' / '),v.demo?'模拟值':''];
  }));
  include('批次日志',['记录时间','实际时间','记录人','内容'],(g?.log||[]).map(v=>[wall(v.recorded),wall(v.when),v.who,v.text]));
  include('计时器',['名称','开始','结束','状态','设定秒数'],timers.map(v=>[v.label,stamp(v.started),stamp(v.ended),v.ended?'已结束':v.paused?'已暂停':'运行中',v.duration/1000]));
  include('附件清单',['文件名','关联步骤','说明','上传时间','上传人','字节','包内路径'],files.map((f,i)=>[
   f.name,f.title||'整个实验',f.caption,stamp(f.created),f.actor,f.bytes,filePath(f,i)]));
  const t=r.timing;
  if(t&&(t.completed||t.adjusted)){
   include('用时复盘',['统计项','结果'],[
    ['实际耗时合计（分钟）',t.timed?t.actualMinutes:'—'],['对应计划合计（分钟）',t.timed?t.plannedMinutes:'—'],
    ['耗时差（分钟）',t.timed?t.actualMinutes-t.plannedMinutes:'—'],['已填起止 / 已完成（轮）',t.timed+' / '+t.completed],
    ['晚于原计划开始（轮）',t.delayed],['已调期（轮）',t.adjusted]
   ]);
   include('计划与实际',['事项','原计划开始','生效开始','实际开始','实际结束','首次记录','开始偏差（分钟）','实际用时（分钟）'],
    [...tasks.values()].filter(i=>i.recorded||i.effective!==i.planned).map(i=>[
     i.title,stamp(i.planned),stamp(i.effective),stamp(i.actualStart),stamp(i.actualEnd),stamp(i.recorded),i.delayMinutes??'',i.actualMinutes??'']));
   if(t.steps.length)include('耗时参考',['步骤','有效轮次','流程时长（分钟）','实际中位数（分钟）'],t.steps.map(s=>[s.title,s.count,s.planned,s.median]))
  }
  return [...groups,...resultSections(data.results)];
 }
 function csv(section){
  const cell=(v,i)=>{
   const s=String(v??'');
   const number=section.numeric?.includes(i)&&/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(s);
   return '"'+(typeof v==='string'&&!number&&/^(?:[\t\r\n]|\s*[=+\-@＝＋－＠])/.test(s)?"'":'')+s.replaceAll('"','""')+'"'
  };
  return '\ufeff'+[section.head,...section.rows].map(row=>row.map(cell).join(',')).join('\r\n');
 }
 function markdown(groups){
  const line=row=>'| '+row.map(s=>esc(s).replace(/[\\|_*~\[\]`]/g,'\\$&').replace(/\r\n?|\n/g,'<br>')).join(' | ')+' |';
  return '# 实验报告\n\n'+groups.map(s=>'## '+s.name+'\n\n'+[line(s.head),line(s.head.map(()=> '---')),...s.rows.map(line)].join('\n')).join('\n\n')+'\n';
 }
 function preview(groups,heading=name=>'<h2>'+esc(name)+'</h2>'){
  return groups.map(s=>`<section>${heading(s.name)}${s.rows.length?`<div class="scroll"><table><thead><tr>${s.head.map(v=>'<th>'+esc(v)+'</th>').join('')}</tr></thead>
   <tbody>${s.rows.map(row=>'<tr>'+row.map(v=>'<td>'+esc(v??'')+'</td>').join('')+'</tr>').join('')}</tbody></table></div>`:'<p class="sub">暂无记录</p>'}</section>`).join('');
 }
 // Topological layers keep forks and joins aligned even if a step was moved.
 function flow(d,solver){
  const plan=solver.calc(d,{conflicts:false}),byKey=new Map(plan.blocks.map(b=>[b.key,b]));
  const depths=new Map(),layers=[],pos=new Map();
  function depth(b){
   if(!depths.has(b.key))depths.set(b.key,Math.max(0,...solver.parents(b.s).map(k=>1+depth(byKey.get(k)))));
   return depths.get(b.key)
  }
  for(const b of plan.blocks)(layers[depth(b)]??=[]).push(b);
  const w=Math.max(600,...layers.map(row=>row.length*282+40)),h=layers.length*147+100;
  layers.forEach((row,y)=>row.forEach((b,x)=>pos.set(b.key,{x:w/2+(x-(row.length-1)/2)*282,y:89+y*147})));
  const edges=[],nodes=[];
  for(const b of plan.blocks){
   const {x,y}=pos.get(b.key),n=b.s;
   const color=b.state!=='active'?'#758581':n.mode==='parallel'?'#3757a7':n.flow?.path?'#945810':'#106755';
   for(const k of solver.parents(n)){
    const p=pos.get(k),from=p.y+94;
    edges.push(`<path d="M${p.x} ${from} C${p.x} ${from+32},${x} ${y-30},${x} ${y-5}" fill="none" stroke="${color}" stroke-width="2" marker-end="url(#arrow)" ${b.state==='active'?'':'stroke-dasharray="6 5"'}/>`)
   }
   const text=[...n.name],short=text.length>16?text.slice(0,15).join('')+'…':n.name;
   const relation=n.flow?.path?(n.flow.path==='yes'?'是分支':'否分支'):n.flow?.wait?'汇合':n.mode==='parallel'?'并行':n.mode==='after'?'跟随':'独立';
   const state=b.state==='active'?wall(solver.time(b.begin)):b.state==='pending'?'待判定':'当前路径不执行';
   nodes.push(`<g transform="translate(${x} ${y})"><title>${esc(n.name)}</title><rect x="-130" width="260" height="94" rx="12" fill="#f5f9f8" stroke="${color}"/><text fill="${color}" y="23" font-size="13">${relation} · ${n.count} 轮 · ${n.len} 分钟</text><text y="50" font-size="15" font-weight="bold">${esc(short)}</text><text y="75" font-size="13">${state}</text></g>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="sans-serif" fill="#193d37" text-anchor="middle"><defs><marker id="arrow" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M0 0L6 3L0 6Z" fill="#647b75"/></marker></defs><rect width="100%" height="100%" fill="white"/><text x="${w/2}" y="33" font-size="19">${esc([...d.title].slice(0,28).join(''))}</text><text x="${w/2}" y="59" font-size="13">计划流程 · 北京时间 · 不含单轮延期</text>${edges.join('')}${nodes.join('')}</svg>`
 }
 return {archive,spreadsheet,sections,csv,markdown,preview,stamp,filePath,flow,resultBasis,resultSource,detailName};
})();
if(typeof window==='undefined')globalThis.LabExport=LabExport;
