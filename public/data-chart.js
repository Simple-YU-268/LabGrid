'use strict';
const dataChart=(()=>{
 const {label,stats,valid}=LabData;
 const fmt=v=>v==null?'—':String(+v.toPrecision(6));
 const colors=['var(--sea)','var(--focus)','var(--yellow)','var(--red)','#9c6ac9','#4c97a7','#c07499','#8c9532'];
 const short=s=>s.length>13?s.slice(0,12)+'…':s;
 function plot(columns,rows,{kind,x,y,group}){
  const bar=kind==='bar',line=kind==='line',type=columns[x]?.type||'number';
  const categorical=!['number','time','date'].includes(type);
  const levels=new Map(),series=new Map(),points=[];
  for(const [i,row] of rows.entries()){
   const raw=x<0?String(i+1):row[x],key=group<0?'':row[group];
   if(raw===''||row[y]===''||!valid(row[y],'number'))continue;
   if(!levels.has(raw))levels.set(raw,levels.size);
   const px=categorical?levels.get(raw):type==='number'?+raw:Date.parse(raw+(type==='time'?':00Z':'T00:00Z'));
   if(!Number.isFinite(px))continue;
   if(!series.has(key))series.set(key,[]);
   const p={px,py:+row[y],raw,value:row[y],key,index:points.length};
   series.get(key).push(p);points.push(p)
  }
  if(!points.length)return '<p class="dash-empty">没有可绘制的成对数据，请检查坐标轴和筛选条件。</p>';
  if(series.size>8||points.length>(bar?120:5000))return '<p class="notice warn">请缩小筛选范围。支持 8 个分组、120 根柱或 5000 个点。</p>';
  const xs=points.map(p=>p.px),ys=points.map(p=>p.py);
  if(bar)ys.push(0);
  let left=Math.min(...xs),right=Math.max(...xs),lo=Math.min(...ys),hi=Math.max(...ys);
  if(left===right){const d=Math.abs(left)*.05||1;left-=d;right+=d}
  if(lo===hi){const d=Math.abs(lo)*.05||1;lo-=d;hi+=d}
  const width=bar?Math.max(624,points.length*24):624;
  const X=p=>88+width*(bar?(p.index+.5)/points.length:(p.px-left)/(right-left));
  const Y=v=>26+246*((hi-v)/(hi-lo));
  const xlabel=x<0?'行序':label(columns[x]),ylabel=label(columns[y]);
  let grid='',marks='',legend='';
  for(let i=0;i<=4;i++){
   const v=lo+(hi-lo)*(i/4);
   grid+=`<path d="M88 ${Y(v)}h${width}" stroke="var(--line)"/><text x="78" y="${Y(v)+4}" text-anchor="end">${fmt(v)}</text>`
  }
  const ticks=bar?points:[...new Map(points.map(p=>[p.px,p])).values()].sort((a,b)=>a.px-b.px);
  let last=-Infinity;
  for(const p of ticks){
   if(X(p)-last<105)continue;
   last=X(p);
   const tick=type==='time'?p.raw.slice(5).replace('T',' '):short(p.raw);
   grid+=`<text x="${X(p)}" y="296" text-anchor="middle">${safe(tick)}</text>`
  }
  if(bar)grid+=`<path d="M88 ${Y(0)}h${width}" stroke="currentColor"/>`;
  let k=0;
  for(const [name,list] of series){
   const color=colors[k++];
   if(group>=0)legend+=`<span><i style="background:${color}"></i>${safe(name||'未填写')} · ${list.length}</span>`;
   list.sort((a,b)=>a.px-b.px);
   if(line)marks+=`<polyline fill="none" stroke="${color}" stroke-width="2.5" points="${list.map(p=>X(p)+','+Y(p.py)).join(' ')}"/>`;
   for(const p of list){
    const w=width/points.length*.68;
    const title=`<title>${safe([name,p.raw,p.value].filter(Boolean).join(' · '))}</title>`;
    marks+=bar?`<rect fill="${color}" x="${X(p)-w/2}" width="${w}" y="${Math.min(Y(p.py),Y(0))}" height="${Math.abs(Y(p.py)-Y(0))}" rx="2">${title}</rect>`:
     `<circle fill="${color}" stroke="var(--surface)" stroke-width="1" cx="${X(p)}" cy="${Y(p.py)}" r="4.5">${title}</circle>`
   }
  }
  return `<div class="between"><b>${safe(ylabel)}</b><span class="sub">${points.length} 个点 · 忽略 ${rows.length-points.length} 行${bar?' · 每行一柱':''}</span></div>
   <div class="dc-scroll"><svg class="dc-chart" style="min-width:${Math.round((width+164)*.76)}px" viewBox="0 0 ${width+164} 320" role="img"
    aria-label="${safe(ylabel+' / '+xlabel+'，'+points.length+' 个点')}">${grid}${marks}</svg></div>
   <div class="dc-caption">${safe(xlabel)}</div><div class="row dc-legend">${legend}</div>`
 }
 function render(columns,rows,config){
  const numbers=columns.flatMap((c,i)=>c.type==='number'?[i]:[]);
  if(!numbers.length)return '<p class="dash-empty">先在列设置中指定至少一列数值。</p>';
  const options=columns.map((c,i)=>[i,label(c)]);
  if(!numbers.includes(config.y))config.y=numbers.at(-1);
  if(config.x===undefined)config.x=columns.findIndex((c,i)=>i!==config.y&&['time','date','number'].includes(c.type));
  config.group??=-1;config.kind??='line';
  const select=(name,title,values)=>`<label class="field">${title}<select data-plot="${name}">${values.map(([i,t])=>`<option value="${i}" ${i===config[name]?'selected':''}>${safe(t)}</option>`).join('')}</select></label>`;
  const s=stats(rows,config.y);
  return `<div class="dc-axis">${select('kind','图形',[['line','折线图'],['bar','柱状图'],['scatter','散点图']])}
    ${select('x','横轴',[[-1,'行序'],...options])}${select('y','纵轴',numbers.map(i=>options[i]))}${select('group','分组',[[-1,'不分组'],...options])}</div>
    <div class="dc-stats">${[['有效行',s.n],['缺失',s.missing],['平均值',s.mean],['中位数',s.median],['最小值',s.min],['最大值',s.max],['样本标准差',s.sd]].map(([t,v])=>`<div><small>${t}</small><b>${fmt(v)}</b></div>`).join('')}</div>
    ${plot(columns,rows,config)}<p class="sub">统计按筛选后的纵轴有效行计算，未合并重复。空值不计入统计，折线连接各组有效点。</p>`
 }
 return {render}
})();
