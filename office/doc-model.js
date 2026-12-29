// Only explicitly selected, human-readable fields go into an editable copy.
// Control characters have structural meanings in a Univer document stream.
function text(v){
 if(typeof v==='boolean')return v?'是':'否';
 if(typeof v!=='string'&&!Number.isFinite(v))return '';
 return String(v).replace(/[\x00-\x1f\x7f\ufffc]/g,' ').trim()
}
const join=(...values)=>values.map(text).filter(Boolean).join(' · ');
const label=(name,v)=>text(v)?name+' '+text(v):'';
const wall=v=>text(v).replace('T',' ');
const status={active:'进行中',paused:'暂停',finished:'结束',archived:'归档',skip:'跳过',open:'待完成',done:'完成',hold:'待核对'};
function stamp(ms){
 if(!Number.isFinite(ms))return '';
 const d=new Date(ms+28800000);
 return Number.isFinite(d.getTime())?d.toISOString().slice(0,19).replace('T',' ')+'（北京时间）':''
}
const heading=(value,size=15)=>({value:text(value),size});
const number=v=>Number.isFinite(v)?String(Number(v.toPrecision(8))):'—';

function summary(name,s){
 const sd=s.n>1&&Number.isFinite(s.sd)?s.sd:null;
 return join(name,'n = '+s.n,'均值 '+number(s.mean),'SD '+number(sd),'SEM '+number(sd===null?null:sd/Math.sqrt(s.n)))
}

export function resultLines(result){
 const {analysis:a,config:c,columns,sourceVersion,rows}=result;
 if(!a?.summary?.n||!columns?.[c?.y])throw Error('请选择含统计数据的固定结果。');
 const y=columns[c.y];
 // Read the saved statistics, not the latest record values or live analysis.
 const versions=sourceVersion==null
  ?[...new Set(rows.map(row=>join(row[0],row[1],row[6])))].join('、')
  :'v'+sourceVersion;
 const method={raw:'原始值',mean:'按行均值',sample:'按样品均值'}[c.aggregate];
 const lines=[
  heading('固定结果　'+text(result.name)),
  join(label('来源',result.sourceName),versions,label('保存于',stamp(result.stamp))),
  join(y.name,label('单位',y.unit),method,c.error!=='none'&&c.error?'误差棒 '+c.error.toUpperCase():'',
   c.group>=0?label('分组',columns[c.group]?.name):'',
   (a.summary.rowCount??rows.length)+' 行',a.summary.sampleCount==null?'':a.summary.sampleCount+' 份样品',
   a.skipped?'忽略 '+a.skipped+' 行':''),
  summary('总体',a.summary)
 ];
 const filter=result.filter;
 const scope=join(label('检索',filter?.query),
  filter?.matchColumn>=0?join(columns[filter.matchColumn]?.name,'等于 '+(text(filter.matchValue)||'空值')):'',
  c.groupValues?.length?label('选组',a.series.map(s=>text(s.name)).join('、')):'');
 if(scope)lines.splice(3,0,'筛选　'+scope);
 if(c.group>=0)for(const group of a.series)lines.push(summary(group.name,group.summary));
 return lines
}

function recordLines(lines,v){
 lines.push(heading(join(v.title,v.version==null?'':'v'+v.version,status[v.status],v.flagged?'异常':''),13));
 lines.push(join(stamp(v.stamp),v.actor,label('备注',v.note),label('原因',v.reason)));
 for(const f of v.fields||[]){
  if(!Object.hasOwn(v.values||{},f.id))continue;
  const value=v.values[f.id];
  const measured=n=>[text(n)||'—',text(f.unit)].filter(Boolean).join(' ');
  if(f.type==='samples'){
   for(const row of value||[])lines.push(join(f.label,row.group,label('样品',row.sample),
    label('重复',row.repeat),measured(row.value),wall(row.observed)))
  }else if(f.type==='table'){
   for(const row of value||[])lines.push(join(f.label,...row.map((x,i)=>label(f.options?.[i]||'列 '+(i+1),text(x)||'—'))))
  }else lines.push(join(f.label,measured(Array.isArray(value)?value.map(text).join('、'):value)))
 }
}

function reportLines({run:r,guide:g,draft,generated,records=[],results=[]}){
 const lines=[
  heading(r.name,22),
  join(r.project,status[r.state],label('负责人',r.assignee),label('批次',g?.id)),
  join(label('流程',draft?.title),r.draftVersion?'v'+r.draftVersion:'',label('生成于',stamp(generated))),
  join(label('计划',wall(g?.plan)),label('开始',wall(g?.zero)),label('结束',wall(g?.end))),
  heading('实验小结'),g?.memo||'',heading('实验笔记'),g?.notes||''
 ];
 if(Object.values(g?.samples||{}).some(sample=>sample.demo))lines.push('本实验含模拟数据，仅供演示。');
 for(const entry of g?.log||[])lines.push(join(wall(entry.when||entry.recorded),entry.who,entry.text));
 if(results.length)for(const result of results)lines.push(...resultLines(result));
 if(records.length){
  lines.push(heading('执行记录'));
  for(const record of records)recordLines(lines,record)
 }
 lines.push(heading('讨论与结论'),'');
 return lines
}

const templates={
 weekly:['实验周报','本周目标','实验进展','关键结果','问题与改进','下周计划'],
 plan:['实验计划','实验目的','样品与分组','操作步骤','观测指标与统计方法','时间安排与分工']
};

// Use a single native body at creation so a long report does not produce
// hundreds of undo commands. Univer offsets are UTF-16 positions at CR/LF.
export function initialDocument({name,report,result,template}){
 const title=text(name)||'未命名文档';
 let lines;
 if(report)lines=reportLines(report);
 else if(result)lines=[...resultLines(result),heading('讨论与结论'),''];
 else if(Object.hasOwn(templates,template)){
  const [label,...sections]=templates[template];
  lines=[heading(label,22),...sections.flatMap(s=>[heading(s),''])]
 }else return {title};
 let dataStream='';
 const paragraphs=[],textRuns=[];
 for(const line of lines){
  const content=typeof line==='string'?line:line.value;
  for(const part of content.split(/\r\n?|\n/)){
   const st=dataStream.length;
   dataStream+=text(part);
   const ed=dataStream.length;
   if(line.size&&ed>st)textRuns.push({st,ed,ts:headingStyle(line.size)});
   paragraphs.push({startIndex:ed});
   dataStream+='\r'
  }
 }
 const body={dataStream:dataStream+'\n',paragraphs,textRuns,sectionBreaks:[{startIndex:dataStream.length}]};
 if(new TextEncoder().encode(JSON.stringify(body)).length>8*1024*1024)
  throw Error('报告超过 8 MiB，请按固定结果分别创建文档。');
 return {title,body}
}

export const headingStyle=size=>({fs:size,bl:1,cl:{rgb:size>15?'#172B45':'#1756A3'}});
