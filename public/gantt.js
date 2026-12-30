// Coordinates are schedule minutes in Beijing wall time, never the browser timezone.
const Gantt=(()=>{
 const scales={hour:{name:'时',unit:60,step:5},day:{name:'日',unit:1440,step:30},week:{name:'周',unit:10080,step:180}};
 let zoom='auto';
 function axis(events,mode='auto'){
  if(!events.length)return null;
  const first=Math.min(...events.map(e=>e.at)),last=Math.max(...events.map(e=>e.until)),span=last-first;
  const scale=mode==='auto'?(span<=1440?'hour':span<=20160?'day':'week'):mode;
  const {unit,step}=scales[scale],stride=Math.max(1,Math.ceil(span/unit/72));
  const tick=unit*stride,origin=scale==='week'?4*1440:0; // Monday after Unix epoch
  const start=Math.floor((first-origin)/tick)*tick+origin;
  const count=Math.max(4,Math.ceil((last-start)/tick)+1);
  return {start,scale,step:step*stride,tick,count,duration:count*tick}
 }
 function snap(dx,width,{duration,step}){
  if(width<=0||Math.abs(dx)<6)return 0;
  return Math.sign(dx)*Math.round(Math.abs(dx)*duration/width/step)*step||0
 }
 function mount(el,plan,readOnly,adjust,previous){
  const list=plan.list,blocks=new Map(plan.blocks.map(b=>[b.key,b.s]));
  if(!list.length){el.innerHTML='<div class="empty">暂无生效日程</div>';return}
  const stamp=m=>Schedule.time(m).slice(5).replace('-','/').replace('T',' ');
  const position=(m,a)=>(m-a.start)*100/a.duration;
  let a,drag=null,ignoreClick=false;
  function draw(){
   a=axis(list,zoom);
   const labels=Array.from({length:a.count},(_,i)=>{
    const date=stamp(a.start+i*a.tick);
    return '<span>'+(a.scale==='hour'?(i&&!date.endsWith('00:00')?date.slice(6):date):date.slice(0,5))+'</span>'
   });
   const rows=list.map((e,i)=>{
    const s=blocks.get(e.key),fixed=s.mode==='fixed',conflict=plan.overlap.has(e.uid);
    const deps=Schedule.parents(s).map(k=>blocks.get(k)?.name).join('、');
    const relation=fixed?'固定时间':deps?(s.mode==='parallel'?'并行 · ':'接续 · ')+deps:'相对起点';
    const range=stamp(e.at)+(e.at===e.until?'':(' – '+(e.start.slice(0,10)===e.end.slice(0,10)?e.end.slice(-5):stamp(e.until))));
    const description=safe([e.title,range,relation,conflict?'重叠':''].filter(Boolean).join('，'));
    return `<div class="gt-line${fixed?' gt-fixed':''}${conflict?' gt-overlap':''}">
     <button type="button" class="gt-label" data-a="open:${safe(e.key)}" title="${description}"><b>${safe(e.title)}</b><small>${safe(relation)}</small></button>
     <div class="gt-track"><button class="gt-bar" type="button" data-index="${i}" data-step="${safe(e.key)}" style="left:${position(e.at,a)}%;width:${(e.until-e.at)*100/a.duration}%" title="${description}" aria-label="${description}${fixed||readOnly?'':'，调整排期'}" ${fixed||readOnly?'disabled':'aria-describedby="gt-help"'}></button>
      <small class="gt-time" style="left:clamp(0px,${position(e.at,a)}%,100% - 92px)">${e.start.slice(-5)}${conflict?' · 重叠':''}</small></div></div>`
   });
   const step=a.step%60?a.step+' 分钟':a.step/60+' 小时';
   el.innerHTML=`<div class="gt-options"><span>北京时间</span><div role="group" aria-label="时间刻度">${Object.entries({auto:{name:'自动'},...scales}).map(([k,v])=>`<button type="button" data-zoom="${k}" aria-pressed="${zoom===k}">${v.name}</button>`).join('')}</div></div>
    <div class="gt-scroll" tabindex="0" role="region" aria-label="流程甘特图"><div class="gt-body" style="--ticks:${a.count}">
    <div class="gt-line gt-axis"><strong class="gt-label">步骤 / 依赖</strong><div class="gt-track">${labels.join('')}</div></div>${rows.join('')}</div></div>
    <div class="sub top8" id="gt-help" aria-live="polite">${readOnly?'当前实验只读。':'横拖时间条或按 ← → 预览调整，步长 '+step+'。点击可精确修改。'}${plan.pending.length?'另有 '+plan.pending.length+' 项待判定。':''}</div>`;
  }
  draw();
  if(previous){
   const scroller=el.querySelector('.gt-scroll');
   scroller.scrollTop=previous.scrollTop;scroller.scrollLeft=previous.scrollLeft
  }
  const barFor=e=>e.target.closest('.gt-bar:enabled');
  function open(bar,delta){
   if(bar&&el.isConnected)adjust(list[bar.dataset.index].key,delta)
  }
  el.onclick=e=>{
   const option=e.target.closest('[data-zoom]');
   if(option){
    const previous=el.querySelector('[aria-pressed=true]');
    zoom=option.dataset.zoom;draw();
    const next=el.querySelector('[aria-pressed=true]');
    next.focus({preventScroll:true});LabMotion.segment(previous,next);return
   }
   if(!ignoreClick||!e.detail)open(barFor(e),0)
  };
  el.onkeydown=e=>{
   const bar=barFor(e);
   if(e.key==='Escape'&&drag){cancel();return}
   if(bar&&['ArrowLeft','ArrowRight'].includes(e.key)&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey){
    e.preventDefault();if(!e.repeat)open(bar,e.key==='ArrowRight'?a.step:-a.step)
   }
  };
  el.onpointerdown=e=>{
   const bar=barFor(e);
   if(!bar||!e.isPrimary||e.button!==0)return;
   ignoreClick=false;
   drag={bar,id:e.pointerId,x:e.clientX,y:e.clientY,width:bar.parentElement.clientWidth,delta:0,help:el.querySelector('#gt-help').textContent};
   bar.setPointerCapture(e.pointerId)
  };
  el.onpointermove=e=>{
   if(!drag||drag.id!==e.pointerId)return;
   const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
   if(!ignoreClick){
    if(Math.hypot(dx,dy)<6)return;
    ignoreClick=true;
    if(Math.abs(dx)<=Math.abs(dy)){cancel();return}
   }
   drag.delta=snap(dx,drag.width,a);
   const {bar,delta,width}=drag;
   bar.style.transform='translateX('+(delta*width/a.duration)+'px)';
   bar.classList.add('gt-moving');
   el.querySelector('#gt-help').textContent='预览 · '+stamp(list[bar.dataset.index].at+delta)+' 开始'
  };
  function cancel(){
   if(!drag)return;
   const {bar,help}=drag;
   drag=null;
   ignoreClick=true;
   bar.style.transform='';bar.classList.remove('gt-moving');
   el.querySelector('#gt-help').textContent=help
  }
  el.onpointerup=e=>{
   if(!drag||drag.id!==e.pointerId)return;
   if(!ignoreClick){
    const {bar}=drag;drag=null;
    if(e.pointerType==='touch'){ignoreClick=true;open(bar,0)}
    return
   }
   const {bar,delta}=drag;
   cancel();if(delta)open(bar,delta)
  };
  el.addEventListener('touchend',e=>{if(barFor(e)&&e.cancelable)e.preventDefault()},{passive:false});
  el.onlostpointercapture=el.onpointercancel=e=>{if(drag?.id===e.pointerId)cancel()}
 }
 return {axis,snap,mount}
})();
