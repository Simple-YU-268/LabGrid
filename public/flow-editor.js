'use strict';
// The controller edits a copy, validates the whole graph, then commits once.
const FlowUI=(()=>{
 let dialog=null,zoom=1;
 const label=v=>v==='yes'?'是':v==='no'?'否':'待判定';
 const names={pending:'待判定',skipped:'不执行',active:'已排期'};
 const decision=s=>'判断 · '+label(S.outcome(s.flow.condition));
 const relation=s=>s.flow?.path?'分支 · '+label(s.flow.path):s.mode==='parallel'?'并行':s.flow?.wait?'汇合 · '+S.parents(s).length+' 项':s.mode==='after'?'跟随':s.mode==='fixed'?'固定时间':'相对 T0';
 const rule=c=>c.label+(c.op==='manual'?'':' '+S.ops[c.op]+' '+c.threshold);
 function ancestors(doc,key){
  const nodes=new Map(doc.nodes.map(n=>[n.key,n])),seen=new Set();
  function visit(k){if(seen.has(k))return;seen.add(k);for(const p of S.parents(nodes.get(k)))visit(p)}
  visit(key);return seen
 }
 function candidates(doc,key){
  return doc.nodes.filter(s=>!ancestors(doc,s.key).has(key))
 }
 // Put parallel lanes side by side. A join always goes below its last parent.
 function graph(){
  if(!d.nodes.length)return design();
  const groups=new Map(),pos=new Map();
  for(const b of ex.blocks){
   if(!groups.has(b.lane))groups.set(b.lane,[]);
   groups.get(b.lane).push(b)
  }
  const rank=new Map(),times=new Map();
  function depth(lane){
   if(rank.has(lane))return rank.get(lane);
   const root=findB(lane),deps=S.parents(root.s).map(k=>findB(k).lane);
   const level=Math.max(0,...deps.map(p=>depth(p)+1));
   rank.set(lane,level);return level
  }
  for(const [lane,group] of groups){
   const root=findB(lane),key=root.begin+'|'+depth(lane);
   if(!times.has(key))times.set(key,{at:root.begin,rank:depth(lane),list:[]});
   const ordered=group.slice().sort((a,b)=>ancestors(d,a.key).size-ancestors(d,b.key).size);
   times.get(key).list.push(...ordered)
  }
  const rows=[...times.values()].sort((a,b)=>a.at-b.at||a.rank-b.rank);
  const cw=216,ch=108,dx=252,dy=156;
  const w=Math.max(1,...rows.map(r=>r.list.length))*dx+46,h=rows.length*dy+16;
  rows.forEach(({list},i)=>list.forEach((b,j)=>pos.set(b.key,{x:(w-list.length*dx)/2+18+j*dx,y:20+i*dy})));
  let edges='',cards='';
  for(const {s,key,begin,state} of ex.blocks){
   const {x,y}=pos.get(key),c=s.flow?.condition;
   for(const parent of S.parents(s)){
    const p=pos.get(parent),a=p.x+cw/2,b=p.y+ch,m=x+cw/2,v=y-8;
    const color=state==='skipped'?'var(--muted)':s.flow?.path?'var(--purple)':s.mode==='parallel'?'var(--teal)':'var(--primary)';
    const path=y===p.y?`M${p.x+cw} ${y+ch/2} H${x-7}`:y-p.y===dy?
      `M${a} ${b} C${a} ${b+24},${m} ${y-28},${m} ${v}`:
      `M${a} ${b} V${b+15} H${a<=m?16:w-16} V${y-22} H${m} V${v}`;
    edges+=`<path d="${path}" stroke="${color}" marker-end="url(#flow-end)" ${state!=='active'?'stroke-dasharray="5 4"':''}/>`
   }
   const status=c?decision(s):relation(s);
   const detail=c?rule(c):S.parents(s).map(k=>findB(k).s.name).join('、')||S.types[s.kind];
   cards+=`<button class="flow-node ${state} ${sel===key?'selected':''} ${c?'decision':''}" style="left:${x}px;top:${y}px" data-key="${key}" data-a="open:${key}" aria-pressed="${sel===key}" draggable="true" title="${safe(s.name+' · '+detail)}">
    <span><em>${status}</em><small>${state==='active'?fmt(begin):names[state]}</small></span>
    <b>${safe(s.name)}</b><small>${safe(detail)}${s.count>1?' · '+s.count+' 轮':''}</small></button>`
  }
  return `<div class="flow-head"><span>${ex.pending.length?'待判定 '+ex.pending.length+' 项':'依赖关系'} · ${ex.list.length} 项排期</span><div>${btn('smaller','−','','ic',zoom<=.55)}${btn('normal',Math.round(zoom*100)+'%','','action')}${btn('larger','＋','','ic',zoom>=1.45)}</div></div>
   ${ex.pending.length?`<div class="flow-queue">${ex.pending.map(b=>btn('resolve:'+b.key,'判定 · '+safe(b.s.name),'flag','action')).join('')}</div>`:''}
   <div class="flow-stage" tabindex="0" aria-label="流程关系图，可滚动查看"><div class="flow-space" style="width:${w*zoom}px;height:${h*zoom}px"><div class="flow-canvas" style="width:${w}px;height:${h}px;transform:scale(${zoom})">
    <svg aria-hidden="true" viewBox="0 0 ${w} ${h}" fill="none"><defs><marker id="flow-end" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M0 0L6 3L0 6Z" fill="var(--muted)"/></marker></defs>${edges}</svg>
    ${cards}</div></div></div>
   <div class="flow-foot">横向连线表示并行，虚线表示尚未启用。选中节点可调整关系和时间。</div>`
 }
 function panel(s){
  const c=s.flow?.condition;
  return `<div class="flow-tools"><div class="between"><h3>${icon('flow')} 步骤关系</h3><small>${relation(s)}</small></div>
   ${c?`<p>${safe(rule(c))}　<b>${label(S.outcome(c))}</b></p>${btn('resolve:'+s.key,'填写或更改判定结果','flag','action')}`:''}
   <div>${btn('branch',c?'修改条件':'条件分支','split')+btn('parallel','并行任务','copy')+btn('join','设置汇合','link')+btn('insert','插入后续','plus')}</div>
   ${btn('adjust','动态调整 · 预览影响','clock','btn flow-adjust')}
   ${c?btn('clearCondition','移除条件','','action danger'):''}
   ${s.flow?.wait?`<p>等待 ${S.parents(s).map(k=>safe(findB(k).s.name)).join('、')} 中实际执行的任务结束。</p>`:''}</div>`
 }
 function controls(c){
  return `<label class="field">${safe(rule(c))}${c.op==='manual'?`<select id="flow-result">${[['','待判定'],['yes','是'],['no','否']].map(([k,t])=>`<option value="${k}" ${c.value===k?'selected':''}>${t}</option>`).join('')}</select>`:
    `<input type="number" step="any" id="flow-result" placeholder="未填写时保持待判定" value="${c.value??''}">`}</label>`
 }
 const titles={branch:'条件分支',parallel:'添加并行任务',insert:'插入后续步骤',join:'设置汇合',adjust:'动态调整',resolve:'判定条件',clearCondition:'移除条件'};
 function open(kind,key=sel,trial=false,delta=null){
  const doc=trial?sim.doc:d,plan=S.calc(doc),b=plan.blocks.find(x=>x.key===key);
  if(!b)return err('找不到所选步骤');
  const s=b.s,c=s.flow?.condition,available=candidates(doc,key);
  if(delta!==null&&(s.mode==='fixed'||LabSync.snapshot().readOnly))return err('固定步骤或只读流程不可移动。');
  let fields='';
  const input=(name,id,value)=>field(name,id,value,'maxlength="50" required');
  const bridge=`<label class="flow-check"><input type="checkbox" id="flow-bridge" checked>让原先直接跟随的步骤等待新任务完成</label>`;
  if(kind==='branch'){
   fields=field('判断问题','flow-question',c?.label||'是否通过复核？','maxlength="80"')+
    options('判断方式','flow-op',Object.entries(S.ops).map(([k,t])=>[k,k==='manual'?t:'数值 '+t]),c?.op||'manual')+
    `<div id="flow-limit">${field('阈值','flow-threshold',c?.threshold??'','step="any"','number')}</div>`+
    (c?notice('修改判断规则后需重新判定，原有路径会保留。'):
     input('是 · 执行步骤','flow-yes','继续记录')+input('否 · 执行步骤','flow-no','补充核对')+bridge+
     notice('在所选步骤结束后分为两条路径，随后自动汇合。判定前两条路径及汇合后的节点均不发送提醒。'))
  }else if(kind==='resolve'){
   if(!c)return;
   fields=controls(c)+notice(trial?'本次选择只影响试运行。':'结果将更新本实验的待办、日历和提醒。未选路径继续保留在图中。')
  }else if(kind==='clearCondition')fields=notice('移除后原来两条路径都会排期，汇合点会等待两条路径完成。',true);
  else if(kind==='join'){
   if(available.length<2)return err('至少需要两个可作为前置任务的步骤。');
   fields=notice('选择两个或更多前置任务，当前步骤会等待它们的最后一轮结束。将替换原来的时间基准。')+
    `<div class="flow-choices">${available.map(x=>`<label class="flow-check"><input type="checkbox" name="parents" value="${x.key}" ${S.parents(s).includes(x.key)?'checked':''}>${safe(x.name)} · ${fmt(findB(x.key).end)}</label>`).join('')}</div>`+
    field('等待分钟数','flow-delay',s.mode==='after'?s.offset:0,'min="0" max="525600"','number')
  }else if(kind==='adjust'){
   fields=dt(s.count>1?'首轮开始 · 北京时间':'开始时间 · 北京时间','flow-start',S.time(b.begin+(delta??0)))+
    `<div class="row">${[-30,15,30,60].map(v=>btn('shift:'+v,(v>0?'+':'')+v+' 分钟','','chip')).join('')}</div>`+
    field('每次持续分钟数','flow-length',s.len,'min="0" max="525600"','number')+
    notice((s.count>1?'调整首轮会移动全部轮次。':'')+'保留当前依赖关系，后续任务和提醒随排期更新。独立的固定时间不移动。')
  }else{
   fields=input('任务名称','flow-name',kind==='parallel'?'并行记录':'新增任务')+
    field('持续分钟数','flow-length',15,'min="0" max="525600"','number')+
    (kind==='parallel'?notice('与所选步骤同时开始。勾选下方选项后，原后续步骤等待两项任务都结束。'):notice('在所选步骤最后一轮结束后插入。'))+bridge
  }
  dialog={kind,key,trial,doc,plan,delta,ids:[S.id(),S.id(),S.id()]};
  box((trial?'试运行 · ':'')+titles[kind],`<div class="stack flow-form"><b>${safe(s.name)}</b>${fields}<div id="flow-preview" aria-live="polite"></div></div>`,'applyFlow','应用调整');
  preview()
 }
 function numeric(id){
  const x=val(id);
  if(!x||!Number.isFinite(Number(x)))throw Error('请填写有效数值。');
  return Number(x)
 }
 function compute(){
  const {kind,key,trial,doc,plan,ids}=dialog;
  if((trial?sim.doc:d)!==doc)throw Error('流程已在其他页面更新，请重新打开。');
  const next=clone(doc),node=next.nodes.find(n=>n.key===key);
  let focus=key;
  const build=(id,name,mode,base,len,flow)=>({key:id,name,mode,base,len,flow,kind:1,details:'',fixed:next.t0,offset:0,count:1,gap:1440,alerts:trial?[0]:StepList.defaults(next)});
  const reroute=target=>{
   if(!$('flow-bridge')?.checked)return;
   for(const n of next.nodes){
    if(n.mode!=='after'||n.flow?.path)continue;
    if(n.base===key)n.base=target;
    if(n.flow?.wait)n.flow.wait=n.flow.wait.map(k=>k===key?target:k)
   }
  };
  if(kind==='branch'){
   const op=val('flow-op'),threshold=op==='manual'?null:numeric('flow-threshold');
   const previous=node.flow?.condition;
   node.flow??={};
   node.flow.condition={label:val('flow-question'),op,threshold,value:null};
   if(!previous){
    reroute(ids[2]);
    next.nodes.push(build(ids[0],val('flow-yes'),'after',key,15,{path:'yes'}),
      build(ids[1],val('flow-no'),'after',key,15,{path:'no'}),
      {...build(ids[2],'分支汇合','after',ids[0],0,{wait:[ids[1]]}),alerts:[],alertOverride:true});
   }
  }else if(kind==='resolve'){
   const c=node.flow.condition,v=val('flow-result');
   c.value=v===''?null:c.op==='manual'?v:numeric('flow-result');
   if(trial&&c.value===null)throw Error('请先完成判定。');
  }else if(kind==='clearCondition'){
   delete node.flow.condition;
   for(const n of next.nodes)if(n.base===key&&n.flow?.path)delete n.flow.path
  }else if(kind==='join'){
   const keys=[...M.querySelectorAll('input[name=parents]:checked')].map(x=>x.value);
   if(keys.length<2)throw Error('请至少勾选两个任务。');
   S.clearLinks(node);node.mode='after';node.base=keys[0];node.offset=numeric('flow-delay');
   node.flow??={};node.flow.wait=keys.slice(1);
  }else if(kind==='adjust'){
   const alt=S.adjustment(next,key,val('flow-start'),numeric('flow-length'));
   Object.assign(next,alt)
  }else{
   const parallel=kind==='parallel';
   const task=build(ids[0],val('flow-name'),parallel?'parallel':'after',key,numeric('flow-length'),{});
   if(parallel&&$('flow-bridge').checked){
    const join={...build(ids[1],'并行汇合','after',key,0,{wait:[ids[0]]}),alerts:[],alertOverride:true};
    reroute(join.key);next.nodes.push(join)
   }else if(!parallel)reroute(task.key);
   next.nodes.push(task);focus=task.key
  }
  const calc=S.calc(next),diff=S.changes(plan,calc);
  if(trial&&diff.some(x=>sim.results[x.uid]))throw Error('已处理的任务不能被移除或改期。');
  return {next,calc,diff,focus}
 }
 function preview(){
  if(!$('flow-preview')||!dialog)return;
  const submit=M.querySelector('[data-a=applyFlow]');
  if($('flow-limit'))$('flow-limit').hidden=val('flow-op')==='manual';
  try{
   const {calc,diff}=compute();
   const describe=t=>t?fmt(t.at,true)+' – '+fmt(t.until,true):'不排期';
   const result=dialog.kind==='resolve'?label(S.outcome(calc.blocks.find(x=>x.key===dialog.key).s.flow.condition)):'';
   $('flow-preview').innerHTML=`<b>${result?'结果为「'+result+'」 · ':''}${diff.length} 项日程变化</b><p class="sub">调整后 ${calc.alerts.length} 次提醒 · ${calc.pairs.length} 处重叠 · ${calc.pending.length} 项待判定</p>
    <div class="flow-diff">${diff.map(x=>`<div><strong>${safe((x.next||x.old).title)}</strong><s>${describe(x.old)}</s><span>${describe(x.next)}</span></div>`).join('')}</div>`;
   submit.disabled=false;
  }catch(e){$('flow-preview').textContent=e.message;submit.disabled=true}
 }
 function apply(){
  const {next,calc,diff,focus}=compute();
  if(dialog.trial){
   sim.doc=next;sim.doc.revision++;
   const moved=new Set(diff.map(x=>x.uid));
   const keep=new Set(calc.alerts.filter(a=>!moved.has(a.event.uid)).map(a=>a.aid));
   sim.seen=sim.seen.filter(id=>keep.has(id));
   return simView()
  }
  const timeline=dialog.delta!==null;
  if(changed(v=>Object.assign(v,next),'','all',focus)){
   if(M.open)M.close();
   hide();
   if(timeline)$('gantt')?.querySelector('[data-step="'+focus+'"]')?.focus({preventScroll:true});
   else{tab='design';render();reveal(focus)}
   toast('已更新排期，可撤销')
  }
 }
 function command(k,q){
  if(k==='applyFlow'){apply();return true}
  if(k==='shift'){
   if(S.fixed(val('flow-start')))$('flow-start').value=S.time(S.minute(val('flow-start'))+Number(q));
   preview();return true
  }
  if(['normal','smaller','larger'].includes(k)){
   zoom=k==='normal'?1:Math.max(.55,Math.min(1.45,zoom+(k==='larger'?0.15:-0.15)));
   render('view');return true
  }
  if(Object.hasOwn(titles,k)){open(k,q||sel);return true}
  if(['simAdjust','simInsert','simResolve'].includes(k)){
   open(({simAdjust:'adjust',simInsert:'insert',simResolve:'resolve'})[k],q,true);return true
  }
  return false
 }
 for(const event of ['input','change'])document.addEventListener(event,e=>{
   if(e.target.closest('.flow-form'))preview()
 });
 return {decision,graph,panel,candidates,command,relation,rule,names,adjust:(key,delta)=>open('adjust',key,false,delta)}
})();
