'use strict';
// Recommend an initial chart from the visible, paired rows. No UI or saved-state dependencies.
function recommendChart(data,rows,sampleAxes){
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
