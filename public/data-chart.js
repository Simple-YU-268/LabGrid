'use strict';
const dataChart=(()=>{
 const {label,stats,valid}=LabData;
 const fmt=v=>v==null?'—':String(+v.toPrecision(6));
 // Bind both cues to the saved comparison slot. Fallbacks keep SVG marks
 // distinct in light contexts where the theme stylesheet isn't available.
 const styles=[
  ['#1466d7','M-5.5 0a5.5 5.5 0 1 0 11 0a5.5 5.5 0 1 0-11 0'],
  ['#8744c7','M-5-5H5V5H-5Z'],
  ['#bd5400','M0-6.5 6.4 5H-6.4Z'],
  ['#007e92','M0-7 6.5 0 0 7-6.5 0Z'],
  ['#bd2f73','M-2-6H2V-2H6V2H2V6H-2V2H-6V-2H-2Z'],
  ['#926900','M-6.4-5H6.4L0 6.5Z'],
  ['#4d6681','M-6-3.5-3.5-6 0-2.5 3.5-6 6-3.5 2.5 0 6 3.5 3.5 6 0 2.5-3.5 6-6 3.5-2.5 0Z'],
  ['#bc392c','M0-7 2-2.2 7-2 3 1.4 4.5 6.3 0 3.3-4.5 6.3-3 1.4-7-2-2-2.2Z']
 ].map(([hex,shape],i)=>({color:'var(--series-'+i+','+hex+')',shape}));
 const swatch=i=>`<svg class="dc-swatch" viewBox="-8 -8 16 16" aria-hidden="true"><path fill="${styles[i].color}" d="${styles[i].shape}"/></svg>`;
 const short=s=>{
  const n=/[^\x00-\x7f]/.test(s)?8:12;
  return s.length>n?s.slice(0,n-1)+'…':s
 };
 const sem=s=>s.sd==null?null:s.sd/Math.sqrt(s.n);
 const byX=(a,b)=>a.px-b.px||a.index-b.index;
 const keyOf=LabData.groupKey;

 function sampleAxes(data,y){
  const {columns,samples}=data;
  if(data.source)return samples?.metrics.includes(y)?{...samples,run:7}:null;
  // In a standalone table, only an explicit, unambiguous sample ID is usable.
  if(columns.filter(c=>c.type==='sample').length!==1)return null;
  return {sample:columns.findIndex(c=>c.type==='sample'),
   group:columns.findIndex(c=>c.type==='category'&&/^(组别|分组|group|condition)$/i.test(c.name)),
   run:columns.findIndex(c=>c.name==='实验 ID'&&c.type==='text')}
 }

 // Repeated readings never imply independent samples. Only an explicit
 // sample mean changes weighting. Apply the same rule to each X, group and total.
 function analyze(columns,rows,{x=-1,y,group=-1,groupValues,aggregate,kind,error},{groupLabels,samples,origins,summaryOnly=false}={}){
  const bySample=aggregate==='sample',mean=aggregate==='mean'||bySample,bar=kind==='bar',overall=mean&&x<0;
  const sample=samples===null?-1:samples?.sample??columns.findIndex(c=>c.type==='sample');
  const keyColumn=samples?.group??columns.findIndex(c=>c.type==='category'&&/^(组别|分组|group|condition)$/i.test(c.name));
  function summarize(list){
   if(sample<0)return stats(list,y);
   const ids=new Map();
   for(const row of list){
    if(!row[sample]?.trim())continue;
    const key=JSON.stringify([row[samples?.run],row[keyColumn],row[sample]]);
    const entry=ids.get(key)||{n:0,mean:0};
    entry.mean+=(+row[y]-entry.mean)/++entry.n;
    ids.set(key,entry)
   }
   const result=bySample?stats(Array.from(ids.values(),v=>[String(v.mean)]),0):stats(list,y);
   return {...result,rowCount:list.length,sampleCount:ids.size}
  }
  const type=columns[x]?.type||'number';
  const measure=mean&&['sd','sem'].includes(error)?error:null;
  const groupType=columns[group]?.type;
  const keyFor=row=>group<0?null:keyOf(row[group],groupType);
  const chosen=groupValues&&new Map(groupValues.map((v,i)=>[keyOf(v,groupType),i]));
  const pairs=[],indices=[],groups=new Map(),levels=new Map(),points=[];
  let visible=0;
  for(const row of rows){
   const key=keyFor(row);
   if(chosen&&!chosen.has(key))continue;
   visible++;
   if(bySample&&!row[sample]?.trim())continue;
   if(row[y]===''||!valid(row[y],'number')||x>=0&&(row[x]===''||!valid(row[x],type)))continue;
   pairs.push(row);
   if(summaryOnly)continue;
   indices.push(visible);
   if(!groups.has(key)&&groups.size<=styles.length){
    const name=group<0?'全部':groupLabels&&Object.hasOwn(groupLabels,row[group])?groupLabels[row[group]]:row[group]||'（空白）';
    groups.set(key,{name,colorIndex:chosen?.get(key)??groups.size,rows:[],points:[],buckets:new Map()})
   }
  }
  const summary=summarize(pairs),skipped=visible-pairs.length;
  if(summaryOnly)return {summary,skipped};
  const limit=()=>({summary,skipped,warning:groups.size>styles.length?
   '请在「对比分组」中选择需要比较的组，单图最多显示 8 个分组。':'请缩小筛选范围，单图最多显示 120 根柱或 5000 个点。'});
  if(groups.size>styles.length)return limit();
  // A saved comparison keeps its group order and colours even if a group
  // is absent or the new table has its rows in a different order.
  const ordered=[...groups.values()].sort((a,b)=>a.colorIndex-b.colorIndex);
  ordered.forEach((g,i)=>{g.slot=i});
  for(const [i,row] of pairs.entries()){
   const g=groups.get(keyFor(row));
   // Without an explicit X, show one mean per group or the original row number.
   const raw=overall?g.name:x<0?String(indices[i]):row[x];
   const level=overall?g.slot:keyOf(raw,type);
   if(!levels.has(level)){
    const px=type==='number'?level:type==='time'||type==='date'?
     Date.parse(raw+(type==='time'?':00Z':'T00:00Z')):levels.size;
    levels.set(level,{px,raw})
   }
   const tick=levels.get(level);
   g.rows.push(row);
   let point=mean&&g.buckets.get(tick);
   if(!point){
    if(points.length>=(bar?120:5000))return limit();
    point={px:tick.px,raw:mean?tick.raw:raw,index:points.length,slot:g.slot,py:+row[y],value:row[y],n:1,margin:null};
    if(origins)point.sources=[];
    if(!mean&&samples)point.sample=row[sample];
    g.points.push(point);points.push(point);
    if(mean){g.buckets.set(tick,point);point.rows=[]}
   }
   if(origins)point.sources.push(origins.get(row));
   if(mean)point.rows.push(row)
  }
  const series=ordered.map(g=>({
   name:g.name,styleIndex:g.colorIndex,color:styles[g.colorIndex].color,points:g.points.sort(byX),summary:summarize(g.rows)
  }));
  if(mean)for(const p of points){
   const s=summarize(p.rows);
   delete p.rows;
   Object.assign(p,{py:s.mean,value:fmt(s.mean),n:s.n,rowCount:s.rowCount,sampleCount:s.sampleCount,sd:s.sd,sem:sem(s)});
   if(measure)p.margin=p[measure]
  }
  const ticks=bar&&!mean?points:[...levels.values()].sort(byX);
  return {summary,skipped,series,points,ticks,mean,bar,measure,grouped:group>=0,type,overall,bySample,trace:!!origins,y}
 }

 // Use readable decimal steps and always enclose the entire uncertainty range.
 // At the limits of floating point precision, keep the exact endpoints.
 function gridValues(lo,hi){
  if(lo===hi){
   const d=lo===0?1:Math.max(Number.MIN_VALUE,Math.abs(lo)*.05);
   lo-=d;hi+=d
  }
  const target=(hi-lo)/5,scale=10**Math.floor(Math.log10(target));
  const step=[1,2,2.5,5,10].map(m=>m*scale).find(s=>s>=target);
  const first=Math.floor(lo/step),last=Math.ceil(hi/step);
  if(Number.isSafeInteger(first)&&Number.isSafeInteger(last)&&last-first<=8&&first*step<=lo&&last*step>=hi)
   return Array.from({length:last-first+1},(_,i)=>(first+i)*step);
  return [...new Set([lo,lo+(hi-lo)/2,hi])]
 }

 function reading(p,name,{grouped,overall,mean,measure,bySample}){
  const parts=[grouped?'分组 '+name:'',overall?'':'横轴 '+p.raw,(mean?'均值 ':'原始值 ')+p.value,'n = '+p.n];
  if(p.sample)parts.push('样品 '+p.sample);
  if(bySample)parts.push(p.rowCount+' 行，按样品计');
  if(measure){
   parts.push(measure.toUpperCase()+' '+fmt(p.margin)+(p.margin===null?'（缺少重复）':''));
   if(p.margin!==null)parts.push('下限 '+fmt(p.py-p.margin),'上限 '+fmt(p.py+p.margin))
  }
  return parts.filter(Boolean).join(' · ')
 }

 // Tiny dots and zero-height bars can be hard to hit on touch screens.
 // For a near miss, inspect the closest mark within a 44px target.
 function nearby(svg,{clientX,clientY}){
  let nearest,distance=22;
  for(const el of svg.querySelectorAll('[data-point]')){
   const box=el.getBoundingClientRect();
   const d=Math.hypot(Math.max(box.left-clientX,0,clientX-box.right),Math.max(box.top-clientY,0,clientY-box.bottom));
   if(d<=distance){nearest=el;distance=d}
  }
  return nearest
 }
 // Pan just the chart. Using scrollIntoView on a tall bar can also move the
 // page, taking the next/previous controls out from under the user's finger.
 function reveal(mark){
  const scroll=mark.closest('.dc-scroll'),box=scroll.getBoundingClientRect();
  const {left,right}=mark.getBoundingClientRect();
  if(left<box.left+10)scroll.scrollLeft+=left-box.left-10;
  else if(right>box.right-10)scroll.scrollLeft+=right-box.right+10
 }
 const icon=path=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
 function expand(opener){
  const plot=opener.closest('.dc-plot'),scroll=plot.querySelector('.dc-scroll');
  const current=plot.querySelector('.dc-current'),offset=scroll.scrollLeft;
  const position={left:window.scrollX,top:window.scrollY,behavior:'instant'};
  const title=plot.closest('.dc-output').querySelector('#dc-chart-title,[data-plot-title]')?.textContent||'图表预览';
  const viewer=document.createElement('dialog');
  viewer.className='dc-viewer';
  viewer.setAttribute('aria-label',title);
  viewer.innerHTML=`<div class="flex dc-viewer-head"><h2 class="grow">${safe(title)}</h2>
   <button type="button" data-chart-close class="btn">${icon('M6 6l12 12M6 18L18 6')}关闭</button></div>`;
  // Keep the existing SVG, cursor and delegated handlers together. A route
  // change can remove the whole workbench before the close event is fired.
  function restore(){
   if(!viewer.isConnected)return;
   viewer.replaceWith(plot);
   scroll.scrollLeft=offset;
   const selected=plot.querySelector('.dc-current');
   if(selected!==current)reveal(selected);
   opener.focus({preventScroll:true});
   window.scrollTo(position)
  }
  // Native close (including Esc) is queued for a later frame. Return the
  // plot immediately on button activation so it can be reopened right away.
  viewer.addEventListener('close',restore,{once:true});
  viewer.querySelector('[data-chart-close]').addEventListener('click',()=>{
   viewer.close();
   restore()
  });
  plot.before(viewer);
  viewer.append(plot);
  viewer.showModal();
  plot.querySelector('svg.dc-chart').focus({preventScroll:true});
  reveal(current)
 }
 function inspect(e){
  const button=e.target.closest?.('button');
  if(e.type==='click'&&button){
   if(button.matches('[data-chart-source]')){
    const indices=button.closest('.dc-plot').querySelector('.dc-current').dataset.sources;
    if(indices)button.dispatchEvent(new CustomEvent('chart-source',{bubbles:true,detail:indices.split(',').map(Number)}));
    return
   }
   if(button.matches('[data-chart-expand]'))return expand(button)
  }
  const step=button?.dataset.pointStep;
  const svg=step?button.closest('.dc-plot').querySelector('svg.dc-chart'):e.target.closest?.('svg.dc-chart');
  if(!svg)return;
  const total=Number(svg.getAttribute('aria-valuemax')),current=Number(svg.getAttribute('aria-valuenow'));
  let mark;
  if(e.type==='keydown'){
   if(e.ctrlKey||e.metaKey||e.altKey)return;
   let index;
   switch(e.key){
    case 'Home':index=1;break;
    case 'End':index=total;break;
    case 'ArrowLeft':case 'ArrowDown':index=Math.max(1,current-1);break;
    case 'ArrowRight':case 'ArrowUp':index=Math.min(total,current+1);break;
    default:return
   }
   e.preventDefault();
   mark=svg.querySelector('[data-point="'+index+'"]')
  }else if(e.type==='click'){
   mark=step?svg.querySelector('[data-point="'+(current+Number(step))+'"]'):e.target.closest('[data-point]')||nearby(svg,e)
  }
  if(!mark)return;
  selectPoint(svg,mark,total);
  if(step||e.type==='keydown')reveal(mark);
  if(!step||button.disabled)svg.focus({preventScroll:true})
 }
 function selectPoint(svg,mark,total){
  const i=mark.dataset.point;
  const text=i+' / '+total+' · '+mark.querySelector('title').textContent;
  svg.querySelector('.dc-current')?.classList.remove('dc-current');
  mark.classList.add('dc-current');
  svg.setAttribute('aria-valuenow',i);
  svg.setAttribute('aria-valuetext',text);
  const plot=svg.closest('.dc-plot');
  plot.querySelector('[data-point-info]').textContent=text;
  for(const control of plot.querySelectorAll('[data-point-step]')){
   const next=Number(i)+Number(control.dataset.pointStep);
   control.disabled=next<1||next>total
  }
 }
 // Find the bucket containing this reading in the *new* projection. The
 // previous SVG index can point to another group after a correction.
 function restoreSource(root,index,expanded){
  const svg=root.querySelector('svg.dc-chart');
  if(!svg||index<0)return false;
  const mark=Array.from(svg.querySelectorAll('[data-sources]'))
   .find(el=>el.dataset.sources.split(',').includes(String(index)));
  if(!mark)return false;
  selectPoint(svg,mark,Number(svg.getAttribute('aria-valuemax')));
  const plot=svg.closest('.dc-plot');
  if(expanded)expand(plot.querySelector('[data-chart-expand]'));
  else{
   reveal(mark);
   plot.querySelector('[data-chart-source]').focus({preventScroll:true})
  }
  return true
 }

 function plot({summary,skipped,series,points,ticks,mean,bar,measure,grouped,type,overall,bySample,trace,y},kind,xlabel,ylabel){
  const values=points.flatMap(p=>[p.py-(p.margin??0),p.py+(p.margin??0)]);
  if(bar)values.push(0);
  const ys=gridValues(Math.min(...values),Math.max(...values));
  const lo=ys[0],hi=ys.at(-1);
  const slots=bar&&mean&&!overall?series.length:1;
  const width=overall?Math.max(600,ticks.length*120):bar?Math.max(600,ticks.length*slots*24):600;
  const step=width/ticks.length,w=Math.min(96,step*.8/slots);
  const positions=new Map(ticks.map((t,i)=>[t.px,i]));
  const left=ticks[0].px,right=ticks.at(-1).px;
  // Closely spaced measurements can share the same six significant digits.
  const labels=new Set(ys.map(fmt)).size===ys.length?ys.map(fmt):ys.map(String);
  const compact=width===600&&labels.every(s=>s.length<=6)&&ticks.every(p=>p.raw.replace(/[^\x00-\x7f]/g,'xx').length<=7);
  const pad=Math.max(compact?104:76,...labels.map(s=>s.length*9+14));
  const X=p=>pad+(bar?step*((mean?positions.get(p.px):p.index)+.5):left===right?width/2:width*((p.px-left)/(right-left)));
  const Y=v=>24+242*((hi-v)/(hi-lo));
  // SVG paints by series, but the cursor travels left to right, including
  // adjacent grouped bars. Keep one focus stop regardless of point count.
  const order=bar&&!mean?points:[...points].sort((a,b)=>a.px-b.px||a.slot-b.slot||a.index-b.index);
  const indices=new Map(order.map((p,i)=>[p.index,i+1]));
  const mode={grouped,overall,mean,measure,bySample};
  // Match bar groups to the legend even in grayscale. Overall bars already
  // have their group names as tick labels. Keep symbols outside the data.
  const keyHeight=bar&&series.length>1&&!overall?20:0;
  let grid='',lines='',marks='',errors='',legend='',first='';
  for(const [i,v] of ys.entries()){
   grid+=`<path d="M${pad} ${Y(v)}h${width}" stroke="var(--line)" stroke-width="1.2"/><text x="${pad-12}" y="${Y(v)+5}" text-anchor="end">${labels[i]}</text>`
  }
  let last=-Infinity;
  for(const p of ticks){
   if(X(p)-last<(type==='time'?150:120))continue;
   last=X(p);
   const tick=type==='time'?p.raw.replace('T',' '):short(p.raw);
   grid+=`<text x="${X(p)}" y="294" transform="translate(0 ${keyHeight})" text-anchor="middle">${safe(tick)}</text>`
  }
  if(bar)grid+=`<path d="M${pad} ${Y(0)}h${width}" stroke="var(--muted)"/>`;
  for(const {name,points:list,color,styleIndex,summary:s} of series){
   const symbol=(cx,cy)=>`<path class="dc-symbol" d="${styles[styleIndex].shape}" transform="translate(${cx} ${cy})" fill="${color}" stroke="var(--surface,#fff)" stroke-width="1" pointer-events="none"/>`;
   if(grouped)legend+=`<span>${swatch(styleIndex)}${safe(name)} <small>n = ${s.n}</small></span>`;
   if(kind==='line')lines+=`<polyline fill="none" stroke="${color}" stroke-width="3" stroke-linejoin="round" points="${list.map(p=>X(p)+','+Y(p.py)).join(' ')}"/>`;
   for(const p of list){
    const cx=X(p)+(slots>1?(p.slot-(slots-1)/2)*w:0),cy=Y(p.py);
    const info=reading(p,name,mode),i=indices.get(p.index);
    if(i===1)first=safe('1 / '+points.length+' · '+info);
    const attrs=`data-point="${i}"${trace?' data-sources="'+p.sources.join(',')+'"':''}${i===1?' class="dc-current"':''}`;
    const title=`<title>${safe(info)}</title>`;
    if(bar){
     marks+=`<rect fill="${color}" x="${cx-w*.44}" width="${w*.88}" y="${Math.min(cy,Y(0))}" height="${Math.max(1,Math.abs(cy-Y(0)))}" rx="3" ${attrs}>${title}</rect>`;
     if(keyHeight)marks+=symbol(cx,280)
    }else{
     // Keep a uniform hit target and focus ring around every marker shape.
     marks+=`<circle fill="transparent" cx="${cx}" cy="${cy}" r="8" ${attrs}>${title}</circle>`+symbol(cx,cy)
    }
    if(p.margin!=null){
     const top=Y(p.py+p.margin),bottom=Y(p.py-p.margin);
     const path=`M${cx-6} ${top}h12M${cx} ${top}V${bottom}M${cx-6} ${bottom}h12`;
     errors+=`<path d="${path}" stroke="var(--surface)" stroke-width="4"/><path class="dc-error-bar" d="${path}" stroke="${bar?'var(--ink)':color}" stroke-width="1.8"/>`
    }
   }
  }
  const size=pad+width+76,count=points.length+(bar?' 根柱':' 个点');
  const minWidth=compact?Math.max(280,bar?ticks.length*slots*16:0):Math.round(size*.78);
  const errorBars=`<g pointer-events="none" fill="none">${errors}</g>`;
  const method=mean?(bySample?'样品均值':'均值')+(measure?' ± '+measure.toUpperCase():''):'原始值';
  const nav=points.length>1?`<div class="flex dc-point-nav">
    <div class="sub grow">点选图中数据<span>或按左右键</span>查看读数</div>
    <button type="button" class="btn only" data-point-step="-1" aria-label="上一项" title="上一项" disabled>${icon('M15 6l-6 6 6 6')}</button>
    <button type="button" class="btn only" data-point-step="1" aria-label="下一项" title="下一项">${icon('M9 6l6 6-6 6')}</button>
   </div>`:'';
  return `<div class="dc-plot">
   <div class="flex"><div class="between grow"><b>${safe(ylabel)} · ${method}</b><span class="sub">${summary.rowCount??summary.n} 行 · ${summary.sampleCount==null?'':summary.sampleCount+' 样品 · '}${count}${skipped?' · 忽略 '+skipped+' 行':''}</span></div>
    <button type="button" class="btn tint" data-chart-expand aria-haspopup="dialog" aria-label="放大查看图表">${icon('M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5')}放大</button></div>
   <div class="dc-scroll"><svg class="dc-chart${compact?' dc-compact':''}" style="min-width:${minWidth}px" viewBox="0 0 ${size} ${310+keyHeight}" role="slider" tabindex="0"
    aria-valuemin="1" aria-valuemax="${points.length}" aria-valuenow="1" aria-valuetext="${first}"
    aria-label="${safe(ylabel+' / '+xlabel+'，'+method+'，'+count)}">${grid}<g class="dc-series">${lines}${bar?marks+errorBars:errorBars+marks}</g></svg></div>
   <div class="dc-caption">${safe(xlabel)}</div>${legend?`<div class="row dc-legend">${legend}</div>`:''}
   <div class="dc-readout">${nav}
    <div class="dc-reading"><div data-point-info role="status" aria-atomic="true">${first}</div>
     ${trace?`<button class="action" type="button" data-chart-source data-metric="${y}" aria-haspopup="dialog" aria-label="查看当前数据点的来源">${icon('M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7L12 5M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7L12 19')}来源</button>`:''}</div></div></div>`
 }

 function table(title,headers,body){
  return `<div class="dc-scroll dc-comparison"><table aria-label="${safe(title)}"><thead><tr>${headers.map(h=>`<th scope="col">${safe(h)}</th>`).join('')}</tr></thead>
   <tbody>${body.map(([first,...rest])=>`<tr><th scope="row">${safe(first)}</th>${rest.map(v=>`<td>${safe(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
 }
 function compare({series,points,grouped,mean,overall,bySample,summary},xlabel,groupLabel){
  const counts=summary.sampleCount==null?['行数 n']:bySample?['行数','样品 n']:['行数 n','样品数'];
  const sizes=s=>summary.sampleCount==null?[s.n]:[s.rowCount,s.sampleCount];
  let html='';
  if(grouped)html='<b>分组对比</b>'+table('分组对比',[groupLabel,...counts,'均值','中位数','最小值','最大值','SD','SEM'],
   series.map(({name,summary:s})=>[name,...sizes(s),...[s.mean,s.median,s.min,s.max,s.sd,sem(s)].map(fmt)]));
  if(mean&&!(overall&&grouped)){
   const group=g=>grouped?[g]:[];
   const detail=table('各横轴值的统计',[xlabel,...group(groupLabel),...counts,'均值','SD','SEM'],
    [...points].sort((a,b)=>a.px-b.px||a.slot-b.slot).map(p=>[p.raw,...group(series[p.slot].name),...sizes(p),p.value,fmt(p.sd),fmt(p.sem)]));
   html+=`<details class="dc-breakdown"><summary>按横轴查看均值与误差（${points.length} 项）</summary>${detail}</details>`
  }
  return html
 }

 function render(columns,rows,config,context){
  const {x=-1,y,group=-1,kind}=config;
  if(columns[y]?.type!=='number')return '<p class="dash-empty">请选择数值列作为纵轴。</p>';
  const data=context?.frozen??analyze(columns,rows,config,context),s=data.summary;
  if(!s.n)return '<p class="dash-empty">没有可绘制的成对数据，请检查坐标轴和筛选条件。</p>';
  const groupLabel=group>=0?label(columns[group]):'';
  const xlabel=data.overall?groupLabel||'全部':x<0?'行序':label(columns[x]),ylabel=label(columns[y]);
  const statsList=[['有效行',s.rowCount??s.n],...(s.sampleCount==null?[]:[['样品数',s.sampleCount]]),['已忽略',data.skipped],['均值',s.mean],['中位数',s.median],['最小值',s.min],['最大值',s.max],['样本标准差',s.sd]];
  const cards=`<div class="dc-stats">${statsList.map(([t,v])=>`<div><small>${t}</small><b>${fmt(v)}</b></div>`).join('')}</div>`;
  if(data.warning)return cards+`<p class="notice warn">${data.warning}</p>`;
  let note=data.bySample?'每个样品先取均值，再对样品等权统计。n 为样品数，忽略无编号行。':'统计仅含筛选后横纵坐标均有效的原始行。n 为行数，不一定代表独立重复数。';
  if(data.overall)note+=data.grouped?'每组取一个均值。':'所有有效行取一个均值。';
  else if(data.mean)note+=data.bySample?'同组内各横轴值分别计算，组统计合并各时点。':'同组、同一横轴值的行取均值。';
  if(data.mean||data.grouped)note+='SD 为样本标准差，SEM = SD / √n。';
  if(data.measure)note+='n 小于 2 时不绘制误差棒。';
  return plot(data,kind,xlabel,ylabel)+`<div class="stack dc-chart-stats"><p class="sub">${note}</p>${cards}${compare(data,xlabel,groupLabel)}</div>`
 }
 return {render,analyze,inspect,swatch,sampleAxes,restoreSource}
})();
globalThis.LabChart=dataChart;
