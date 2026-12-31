'use strict';
// The comparison is a separate, on-demand view. It never changes a report's
// own records, exports, saved result snapshots or the selected experiment.
const LabReview=(()=>{
 const {stamp,spreadsheet}=LabExport;
 const states={active:'进行中',paused:'暂停',finished:'已结束',archived:'已归档'};
 const status={done:'已完成',open:'草稿',skip:'已跳过'};
 const duration=value=>value==null?'—':value+' 分钟';
 const number=v=>v===0?'0':String(Number(v.toPrecision(7)));
 const change=v=>v===0?'持平':(v>0?'+':'')+number(v);
 const flagged=b=>b.anomalies.filter(a=>a.flagged).length;
 const timed=(b,v)=>b.timed?v:null;
 const group=m=>m.type==='samples'?(m.group?'组别 '+m.group:'未分组'):'单值';
 const label=m=>[m.step,'第 '+m.round+' 轮',m.label+(m.unit?' ('+m.unit+')':''),group(m)].join(' · ');
 const metricKey=m=>JSON.stringify([m.step,m.round,m.type,m.label,m.unit,m.group]);

 // Match by the entire definition, never by a display name or array index.
 // Favor metrics present in the baseline and the most selected batches.
 function align(batches){
  const map=new Map();
  batches.forEach((b,i)=>{
   for(const m of b.metrics){
    const key=metricKey(m);
    if(!map.has(key))map.set(key,{key,label:label(m),values:[],count:0});
    const entry=map.get(key);
    entry.values[i]=m;entry.count++
   }
  });
  return [...map.values()].sort((a,b)=>Number(!!b.values[0])-Number(!!a.values[0])||b.count-a.count)
 }
 function sheets({batches,generated}){
  const cols=['项目','批次','实验 ID'];
  const id=b=>[b.project,b.name,b.id];
  return [
   {name:'批次概览',head:[...cols,'状态','总轮次','完成','已填实际起止','对应计划（分钟）','实际累计（分钟）','偏差（分钟）','晚开始','标记异常','跳过','略过歧义项','实验版本','复盘时间（北京时间）'],
    rows:batches.map(b=>[...id(b),states[b.state],b.total,b.completed,b.timed,timed(b,b.plannedMinutes),timed(b,b.actualMinutes),timed(b,b.actualMinutes-b.plannedMinutes),timed(b,b.delayed),flagged(b),b.skipped,b.ambiguous,b.version,stamp(generated)])},
   {name:'指标对比',head:[...cols,'步骤','轮次','指标','单位','口径','组别','数值','n','有效行'],
    rows:batches.flatMap(b=>b.metrics.map(m=>[...id(b),m.step,m.round,m.label,m.unit,m.type==='samples'?'样品等权均值':'单值',m.group,m.mean,m.n,m.rows]))},
   {name:'步骤耗时',head:[...cols,'步骤','已计时轮次','流程时长（分钟）','实际中位数（分钟）','步骤键'],
    rows:batches.flatMap(b=>b.steps.map(s=>[...id(b),s.title,s.count,s.planned,s.median,s.key]))},
   {name:'异常与跳过',head:[...cols,'轮次','状态','标记异常','备注','原因','记录版本','更新时间（北京时间）','任务键'],
    rows:batches.flatMap(b=>b.anomalies.map(a=>[...id(b),a.title,status[a.status],a.flagged?'是':'否',a.note,a.reason,a.version,stamp(a.stamp),a.key]))}
  ]
 }
 // Show the same disambiguator in the report switcher, baseline and
 // comparison picker, even when only one of the two batches is selected.
 function batchNames(runs){
  const groups=new Map(),suffixes=new Map();
  for(const b of runs){
   const key=JSON.stringify([b.project,b.name]);
   if(!groups.has(key))groups.set(key,[]);
   groups.get(key).push(b.id)
  }
  for(const ids of groups.values()){
   if(ids.length<2)continue;
   const size=new Set(ids.map(id=>id.slice(0,8))).size===ids.length?8:undefined;
   for(const id of ids)suffixes.set(id,' · '+id.slice(0,size))
  }
  return b=>b.name+(suffixes.get(b.id)||'')
 }
 const remove=(b,title)=>`<button type="button" class="btn only ghost" data-review-remove="${safe(b.id)}" title="移出对比" aria-label="将${safe(title)}移出对比">${icon('x')}</button>`;
 function overview(batches){
  const cell=(name,value,hint='')=>`<div><dt>${name}</dt><dd>${value}</dd>${hint?' <small>'+hint+'</small>':''}</div>`;
  return `<div class="rv-overview">${batches.map((b,i)=>{
   const name=b.name,diff=b.actualMinutes-b.plannedMinutes;
   const delta=diff?' · '+(diff>0?'+':'')+diff:' · 持平';
   return `<article class="rv-batch">
    <div class="rv-title"><div><strong>${safe(name)}</strong>${i?'':batches.length>1?'<span>基准</span>':'<span>当前</span>'}
     <small>${safe(b.project)} · ${states[b.state]}</small></div>${i?remove(b,name):''}</div>
    <dl>
     ${cell('完成轮次',b.completed+' / '+b.total,'已计时 '+b.timed+' 轮')}
     ${cell('累计用时（分钟）',b.timed?b.actualMinutes:'—',b.timed?'计划 '+b.plannedMinutes+delta:'未填起止')}
     ${cell('晚于计划开始',b.timed?b.delayed+' 轮':'—')}
     ${cell('异常 / 跳过',flagged(b)+' / '+b.skipped)}
    </dl>
   </article>`
  }).join('')}</div><small>仅累计已填实际起止的完成轮次，计划取相同轮次。并行步骤分别计时。</small>`
 }
 // Draw from zero on a common scale, including negative and all-zero series.
 function plot(batches,entry){
  const values=entry.values.flatMap(m=>m?[m.mean]:[]);
  const extent=Math.max(...values.map(Math.abs))||1;
  const low=Math.min(0,...values)/extent,high=Math.max(0,...values)/extent;
  const pos=v=>100*(v/extent-low)/(high-low||1),zero=pos(0),base=entry.values[0];
  return `<p class="rv-label">${safe(entry.label)}</p>`+batches.map((b,i)=>{
   const m=entry.values[i],name=b.name;
   const title=b.project===batches[0].project?name:b.project+' / '+name;
   const delta=m&&base&&i?m.mean-base.mean:null;
   const similar=!m&&base&&b.metrics.find(r=>r.step===base.step&&r.round===base.round&&r.label===base.label&&r.group===base.group);
   const reason=similar?'无对应读数 · '+(similar.unit!==base.unit?'单位不同 · '+safe(similar.unit||'无单位'):'字段类型不同'):'无对应读数';
   const value=m?`<strong>${number(m.mean)} ${safe(m.unit)}</strong>${m.flagged?'<small class="rv-flag">已标记异常</small>':''}`:'<span>'+reason+'</span>';
   const x=m?pos(m.mean):zero;
   return `<div class="rv-measure">
    ${m?`<button type="button" class="rv-target" data-review-source="${i}" aria-label="${safe(title)} · ${number(m.mean)} ${safe(m.unit)} · 查看原始读数" title="查看原始读数"></button>`:''}
    <div>${safe(title)}${m&&m.type==='samples'?`<small>n = ${m.n} · ${m.rows} 行</small>`:''}</div>
    <svg viewBox="0 0 100 8" preserveAspectRatio="none" aria-hidden="true">
     ${m?`<rect x="${Math.min(zero,x)}" width="${Math.abs(x-zero)}" height="8" rx="1"/>`:''}
     <path d="M${zero} 0v8" vector-effect="non-scaling-stroke"/>
    </svg>
    <div>${value}${Number.isFinite(delta)?'<small>较基准 '+change(delta)+'</small>':''}</div>
   </div>`
  }).join('')+(entry.values.some(m=>m?.type==='samples')?'<small>同组同编号先取均值，再按样品等权计算。n 为样品数。</small>':'')
 }
 function breakdown(batches,issues){
  const rows=batches.flatMap(b=>(issues?b.anomalies:b.steps).map(item=>({item,b})));
  const title=issues?'异常与跳过':'步骤耗时';
  if(!rows.length)return issues?'<p class="sub">没有标记异常或跳过的轮次。</p>':'';
  return `<details class="rv-breakdown" data-review-detail="${issues?'issues':'steps'}">
   <summary>${icon(issues?'flag':'clock')}${title} · ${rows.length}${icon('downArrow')}</summary>
   ${issues?'<small>每轮只列最新版本。标记异常且跳过的轮次仅列一次。</small>':''}
   ${rows.map(({item:a,b})=>`<div class="rv-detail">
    <div><strong>${safe(a.title)}</strong><small>${safe(b.project)} / ${safe(b.name)}</small></div>
    <div>${issues?`<b>${a.flagged?'异常 · ':''}${status[a.status]}</b><small>v${a.version} · ${stamp(a.stamp)}</small>
     ${a.note?'<p>'+safe(a.note)+'</p>':''}${a.reason?'<p>原因　'+safe(a.reason)+'</p>':''}`:
     `实际中位数 ${duration(a.median)}<small>流程 ${duration(a.planned)} · ${a.count} 轮</small>`}</div>
   </div>`).join('')}
  </details>`
 }
 function mount(panel,run,available,nameOf,syncReport,peers=[]){
  const body=panel.querySelector('.review-body');
  const choices=available.filter(b=>b.id!==run.id&&!b.deleted).sort((a,b)=>Number(b.project===run.project)-Number(a.project===run.project));
  let selected=peers.slice(),snapshot,entries=[],preferred='',controller;
  body.innerHTML=`<div class="rv-controls">
    <select id="review-add" aria-label="添加对比批次"></select>
    <button type="button" class="btn only ghost" title="刷新复盘" aria-label="刷新复盘" data-review-refresh>${icon('refresh')}</button>
    <button type="button" class="action" data-review-export disabled aria-label="导出复盘 Excel" title="导出复盘 Excel">${icon('down')}<span>导出复盘</span></button>
   </div>
   <div id="review-status" role="status"></div>
   <div id="review-content"></div>`;
  const find=s=>body.querySelector(s);
  const add=find('#review-add'),content=find('#review-content'),message=find('#review-status'),download=find('[data-review-export]');
  function selector(){
   const list=choices.filter(b=>!selected.includes(b));
   const prompt=selected.length>=3?'已选满 4 个批次':list.length?'添加对比批次':'暂无其他批次';
   add.innerHTML=`<option value="">${prompt}</option>`+
    list.map(b=>`<option value="${safe(b.id)}">${safe(b.project)} / ${safe(nameOf(b))}</option>`).join('');
   add.disabled=selected.length>=3||!list.length
  }
  const displayBatches=()=>snapshot.batches.map(b=>({...b,name:nameOf(b)}));
  const notes=new Map(),requests=new Map();
  let sourceRequest,recompute=null;
  function noteKey(entry){
   return JSON.stringify([selected.map(b=>b.id),entry.key])
  }
  function selectedMetric(){
   const option=find('#review-metric');
   return snapshot&&option&&!option.disabled&&option.value!==''?entries[Number(option.value)]:null
  }
  function resetSource(){
   if(!sourceRequest)return;
   sourceRequest.abort();sourceRequest=null;
   const status=find('.rv-feedback');
   if(status?.querySelector('.rs-flow'))status.textContent=''
  }
  async function showSource(button){
   const entry=selectedMetric(),index=Number(button.dataset.reviewSource);
   if(!entry?.values[index])return;
   resetSource();
   const request=sourceRequest=new AbortController();
   const timeout=setTimeout(()=>request.abort(),16000);
   const status=find('.rv-feedback');
   const data=snapshot;
   const valid=()=>sourceRequest===request&&button.isConnected&&panel.open&&snapshot===data;
   const links=data.batches.map(b=>b.id);
   LabReviewSource.reading(status,'正在核对原始读数');
   try{
    // Keep step names, field labels and group names out of request URLs.
    const r=await labFetch('/api/results',{method:'POST',headers:{'Content-Type':'application/json','X-Lab-Action':'results'},
     body:JSON.stringify({action:'reviewSource',links,key:entry.key,token:data.token}),signal:request.signal});
    const result=await r.json();
    if(!valid())return;
    if(!r.ok)throw Error(result.error);
    const b=result.batches[index];
    if(!b?.value||b.id!==data.batches[index].id||result.token!==data.token||metricKey(result.metric)!==entry.key)
     throw Error('读数已变化，请刷新复盘。');
    status.textContent='';
    LabReviewSource.open({batch:{...b,name:nameOf(b)},metric:result.metric,value:b.value,trigger:button})
   }catch(err){
    if(valid())status.textContent=request.signal.aborted?'核对超时，请重试。':
     err.name==='TypeError'||!err.message?'无法读取来源，请重试。':err.message
   }finally{
    clearTimeout(timeout);
    if(sourceRequest===request)sourceRequest=null
   }
  }
  function saveControls(entry){
   const controls=find('.rv-save');
   const comparable=entry?.values[0]&&entry.count>1;
   controls.hidden=!comparable;
   find('.rv-instruction').textContent=!entry?'':comparable?'点数值查看原始读数。':'需有至少一批与基准读数匹配才能保存。';
   if(!comparable)return;
   const input=find('#review-note');
   const text=notes.get(noteKey(entry))||'';
   if(input.value!==text)input.value=text;
   const button=find('[data-review-save]');
   button.textContent=recompute?'另存本次对比':'保存本次对比';
   const state=requests.get(JSON.stringify([snapshot.token,entry.key,input.value.trim()]));
   button.disabled=!!state?.pending||!!state?.saved;
   if(state?.saved)button.textContent='已保存';
   if(state?.pending)button.textContent='正在保存…'
  }
  async function saveReview(){
   const entry=selectedMetric();
   if(!entry?.values[0]||entry.count<2)return;
   const {token,batches}=snapshot,key=entry.key;
   const input=find('#review-note'),note=input.value.trim(),links=batches.map(b=>b.id);
   preferred=key;
   const intent=JSON.stringify([token,key,note]);
   const state=requests.get(intent)||{mutation:crypto.randomUUID()};
   if(state.pending||state.saved)return;
   resetSource();
   requests.set(intent,state);state.pending=true;
   const status=find('.rv-feedback');
   const active=()=>panel.isConnected&&snapshot?.token===token&&selectedMetric()?.key===key&&input.isConnected&&input.value.trim()===note;
   saveControls(entry);
   status.textContent='正在核对版本…';
   const request=new AbortController(),timeout=setTimeout(()=>request.abort(),20000);
   try{
    const res=await labFetch('/api/results',{method:'POST',headers:{'Content-Type':'application/json','X-Lab-Action':'results'},
     body:JSON.stringify({action:'review',links,key,token,note,mutation:state.mutation}),signal:request.signal});
    const result=await res.json();
    if(!res.ok)throw Error(result.error);
    state.saved=true;
    if(active())status.textContent='已保存，可在「数据 → 已存结果」中查看。'
   }catch(err){
    if(active())status.textContent=request.signal.aborted||err.name==='TypeError'?'未确认保存结果，可重试。':err.message
   }finally{
    clearTimeout(timeout);state.pending=false;
    if(active())saveControls(entry)
   }
  }
  async function restoreSelection(id){
   const request=controller=new AbortController();
   const timer=setTimeout(()=>request.abort(),16000);
   add.disabled=true;
   LabReviewSource.reading(message,'正在读取已存对比');
   const refreshButton=find('[data-review-refresh]');
   refreshButton.disabled=true;
   try{
    const response=await labFetch('/api/results?reviews=1&id='+encodeURIComponent(id),{cache:'no-store',signal:request.signal});
    if(!response.ok)throw Error('暂时无法读取已存对比，请重新打开。');
    const saved=await response.json();
    if(controller!==request||!panel.isConnected||!panel.open)return;
    if(saved.source!=='review'||saved.links[0]!==run.id)throw Error('未找到这份对比。');
    const peers=saved.links.slice(1).map(id=>choices.find(b=>b.id===id));
    if(peers.some(b=>!b)||saved.sourceState==='unavailable')throw Error('部分来源不可用，已保留原结果，无法重算。');
    selected=peers;
    preferred=metricKey(saved.metric);
    recompute={key:preferred,name:saved.name,stamp:saved.stamp};
    selector();
   }catch(err){
    if(controller!==request||!panel.isConnected||!panel.open)return;
    message.textContent=request.signal.aborted?'读取超时，请重新打开。':err.name==='TypeError'?'暂时无法读取已存对比，请检查网络后重新打开。':err.message;
    selector();return
   }finally{
    clearTimeout(timer);
    if(controller===request){
     controller=null;refreshButton.disabled=false;
     if(panel.open)restoreId=null
    }
   }
   await refresh()
  }
  function draw(){
   resetSource();
   const batches=displayBatches();
   const option=find('#review-metric');
   if(!option)return;
   const current=selectedMetric();
   saveControls(current);
   find('.rv-feedback').textContent='';
   find('.rv-plot').innerHTML=!current?'<p class="sub">没有匹配的指标，请核对步骤、轮次和单位。</p>':plot(batches,current)
  }
  function filterMetrics(){
   const select=find('#review-metric');
   if(!select)return;
   if(recompute){
    const index=entries.findIndex(e=>e.key===recompute.key);
    select.innerHTML=`<option value="${index}">${safe(entries[index].label)}</option>`;
    draw();return
   }
   const search=find('#review-search');
   const words=search?.value.trim().toLowerCase().split(/\s+/)||[];
   const matches=[];
   entries.forEach((e,i)=>{
    if(words.every(w=>e.label.toLowerCase().includes(w)))matches.push(i)
   });
   const selected=matches.find(i=>entries[i].key===preferred)??matches[0];
   // Large multi-round workflows can have thousands of metric/round/group
   // combinations. Page the native picker without dropping any results.
   const page=find('#review-page'),size=100;
   let visible=matches;
   if(page){
    const pages=Math.ceil(matches.length/size);
    page.hidden=pages<=1;
    if(page.dataset.query!==search.value||!page.childElementCount){
     const current=Math.floor(matches.indexOf(selected)/size);
     page.innerHTML=Array.from({length:pages},(_,i)=>`<option value="${i}" ${current===i?'selected':''}>第 ${i+1} / ${pages} 页</option>`).join('');
     page.dataset.query=search.value
    }
    visible=matches.slice(Number(page.value)*size,(Number(page.value)+1)*size)
   }
   select.disabled=!visible.length;
   select.innerHTML=visible.map(i=>`<option value="${i}" ${i===selected?'selected':''}>${safe(entries[i].label)}</option>`).join('');
   draw()
  }
  function render(opened){
   const batches=displayBatches(),{generated}=snapshot;
   entries=align(batches);
   const ambiguous=batches.reduce((n,b)=>n+b.ambiguous,0);
   const unmatched=batches.flatMap(b=>(b.unmatched||[]).map(m=>
    `<p class="sub">${safe(b.name)} · 第 ${m.round} 轮，${m.uncertain?'旧流程版本不可用，':''}记录时「${safe(m.recorded)}」，当前「${safe(m.current)}」。请在原报告核对。</p>`));
   const scope=batches.filter(b=>b.retired||b.drafts||b.skipped).map(b=>
    `<p class="sub">${safe(b.name)} · 当前 ${b.total} 轮。草稿 ${b.drafts} 轮、跳过 ${b.skipped} 轮不计入均值。${b.retired?`另有 ${b.retired} 轮已移出当前流程，可在<a class="action" href="/archive.html?experiment=${encodeURIComponent(b.id)}#report" target="_blank" rel="noopener">原报告</a>回看。`:''}</p>`);
   const chart=entries.length?`<div class="rv-metrics">
     <label for="review-metric">指标对比</label>
     <div class="rv-fields" ${recompute?'hidden':''}>
      ${entries.length>24?'<input type="search" id="review-search" placeholder="搜索步骤、轮次或指标" aria-label="查找复盘指标">':''}
      ${entries.length>100?'<select id="review-page" aria-label="指标页码"></select>':''}
      <select id="review-metric"></select>
     </div>
     <div class="rv-plot" aria-live="polite"></div>
     <small class="rv-instruction"></small>
     <div class="rv-save" hidden>
      <input type="text" id="review-note" placeholder="结论备注（选填）" aria-label="结论备注" maxlength="1000">
      <button type="button" class="btn primary" data-review-save>保存本次对比</button>
     </div>
     <div class="rv-feedback" role="status"></div>
    </div>`:'<p class="sub">当前批次没有可比较的已完成读数。</p>';
   const original=recompute&&entries.find(e=>e.key===recompute.key);
   const missing=recompute&&(!original?.values[0]||original.count<2);
   const badge=recompute?`<p class="rv-preview">${stamp(recompute.stamp)} · ${safe(recompute.name)}<br>${missing?'原指标已不可用，未重算。':'最新数据预览，已存结果保持不变。'} <button class="action" data-review-exit>退出重算</button></p>`:'';
   content.innerHTML=badge+overview(batches)+(batches.length>1&&!missing?chart:'')+
    (scope.length?`<details class="rv-breakdown" data-review-detail="scope"><summary>未纳入的记录${icon('downArrow')}</summary>${scope.join('')}</details>`:'')+
    (ambiguous?`<p class="sub">已略过 ${ambiguous} 个同名、无法区分的指标。请在原报告核对。</p>`:'')+
    (unmatched.length?`<details class="rv-breakdown" data-review-detail="names"><summary>名称待核对 · ${unmatched.length} 轮未比较${icon('downArrow')}</summary>${unmatched.join('')}</details>`:'')+
    breakdown(batches,false)+breakdown(batches,true)+
    `<small>复盘更新于 ${stamp(generated)}（北京时间）</small>`;
   filterMetrics();
   for(const key of opened){
    const d=find('[data-review-detail="'+key+'"]');
    if(d)d.open=true
   }
  }
  function stop(){
   resetSource();controller?.abort();controller=null;
   message.textContent='';content.removeAttribute('aria-busy');
   snapshot=null;download.disabled=true
  }
  async function refresh(){
   // A report export can also refresh the panel. Finish resolving its
   // original selection first, so the saved peers are not dropped.
   if(restoreId)return;
   stop();
   const request=controller=new AbortController();
   const opened=Array.from(body.querySelectorAll('[data-review-detail][open]'),d=>d.dataset.reviewDetail);
   const ids=selected.map(b=>b.id);
   const url=new URLSearchParams({review:'1'});
   for(const id of ids)url.append('compare',id);
   LabReviewSource.reading(message,'正在读取复盘');
   content.setAttribute('aria-busy','true');
   content.innerHTML=selected.map(b=>`<div class="rv-title">${safe(nameOf(b))}${remove(b,nameOf(b))}</div>`).join('');
   const valid=()=>controller===request&&panel.isConnected&&panel.open;
   const timer=setTimeout(()=>request.abort(),16000);
   try{
    const response=await labFetch('/api/report?'+url,{cache:'no-store',headers:{'X-Lab-Experiment':run.id},signal:request.signal});
    if(!valid())return;
    if(!response.ok){
     message.textContent=response.status===404?'批次已移除或无法访问。请移出该批次或重新打开报告。':
      response.status===413?'复盘数据过多，请减少对比批次。':'无法读取复盘，请刷新重试。';
     return
    }
    const next=await response.json();
    if(!valid())return;
    const expected=[run.id,...ids];
    if(next.batches?.length!==expected.length||next.batches.some((b,i)=>b.id!==expected[i]))throw Error();
    const updated=await syncReport(next.revision,valid);
    if(!valid())return;
    snapshot=next;
    render(opened);
    message.textContent=updated?'已同步更新下方实验报告。':'';
    download.disabled=false
   }catch(err){
    if(!valid())return;
    snapshot=null;
    message.textContent=request.signal.aborted?'读取超时，请刷新重试。':
     err.name==='TypeError'||!err.message?'无法读取复盘，请检查网络并刷新。':err.message
   }finally{
    clearTimeout(timer);
    if(controller===request)content.removeAttribute('aria-busy')
   }
  }
  function toggle(){
   if(!panel.open){stop();return}
   if(restoreId)return restoreSelection(restoreId);
   if(!find('[data-review-refresh]').disabled){selector();refresh()}
  }
  let restoreId=new URLSearchParams(location.search).get('recompute');
  panel.addEventListener('toggle',toggle);
  if(restoreId||selected.length)panel.open=true;
  function changePeers(){
   // Keep a project comparison link in sync after manual edits. A reload
   // must never silently put a removed batch back in the displayed result.
   if(peers.length){
    const params=new URLSearchParams({experiment:run.id});
    for(const b of selected)params.append('compare',b.id);
    history.replaceState(history.state,'','?'+params+'#report')
   }
   selector();refresh()
  }
  body.addEventListener('input',e=>{
   if(e.target.id==='review-search')filterMetrics();
   if(e.target.id==='review-note'){
    const entry=selectedMetric();
    if(!entry)return;
    notes.set(noteKey(entry),e.target.value);
    saveControls(entry);
    find('.rv-feedback').textContent=''
   }
  });
  body.addEventListener('change',e=>{
   if(e.target.id==='review-page'){filterMetrics();return}
   if(e.target.id==='review-metric'){
    preferred=entries[Number(e.target.value)].key;draw();return
   }
   if(e.target!==add||!add.value||selected.length>=3)return;
   const choice=choices.find(b=>b.id===add.value);
   if(!choice||selected.includes(choice))return;
   if(recompute)exitPreview();
   selected.push(choice);
   changePeers();
   if(add.disabled)find('[data-review-refresh]').focus({preventScroll:true})
  });
  function exitPreview(){
   recompute=null;
   history.replaceState(null,'','?experiment='+encodeURIComponent(run.id)+'#report')
  }
  body.addEventListener('click',e=>{
   const b=e.target.closest('button');
   if(!b)return;
   if(b.hasAttribute('data-review-source'))return showSource(b);
   if(b.hasAttribute('data-review-save'))return saveReview();
   if(b.hasAttribute('data-review-exit')){
    exitPreview();render([]);return
   }
   if(b.dataset.reviewRemove){
    if(recompute)exitPreview();
    selected=selected.filter(x=>x.id!==b.dataset.reviewRemove);
    changePeers();add.focus({preventScroll:true})
   }else if(b.hasAttribute('data-review-refresh'))refresh();
   else if(b===download&&snapshot){
    try{
     LabFiles.save(spreadsheet(sheets(snapshot)),'实验复盘-'+stamp(snapshot.generated).slice(0,10)+'.xlsx');
     message.textContent='已生成复盘表格，包含所选批次的全部指标。'
    }catch{message.textContent='无法导出复盘，请减少批次后重试。'}
   }
  });
  return {refresh,dispose(){panel.removeEventListener('toggle',toggle);stop()}}
 }
 return {mount,align,plot,sheets,batchNames}
})();
