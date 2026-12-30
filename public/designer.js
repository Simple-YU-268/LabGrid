'use strict';
const $=id=>document.getElementById(id),S=Schedule,M=$('modal'),clone=S.clone,KEY='gastro.custom.v1',LIB=KEY+'.library',RUN=KEY+'.run';
Object.assign(paths,{
 chevron:'M6 15l6-6 6 6',plus:'M5 12h14M12 5v14',undo:'M9 5l-6 6 6 6M4 11h9q7 0 7 8',repeat:'M4 11V8q0-3 3-3h12l-3-3m3 3-3 3M20 13v3q0 3-3 3H5l3 3m-3-3 3-3',copy:'M9 9h12v12H9zM15 6V3H3v12h3',
 bell:'M4 17q2-3 2-9a6 6 0 0 1 12 0q0 6 2 9zM10 21q2 1.8 4 0',trash:'M4 6h16M6 6l1 15h10l1-15M9 6V3h6v3m-5 4v7m4-7v7',file:'M4 5h6l2 2h9v13H3V5z',grip:'M9 6v.2M15 6v.2M9 12v.2M15 12v.2M9 18v.2M15 18v.2',link:'M10 14l4-4m-5 1-3 3a3 3 0 0 0 4 4l3-3m-2-6 3-3a3 3 0 0 1 4 4l-3 3',
 split:'M12 3v5M4 18v-4q0-3 3-3h10q3 0 3 3v4M12 8v10M2 18h4v4H2zM10 18h4v4h-4zM18 18h4v4h-4z',chart:'M4 20V4m0 16h17M9 16v-4m5 4V7m5 9V4',pin:'M6 4h12l-2 2v5l3 4H5l3-4V6zM12 15v6',up:'M12 3v13m-5-8 5-5 5 5M4 15v4q0 2 2 2h12q2 0 2-2v-4',
 library:'M3 4v16M8 4v16M13 4v16M16 5l5 14',board:'M3 3h6v5H3zM15 16h6v5h-6zM6 8v10h9M10 5h8v6'}
);
const kindicons=['flow','flask','grid','tube','chart','book'];
const editorTab=()=>location.hash==='#schedule'?'agenda':location.hash==='#design'?'design':'list';
let d=S.base(),userStore=true,historyStack=[],future=[],series='',ex,sel='sample',pickMode=false,tab=editorTab(),snackTimer,showAlerts=false,showGantt=true,dragged='',sim=null;
function read(k,def){return LabSync.read(k,def)}
function write(k,v){return LabSync.write(k,v)}

const curr=()=>d.nodes.find(x=>x.key===sel),findB=key=>ex.blocks.find(x=>x.key===key);
const pc=()=>matchMedia('(min-width: 861px)').matches;
const iconBtn=(key,text,img,extra='',disabled=false)=>`<button type="button" class="ic ${extra}" data-a="${key}" title="${text}" aria-label="${text}" ${disabled?'disabled':''}>${icon(img)}</button>`;
const btnMain=(k,l,i,dis)=>btn(k,l,i,'btn primary',dis);
const field=(l,k,v,attrs='',type='text')=>`<label class="field">${l}<input id="${k}" type="${type}" value="${safe(v)}" ${attrs}></label>`;
const options=(l,k,choices,x)=>`<label class="field">${l}<select id="${k}">${choices.map(([v,t])=>`<option value="${safe(v)}" ${x==v?'selected':''}>${safe(t)}</option>`).join('')}</select></label>`;
const dt=(l,k,x)=>field(l,k,x,'min="2020-01-01T00:00" max="2100-12-31T23:59" required','datetime-local');
const val=k=>$(k)?.value.trim()||'';
function span(m,brief=false){
 m=Math.abs(m);const h=Math.floor(m/60),mm=m%60;
 return (h?h+(brief?' h':' 小时'):'')+(h&&mm?' ':'')+(mm||!h?mm+(brief?' min':' 分钟'):'')
}
const relative=n=>n===0?'T0':'T'+(n<0?'−':'+')+span(n,true).replace(/ (h|min)/g,'\u00a0$1');
const fmt=(v,full=false)=>(typeof v==='number'?S.time(v):v).slice(full?0:5).replaceAll('-','/').replace('T',' ');
function mainBatch(){
 const src=read('gastrodin-run-v1.1',null);
 if(!src||!S.fixed(src.plan))return null;
 if(src.customOnly)return {v:src.plan,caption:'初始计划 · '+fmt(src.plan,true)};
 const v=S.fixed(src.zero)?src.zero:S.time(S.minute(S.fixed(src.seed)?src.seed:src.plan)+1440);
 return S.fixed(v)?{v,caption:(src.zero?'实际':'计划')+' T0 · '+fmt(v,true)}:null
}
const lead=m=>m?'提前 '+span(m):'准时';
const badge=(txt,c='')=>`<span class="tag ${c}">${txt}</span>`;
const notice=(msg,w=false)=>`<div class="notice ${w?'warn':''}">${icon(w?'flag':'info')}<div>${msg}</div></div>`;
const cell=(a,b)=>`<div class="pair"><span>${a}</span><span>${b}</span></div>`;
const kindImage=n=>`<span class="kind k${n}">${icon(kindicons[n])}</span>`;
function toast(t){clearTimeout(snackTimer);$('toast').textContent=t;snackTimer=setTimeout(()=>$('toast').textContent='',3200)}
function err(t){if(M.open&&$('issue'))$('issue').textContent=t;else toast(t)}
function box(h,txt,k='',label='确认'){
 M.classList.remove('large');
 M.innerHTML=`${miniTimer()}<div class="between boxhead"><h2 id="box-name">${h}</h2>${iconBtn('close','关闭','x')}</div><div class="modal-body">${txt}<div id="issue" role="alert"></div></div>${k?`<div class="row end modal-actions">${btn('close','取消')}${btnMain(k,label)}</div>`:''}`;
 modalGuard.show()
}
const menu=items=>items.map(([k,t,sub,i])=>btn(k,`<span class="grow"><b>${t}</b><span class="sub">${sub}</span></span>`,i,'menu')).join('');
function persist(){userStore=write(KEY,d)}
function changed(change,group='',rep='all',target=''){
 let next=clone(d),r;
 try{change(next);r=S.calc(next)}catch(e){err(e.message);return false}
 if(JSON.stringify(next)===JSON.stringify(d))return true;
 if(!group||group!==series){historyStack.push(d);if(historyStack.length>60)historyStack.shift()}
 series=group;future=[];next.revision=Math.max(d.revision+1,next.revision);d=next;ex=r;sel=target||sel;
 if(!curr())sel=ex.blocks[0]?.key||'';
 if(M.open)M.close();persist();render(rep);return true
}
function changeStep(fn,group='',rep='all'){return changed(next=>fn(next.nodes.find(n=>n.key===sel)),group,rep)}
function travel(undo){
 const from=undo?historyStack:future,to=undo?future:historyStack;if(!from.length)return;
 to.push(d);let rec=from.pop();d={...rec,revision:d.revision+1};ex=S.calc(d);series='';
 if(!curr())sel=ex.blocks[0]?.key||'';
 persist();render()
}
function shell(){
 $('head').innerHTML=`<div class="wrap"><button type="button" class="brand" data-lab="home" aria-label="发酵手记 · 订阅与设备" title="订阅与设备"><img src="/apple-touch-icon.png" width="32" height="32" alt="">发酵手记<svg viewBox="0 0 24 24" width="14" height="14" stroke="currentColor" fill="none"><path d="m6 9 6 6 6-6"/></svg></button>
 ${mainNavigation('studio')}
 <div class="tools"><button type="button" class="btn tc-launch" data-tc="manage" aria-label="计时器">${icon('clock')}<span>计时器</span></button>${LabSync.control()}${btn('export','导出','down')}${iconBtn('help','使用说明','info')}</div></div>`;
 $('top').innerHTML=`<div class="workspace-title"><div class="grow"><div class="row"><button data-a="rename" class="rename"><h1 id="doc-name"></h1>${icon('edit')}</button>${btn('empty','替换当前流程','','action')}</div><div id="totals" class="sub"></div></div><div class="row actions">${btn('library','模板库','library')+btn('save','保存为模板','save')+btnMain('run','试运行','play')}</div></div>`
}
const showPage=LabMotion.route();
function render(rep='all'){
 const blank=!d.nodes.length;
 $('top').closest('.studio').classList.toggle('blank-draft',blank);
 $('doc-name').textContent=d.title;
 $('totals').textContent=`${d.nodes.length} 个步骤　·　${ex.list.length} 项日程　·　${ex.alerts.length} 次提醒`;
 setViewHash(tab==='agenda'?'schedule':tab==='design'?'design':location.hash?'list':'');
 const historyControls=iconBtn('undo','撤销','undo','',!historyStack.length)+iconBtn('redo','重做','redo','',!future.length);
 const defaults=StepList.defaults(d);
 const startTime=`<button data-a="t0" class="flex">${icon('clock')}<b>起点</b>${fmt(d.t0,true)}${icon('edit')}</button>
   <button data-a="defaults" class="flex">${icon('bell')}默认提醒 · ${defaults.length>1?defaults.length+' 次':defaults.length?lead(defaults[0]):'关闭'}</button>`;
 $('bar').innerHTML=blank?`<div class="between timebar">${startTime}<div class="flex edits">${historyControls}</div></div>`:`<div class="between toolrow">
 <div class="switcher">${btn('list','清单','grid',tab==='list'?'on':'')+btn('design','流程图','board',tab==='design'?'on':'')+btn('agenda','日程','cal',tab==='agenda'?'on':'')}</div>
 <div class="flex edits">${historyControls}<span class="divider"></span>${btnMain('add','添加步骤','plus')}</div></div>
 <div class="between timebar">${startTime}
 ${ex.pairs.length?btn('conflicts',ex.pairs.length+' 处重叠','flag','alert-link'):badge('时间无重叠')}</div>`;
 for(const button of $('bar').querySelectorAll('.switcher button'))button.setAttribute('aria-pressed',String(button.dataset.a===tab));
 const canvas=$('view').querySelector('.flow-stage'),previous=$('view').querySelector('.gt-scroll');
 $('view').innerHTML=blank?design():tab==='design'?FlowUI.graph():tab==='list'?design():agenda();
 if($('gantt'))Gantt.mount($('gantt'),ex,LabSync.snapshot().readOnly,FlowUI.adjust,previous);
 const next=$('view').querySelector('.flow-stage');
 if(next){next.scrollTop=canvas?.scrollTop||0;next.scrollLeft=canvas?.scrollLeft??Math.max(0,(next.scrollWidth-next.clientWidth)/2)}
 showPage(tab==='agenda'&&showAlerts?'alerts':tab,$('view'));
 if(rep==='all')inspector();
 else if($('computed')){
  $('computed').innerHTML=summary();
  const start=S.time(findB(sel).begin);
  if($('step-start').value!==start)$('step-start').value=start
 }
}
function design(){
 if(!d.nodes.length)return `<div class="empty">${btnMain('add','添加第一步','plus')}${btn('library','从模板库选择','library','action')}</div>`;
 const chain=StepList.chain(d),movable=chain?.length>1&&!LabSync.snapshot().readOnly;
 const steps=chain?chain.map(s=>findB(s.key)):ex.blocks;
 const hint=movable?'移动步骤会重新排期，保留各位置的等待时间。':chain?'新增步骤自动接在末尾。':'按时间排列。可在流程图中调整依赖。';
 return `<div class="boardInner"><div class="hint">${hint}</div>
 ${ex.pending.length?`<div class="flow-queue">${ex.pending.map(b=>btn('resolve:'+b.key,'判定 · '+safe(b.s.name),'flag','action')).join('')}</div>`:''}
 <div class="chain">${steps.map(({s,key,begin},i)=>{
   const dep=s.mode==='after'?findB(s.base):null;
   let rule=s.count>1?'每 '+span(s.gap)+' · '+s.count+' 轮':dep?'跟随「'+safe(dep.s.name)+'」'+(s.offset?' + '+span(s.offset,true):''):s.mode==='fixed'?'固定时刻':S.types[s.kind];
   if(s.mode==='parallel'||s.flow?.wait||s.flow?.path)rule=FlowUI.relation(s)+' · '+S.parents(s).map(k=>safe(findB(k).s.name)).join('、');
   if(s.flow?.condition)rule=FlowUI.decision(s)+' · '+rule;
   if(findB(key).state!=='active')rule=FlowUI.names[findB(key).state]+' · '+rule;
   let warns=ex.list.some(x=>x.key===key&&ex.overlap.has(x.uid));
   const arrows=movable?`<div class="step-arrows">
     ${iconBtn('moveUp:'+key,'上移 '+safe(s.name),'chevron','',i===0)}
     ${iconBtn('moveDown:'+key,'下移 '+safe(s.name),'chevron','down',i===steps.length-1)}
    </div>`:'';
   return `<div class="node ${sel===key?'chosen':''}" data-key="${key}">
    <div class="lefttime"><b>${s.mode==='fixed'?'固定':relative(begin-ex.t0)}</b><span>${fmt(begin)}</span></div><i class="joint"></i>
    <div class="step-card">
     <button type="button" data-a="open:${key}" class="step" draggable="${!!movable}" aria-pressed="${sel===key}" ${movable?'aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"':''}>
      ${movable?`<span class="pc grip">${icon('grip')}</span>`:''}
      ${kindImage(s.kind)}<span class="grow"><b class="nodeName">${safe(s.name)}${warns?'<i class="warnmark" aria-label="时间重叠"></i>':''}</b>
      <span class="desc">${rule}${s.len?' · '+span(s.len,true):''}${s.recordFields?.length?' · '+s.recordFields.length+' 个字段':''}</span></span>
      <span class="remNum ${s.alerts.length?'':'none'}">${icon('bell')}${s.alerts.length||'关'}</span>
     </button>${arrows}</div></div>`
 }).join('')}</div>${btn('add','添加步骤','plus','appendBtn')}</div>`
}
function agenda(){
 const gantt=showGantt&&!showAlerts;
 const set=showAlerts?ex.alerts.map(a=>({x:a.event,t:a.when,detail:lead(a.lead)+' · '+fmt(a.event.at)+' 开始'})):ex.list.map(x=>({x,t:x.at,detail:(x.at===x.until?'时间点':'至 '+(x.start.slice(0,10)===x.end.slice(0,10)?x.end.slice(11):fmt(x.end)))+' · '+(x.alerts.length?x.alerts.map(lead).join('、'):'无提醒')}));
 let day='';
 const toolbar=`<div class="agenda"><div class="between draft-source"><strong>当前流程 · 已接入统一日历</strong><a class="action" href="/#calendar">查看统一日历</a></div><div class="between"><div class="row">${btn('gantt','甘特图','','chip '+(gantt?'selected':''))+btn('events','全部日程 '+ex.list.length,'','chip '+(showAlerts||gantt?'':'selected'))+btn('alarms','提醒 '+ex.alerts.length,'','chip '+(showAlerts?'selected':''))}</div><div class="row">${btn('ics','导出草稿日历','down','action')}</div></div>`;
 if(gantt)return toolbar+'<div id="gantt"></div></div>';
 return toolbar+`<div class="sub top8">${showAlerts?'相同时间的提醒按任务分别列出。':'点击日程可修改对应步骤。'}</div>
 ${set.length?set.map(({x,t,detail})=>{const date=S.time(t).slice(0,10),newDay=date!==day;day=date;return `${newDay?`<h3 class="dayHead">${date.replaceAll('-','/')}　周${'日一二三四五六'[new Date(date+'T00:00:00Z').getUTCDay()]}</h3>`:''}<button type="button" class="entry ${sel===x.key?'curr':''}" data-a="open:${x.key}"><span class="eventTime">${S.time(t).slice(-5)}</span>${kindImage(x.kind)}<span class="grow"><b>${safe(x.title)}</b><span class="desc">${detail}</span></span>${ex.overlap.has(x.uid)&&!showAlerts?badge('重叠','warm'):''}</button>`}).join(''):'<div class="empty">暂无记录</div>'}</div>`
}
const qty=(name,key,value,max=525600,min=0)=>{
 const u=value>0&&value%60===0?60:1;
 return `<label class="field">${name}<span class="measure"><input id="${key}" data-qty="${key}" type="number" value="${value/u}" min="${min}" step="1" max="${Math.floor(max/u)}" inputmode="numeric" aria-label="${name}"><select id="${key}Unit" data-qty="${key}" aria-label="${name}单位"><option value="1">分钟</option><option value="60" ${u===60?'selected':''}>小时</option><option value="1440">天</option></select></span></label>`
};
const readQty=k=>Number(val(k))*Number(val(k+'Unit'));
function summary(){
 const b=findB(sel);if(!b)return '';
 if(b.state!=='active')return notice(FlowUI.names[b.state]+'，暂不加入日历或发送提醒。');
 return `<div class="between"><span>${b.s.count>1?'末轮结束':'结束'}</span><b>${fmt(b.end,true)}</b></div>${b.s.alerts.length?`<div class="between"><span>首次提醒</span><b>${fmt(b.begin-Math.max(...b.s.alerts),true)}</b></div>`:''}`
}
function bases(){
 const allowed=new Set(FlowUI.candidates(d,sel).map(x=>x.key));
 return ex.blocks.filter(x=>allowed.has(x.key))
}
function dependencyFields(s){
 const list=bases(),m=s.mode==='relative'?(s.offset<0?'before':'relative'):s.mode;
 const modes=[['relative','T0 起算'],['before','T0 之前'],...(list.length?[['after','跟随结束'],['parallel','并行开始']]:[]),['fixed','固定日期与时间']];
 return `<div class="between"><h3>${icon('clock')} 时间安排</h3><button class="action" type="button" data-tc="new">${icon('play')} 步骤计时</button></div>
 ${options('时间基准','mode',modes,m)}
 ${m==='after'&&s.flow?.wait?btn('join','编辑汇合任务','link'):['parallel','after'].includes(m)?options(m==='parallel'?'与此步骤同时开始':'跟随此步骤的最后一轮结束','base',list.map(x=>[x.key,x.s.name+' · '+fmt(m==='parallel'?x.begin:x.end)]),s.base):''}
 ${m==='after'&&!s.flow?.wait&&findB(s.base)?.s.flow?.condition?options('执行条件','path',[['','始终执行'],['yes','结果为是'],['no','结果为否']],s.flow?.path||''):''}
 ${m==='fixed'?'<span class="fine">本步骤的开始时间不随实验起点调整。</span>':qty(m==='before'?'提前量':m==='after'?'等待时长':m==='parallel'?'延后时长':'开始偏移','offset',Math.abs(s.offset))}`
}
function inspector(){
 const s=curr(),z=$('inspector');
 if(!s){z.innerHTML=`<div class="empty">选择一个步骤进行编辑。</div>`;return}
 const more=z.dataset.key===s.key?$('step-more')?.open:s.flow?.condition||s.flow?.wait||s.flow?.path||s.mode==='parallel';
 z.dataset.key=s.key;
 z.innerHTML=`<div class="insTitle between"><div class="flex"><h2>步骤设置</h2>${badge(S.types[s.kind])}</div><div class="flex">${iconBtn('copy','复制步骤','copy')+iconBtn('delete','删除步骤','trash','danger')+iconBtn('hide','关闭设置','x','mobile')}</div></div>
 ${miniTimer()}<div class="properties">
 ${field('步骤名称','name',s.name,'maxlength="50" autocomplete="off"')}
 ${dt(s.count>1?'首轮开始时间':'开始时间','step-start',S.time(findB(sel).begin))}
 <div class="step-basics">${qty('每次持续','len',s.len)}
 <label class="toggle"><input type="checkbox" id="repeat" ${s.count>1?'checked':''}>重复此步骤</label></div>
 ${s.count>1?`<div class="two">${field('总次数','count',s.count,'min="2" max="99" step="1" inputmode="numeric"','number')+qty('开始间隔','gap',s.gap,525600,1)}</div><div class="between"><span class="fine">间隔按每轮开始时间计算</span>${btn('split','拆分为独立步骤','split','action')}</div>`:''}
 <div id="computed">${summary()}</div>
 <details id="step-more" ${more?'open':''}><summary>更多设置 <small>${s.recordFields?.length?s.recordFields.length+' 个字段':'记录表单'} · ${s.flow?.condition?FlowUI.decision(s):FlowUI.relation(s)} · ${s.alerts.length?s.alerts.length+' 次提醒':'无提醒'}</small></summary>
 <div class="step-options">
 ${options('步骤类型','kind',S.types.map((k,i)=>[i,k]),s.kind)}
 <div class="two">
 ${options('到场方式','presence',[['full','全程到场'],['edges','起止各 5 分钟'],['none','无需到场']],s.presence||'full')}
 ${options('时间约束','timing',[['flexible','允许顺延'],['clock','锁定其他轮次'],['strict','严格间隔']],s.timing||'flexible')}
 </div>
 ${field('独占设备（选填）','equipment',s.equipment||'','maxlength="40" placeholder="同名设备全程独占"')}
 <label class="field">操作说明<textarea id="details" rows="2" maxlength="1800" placeholder="例如，记录需要核对的样品编号">${safe(s.details)}</textarea></label>
 ${fieldPanel(s)}
 ${FlowUI.panel(s)}
 <div id="step-dependency" class="timing">${dependencyFields(s)}
 </div>
 <div class="timing"><div class="between"><h3>${icon('bell')} 开始提醒</h3>${btn('addAlert','添加提醒','plus','action')}</div>
 <div class="row">${s.alerts.length?s.alerts.slice().sort((a,b)=>b-a).map(v=>btn('removeAlert:'+v,lead(v)+icon('x'),'','alarm')).join(''):'<div class="sub">此步骤未设提醒</div>'}</div>
 ${StepList.inherits(d,s)?'<span class="fine">使用流程的默认提醒</span>':btn('inheritAlerts','恢复默认提醒','','action')}
 <span class="fine">每轮独立生效。请在日历中订阅此流程并开启提醒。</span>
 </div></div></details>
 </div><div class="insFoot">${btn('see','查看日程','cal','btn')+btnMain('hide','完成编辑','tick')}</div>`
}
function refresh(){
 ex=S.calc(d);if(!curr())sel=ex.blocks[0]?.key||'';
 persist();render()
}
function goItem(key){
 sel=key;series='';pickMode=false;render();$('inspector').scrollTop=0;
 if(!pc()){document.body.classList.add('show-inspector');$('inspector').scrollTop=0}
 else if($('inspector').getBoundingClientRect().top<0)$('inspector').scrollIntoView({block:'nearest'})
}
function reveal(key){
 if(!pc())return;
 const n=document.querySelector('[data-key="'+key+'"]');
 if(n)n.scrollIntoView({behavior:'smooth',block:'nearest'});
}
function hide(){document.body.classList.remove('show-inspector')}
function addItem(copy=false){
 const chain=StepList.chain(d);
 const p=copy||!chain?curr():chain.at(-1),k=S.id();
 const n=copy?{...clone(p),name:p.name.slice(0,44).toWellFormed()+' · 副本',key:k}:
  {key:k,kind:2,name:'步骤 '+(d.nodes.length+1),details:'',mode:p?'after':'relative',base:p?.key||'',offset:0,len:15,count:1,gap:1440,fixed:d.t0,alerts:StepList.defaults(d)};
 if(copy&&n.flow?.condition)n.flow.condition.value=null;
 if(changed(v=>{
  if(copy&&chain){
   const steps=StepList.chain(v),index=steps.findIndex(s=>s.key===p.key)+1;
   Object.assign(n,{mode:'after',base:p.key,offset:0});
   if(steps[index])steps[index].base=k;
   steps.splice(index,0,n);v.nodes=steps
  }else v.nodes.push(n)
 },'','all',k)){
  goItem(k);reveal(k);
  // The formula shortcut wraps new text inputs in a mutation observer.
  const name=$('name');
  queueMicrotask(()=>{if(name.isConnected){name.focus({preventScroll:true});name.select()}})
 }
}
function moveStep(key,target){
 if(LabSync.snapshot().readOnly||tab!=='list'||!target||key===target)return;
 const finishMove=LabMotion.beforeMove($('view'),'.chain .node[data-key]');
 if(changed(doc=>StepList.move(doc,key,target),'','all',key)){
  $('view').querySelector(`[data-key="${key}"] .step`)?.focus();
  finishMove();
  toast('已调整顺序及后续排期，可撤销')
 }
}
function shiftStep(key,offset){
 const steps=StepList.chain(d);
 if(!steps)return;
 const i=steps.findIndex(s=>s.key===key);
 if(i>=0)moveStep(key,steps[i+offset]?.key)
}
function defaultDialog(){
 const times=StepList.defaults(d),choices=[...new Set([0,5,10,15,30,60,1440,...times])].sort((a,b)=>a-b);
 const inherited=d.nodes.filter(n=>StepList.inherits(d,n)).length;
 box('流程默认提醒',`<div class="stack"><p>新增步骤采用以下提醒，可多选。全部取消即可关闭。</p>
   <div class="lead-options">${choices.map(m=>`<label class="flex"><input type="checkbox" name="lead" value="${m}" ${times.includes(m)?'checked':''}>${lead(m)}</label>`).join('')}</div>
   ${inherited?`<label class="flex"><input id="apply-existing" type="checkbox" ${d.defaultAlerts?'checked':''}>同步更新使用默认提醒的 ${inherited} 个步骤</label>`:''}
   <p class="sub">已单独设置提醒的步骤不受影响。每一步可在「更多设置」中恢复默认提醒。</p></div>`,'saveDefaults','保存提醒')
}
function updateT0(){
 const t=val('t0');if(!S.fixed(t))return;
 try{
 const alt=S.calc({...d,t0:t}),moves=alt.list.filter(a=>a.at!==ex.list.find(e=>e.uid===a.uid).at);
 $('t0-preview').innerHTML=`<div class="top">${notice(`${moves.length} 项日程移动，${alt.list.length-moves.length} 项保持原时刻。新计划包含 ${alt.pairs.length} 处重叠。`,!!alt.pairs.length)}</div><div class="previewRows">${alt.list.map(a=>{const old=ex.list.find(x=>x.uid===a.uid);return cell(safe(a.title),old.at===a.at?'不变 · '+fmt(a.at):'<s>'+fmt(old.at)+'</s>　'+fmt(a.at))}).join('')}</div>`
 }catch(e){$('t0-preview').textContent=e.message}
}
function changeBase(kind){
 const cur=curr(),b=findB(sel);
 changeStep(x=>{
  S.clearLinks(x);
  if(kind==='parallel'){const r=bases().find(a=>a.begin===b.begin)||bases()[0];x.mode=kind;x.base=r.key;x.offset=0}
  if(kind==='fixed'){x.fixed=S.time(b.begin);x.mode='fixed';x.base=''}
  if(kind==='before'||kind==='relative'){x.offset=(kind==='before'?-1:1)*Math.abs(b.begin-ex.t0);if(kind==='before'&&!x.offset)x.offset=-60;x.mode='relative';x.base=''}
  if(kind==='after'){const possible=bases(),r=possible.filter(a=>a.end<=b.begin).at(-1)||possible[0];x.mode='after';x.base=r.key;x.offset=Math.max(b.begin-r.end,0)}
 })
}
function dropOn(a,b){
 if(tab==='list')return moveStep(a,b);
 if(a===b||!findB(a)||!findB(b))return;
 const alt=clone(d),step=alt.nodes.find(x=>x.key===a);S.clearLinks(step);step.mode='after';step.base=b;step.offset=0;
 let test;try{test=S.calc(alt)}catch(e){toast(e.message);return}
 const moves=S.changes(ex,test).length;
 box('更改跟随关系',notice('「'+safe(step.name)+'」将在「'+safe(findB(b).s.name)+'」最后一轮结束后开始。原有的跟随、并行或分支路径设置会被替换。')+cell('调整前',fmt(findB(a).begin,true))+cell('调整后',fmt(test.blocks.find(x=>x.key===a).begin,true))+cell('调整日程',moves+' 项'),'attach:'+a+':'+b,'确认移动')
}


function templates(){
 const lib=read(LIB,[]);
 box('模板库',`<div class="sub">载入后替换当前草稿，可撤销。已启动的试运行保持原版本。</div>${menu([['standard','批次记录与归档','内置模板 · 8 步 · 5 轮登记','flask'],['empty','替换为空白流程','保留当前起点和默认提醒','plus']])}
 <div class="between top"><h3>我的模板</h3>${btn('import','导入 JSON','up','action')}</div>
 ${lib.length?lib.map((v,i)=>`<div class="lib-row"><button class="grow" data-a="load:${i}"><b>${safe(v.title)}</b><span class="desc">${v.nodes.length} 步 · T0 ${fmt(v.t0,true)}</span></button>${iconBtn('delLib:'+i,'删除已保存的模板','trash')}</div>`).join(''):'<p class="sub top8">保存的模板会自动同步到同一账号的其他设备。</p>'}<input type="file" hidden id="fileInput" accept=".json,application/json">`)
}
let blankTarget;
function confirmBlank(){
 if(LabSync.snapshot().readOnly)return err('当前实验只读，无法替换流程。');
 blankTarget=d;
 box('替换当前流程',field('流程名称（选填）','blankName','','maxlength="50" placeholder="新建实验流程" autocomplete="off"')+
  '<p class="sub top">将清空并替换「'+safe(d.title)+'」的当前排期。原执行记录保留在历史中。如需保留流程，请先保存为模板。</p>','emptyOk','确认替换')
}
function loadDoc(obj){
 const clean=JSON.parse(JSON.stringify(obj),(k,v)=>['__proto__','constructor','prototype'].includes(k)?undefined:v);S.calc(clean);clean.id=S.id();clean.revision=1;S.resetDecisions(clean);
 if(changed(next=>{for(const k of Object.keys(next))delete next[k];Object.assign(next,clean)},'','all',clean.nodes[0]?.key||'')){tab='list';hide();render();window.scrollTo(0,0);toast('已载入草稿。可用撤销恢复。')}
}
function download(name,data,mime){
 const link=document.createElement('a'),url=URL.createObjectURL(new Blob([data],{type:mime+';charset=utf-8'}));
 link.href=url;link.download=name.replace(/[\\/:*?"<>|]/g,'_');document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),20000);
 if(M.open)M.close();toast('已生成 '+link.download)
}
function icsDialog(){
 if(!ex.list.length)return err('请先添加步骤。');
 const p=ex.alerts.filter(x=>x.when<S.clock()).length;
 box('导出设备日历',notice('下载 ICS 后，请导入手机或电脑日历，并允许日历应用通知。导出的是当前快照，后续编辑不会自动同步。建议导入单独的日历。')+cell('日程',ex.list.length+' 项')+cell('开始提醒',ex.alerts.length+' 次')+cell('首项时间',fmt(ex.list[0].start,true))+cell('最后结束',fmt(Math.max(...ex.list.map(x=>x.until)),true))+(p?notice(p+' 次提醒已过期。可更改 T0 后再导出。',true):'')+`<div class="fine top">按北京时间换算。日历应用可能对单个事件的提醒数量设限。</div>`,'dlICS','下载 ICS')
}
function proposedSave(){
 const name=val('savedName'),lib=read(LIB,[]);
 if(!name)return err('请输入模板名称。');
 const cp=S.resetDecisions(clone(d));cp.title=name;
 if(lib.some(v=>v.title===name)){let i=2;while(lib.some(v=>v.title===name.slice(0,41)+' ('+i+')'))i++;cp.title=name.slice(0,41)+' ('+i+')'}
 if(!write(LIB,[cp,...lib]))return err('保存失败，可导出 JSON 留存。');
 M.close();toast('已另存为「'+cp.title+'」')
}
function startRun(){
 if(!ex.list.length)return toast('请先添加步骤。');
 if(sim)box('试运行',notice('试运行会保留启动时的排期。更改草稿不会更新正在试跑的内容。')+menu([['resume','继续上次试运行',safe(sim.doc.title)+' · 已处理 '+Object.keys(sim.results).length+' / '+S.calc(sim.doc).list.length+' 项','play'],['newRun','用当前草稿重新开始','将替换上一次试运行进度','redo']]));
 else freshRun()
}
function freshRun(){
 const doc=S.resetDecisions(clone(d)),plan=S.calc(doc);
 sim={doc,results:{},at:Math.min(plan.list[0].at,...plan.alerts.map(x=>x.when)),seen:[]};simView()
}
function simView(){
 const saved=write(RUN,sim),p=S.calc(sim.doc);
 const left=p.list.filter(x=>!sim.results[x.uid]);
 const notices=p.alerts.filter(a=>!sim.seen.includes(a.aid)&&!sim.results[a.event.uid]&&a.when<=sim.at);
 const upcoming=p.alerts.find(a=>a.when>sim.at&&!sim.results[a.event.uid]);
 const n=p.list.length-left.length;
 const pending=p.pending.filter(b=>p.list.filter(x=>x.key===b.key).every(x=>sim.results[x.uid]));
 const due=left.filter(x=>x.at<=sim.at);
 const next=left[0];
 let block='';
 if(notices.length)block+=`<div class="run-alert"><b>${icon('bell')} 提醒 · ${fmt(sim.at)}</b>${notices.map(x=>`<div>${safe(x.event.title)}　${lead(x.lead)}</div>`).join('')}${btn('dismiss','知道了','tick','action')}</div>`;
 for(const b of pending)block+=`<div class="soft top"><b>${safe(b.s.name)}</b><p>${safe(FlowUI.rule(b.s.flow.condition))}</p>${btnMain('simResolve:'+b.key,'填写判定结果','flag')}</div>`;
 const visible=due.length?due:next?[next]:[];
 for(const item of visible){
  const ready=item.at<=sim.at;
  block+=`<div class="soft top"><div class="sub">${ready?'当前步骤':'下一项'} · ${fmt(item.at,true)}</div><h2 class="top8">${safe(item.title)}</h2><p class="sub top8 instructions">${safe(item.detail||'暂无步骤说明')}</p>
   <div class="top row">${ready?btnMain('completeRun:'+item.uid,'完成这一步','tick')+btn('skipRun:'+item.uid,'跳过'):btnMain('fast',upcoming&&upcoming.when<item.at?'快进至下次提醒':'快进到开始时刻','clock')}</div>
   <div class="row top8">${btn('simAdjust:'+item.key,'动态调整','clock','action')}${btn('simInsert:'+item.key,'插入后续','plus','action')}</div></div>`;
 }
 if(!left.length&&!pending.length)block=`<div class="top">${notice('试运行完成，共 '+n+' 项，其中跳过 '+Object.values(sim.results).filter(x=>x==='跳过').length+' 项。')}</div>`;
 box('试运行 · '+safe(sim.doc.title),`<div class="sub">模拟进度跨设备同步，不发送系统通知。跳过任务仍按原排期推演。</div><div class="between top"><b>${fmt(sim.at,true)}</b>${badge(n+' / '+p.list.length+' 项')}</div><div class="bar"><i style="width:${n*100/p.list.length}%"></i></div>${block}${!saved?notice('试运行未能保存。',true):''}<details class="top"><summary>全部步骤与状态</summary>${p.list.map(x=>cell(safe(x.title),sim.results[x.uid]||fmt(x.at))).join('')}</details><div class="row end top">${btn('close','返回编辑器')}</div>`)
}
function perform(a){
 let [k,q,b]=a.split(':'),s=curr(),i=Number(q);series='';
 if(FlowUI.command(k,q))return;
 switch(k){
  case 'addField':return editField(s.recordFields?.length||0);
  case 'editField':return editField(i);
  case 'saveField':return saveField(i);
  case 'upField':return changeStep(n=>n.recordFields.splice(i-1,0,...n.recordFields.splice(i,1)));
  case 'dropField':return box('移除字段',`从后续填写中移除「${safe(s.recordFields[i].label)}」？已保存的版本仍可查阅。`,'confirmDrop:'+i,'移除');
  case 'confirmDrop':return changeStep(n=>n.recordFields.splice(i,1));
  case 'help':return box('编辑实验流程',`<div class="stack">${notice('选中步骤即可修改，输入后自动同步至服务器草稿。有效路径同步到统一日历。试运行使用独立副本。')}<p><b>分支</b>　选择任务，在「更多设置 → 步骤关系」中添加判断。填写人工选择或数值后启用对应路径。未判定时分支及其汇合点不进入日历。</p><p><b>并行</b>　并行任务跟随原任务的开始时刻。汇合点按所有有效前置任务的最晚结束时间排期。</p><p><b>调整</b>　使用「动态调整」预览受影响的日程，再确认。试运行可独立改期或插入后续任务。</p><p><b>排期</b>　T0 表示批次起点。相对时间跟随 T0，固定日期保持不变。串行清单可拖动排序，也可选中步骤后按 Alt + ↑ 或 ↓ 移动。流程图中拖动卡片可设置跟随关系，手机可在更多设置中修改时间基准。</p><p><b>重复</b>　分轮登记按开始间隔展开，跟随节点从最后一轮的计划结束时间起算。若仅改一轮，先拆分为独立步骤。</p><p><b>提醒</b>　试运行可预演提醒。订阅 iCal 可在系统日历中查看后续更新，下载 ICS 仅保留当前排期。</p><p class="sub">模板中的 T0、准备时长、登记间隔和提醒提前量均可修改。此排期用于演示记录功能。</p></div>`);
  case 'close':return modalGuard.close();
  case 'hide':hide();if(pc()){toast(userStore?'步骤已更新':'请导出草稿');reveal(sel)}return;
  case 'design':case 'list':case 'agenda':case 'see':tab=k==='see'?'agenda':k;showAlerts=false;showGantt=k!=='see';hide();render();if(k!=='see')$('bar').querySelector('.switcher .on, [data-a="t0"]').focus({preventScroll:true});else document.querySelector('.entry.curr')?.scrollIntoView({block:'nearest'});return;
  case 'gantt':case 'alarms':case 'events':showAlerts=k==='alarms';showGantt=k==='gantt';render('view');return;
  case 'undo':return travel(true);
  case 'redo':return travel(false);
  case 'rename':return box('流程名称',field('名称','docName',d.title,'maxlength="50"'),'renameOk','保存名称');
  case 'renameOk':if(!val('docName'))return err('请输入流程名称。');if(changed(t=>t.title=val('docName')))M.close();return;
  case 't0':box('调整批次起点 T0',dt('批次启动日期和时间（北京时间）','t0',d.t0)+(mainBatch()?`<div class="between top8"><span class="sub">${mainBatch().caption}</span>${btn('fromBatch','带入首页批次 T0','clock','action')}</div>`:'')+'<div id="t0-preview"></div>','setT0','应用新排期');updateT0();return;
  case 'fromBatch':if(mainBatch()){$('t0').value=mainBatch().v;updateT0()}return;
  case 'setT0':if(!S.fixed(val('t0')))return err('请选择有效时间。');if(changed(t=>t.t0=val('t0')))M.close();return;
  case 'add':return addItem();
  case 'copy':return addItem(true);
  case 'moveUp':case 'moveDown':return shiftStep(q,k==='moveUp'?-1:1);
  case 'defaults':return defaultDialog();
  case 'saveDefaults':{
    const times=Array.from(M.querySelectorAll('[name=lead]:checked'),el=>+el.value);
    if(changed(doc=>StepList.setDefaults(doc,times,$('apply-existing')?.checked)))M.close();
    return
  }
  case 'inheritAlerts':return changeStep(n=>{n.alerts=StepList.defaults(d);delete n.alertOverride});
  case 'delete':{
    if(d.nodes.some(x=>x.flow?.path&&x.base===sel))return err('请先在步骤关系中移除判断条件。');
    const n=d.nodes.filter(x=>S.parents(x).includes(sel)).length;
    const impact=StepList.chain(d)?'其余步骤将依次衔接，后续排期会调整。':n+' 个关联步骤会重新计算。没有其他依赖的步骤保留原定时间。';
    return box('删除「'+safe(s.name)+'」？',notice(`将移除 ${s.count} 项日程及其提醒。${n?impact:''}可用撤销恢复。`,true),'remove','确认删除')}
  case 'remove':hide();return changed(t=>StepList.remove(t,sel));
  case 'open':if(M.open)M.close();goItem(q);return;
  case 'attach':return changed(t=>Object.assign(S.clearLinks(t.nodes.find(x=>x.key===q)),{base:b,mode:'after',offset:0}),'','all',q);
  case 'split':return box('拆分重复步骤',notice('将生成 '+s.count+' 个可分别编辑的步骤，保留各轮原定时间和提醒。后续跟随步骤将连接到最后一轮。已填写的后续轮次可能在新步骤中重新显示为待办，原记录仍可在历史中查看。',true),'doSplit','确认拆分');
  case 'doSplit':return changed(t=>S.independent(t,sel));
  case 'addAlert':return box('添加开始提醒',`<div class="stack"><div class="row">${[0,10,15,30,60,1440].map(m=>btn('addLead:'+m,lead(m),'','chip',s.alerts.includes(m))).join('')}</div>${qty('自定义提前量','custom',20,43200)}<p class="sub">填 0 表示准时。提醒将应用到本步骤的每一轮。</p></div>`,'customLead','添加提醒');
  case 'addLead':case 'customLead':{
    let m=k==='addLead'?i:readQty('custom');
    if(k==='customLead'&&!val('custom')||!Number.isInteger(m)||m<0||m>43200)return err('请输入 0 分钟至 30 天之间的提前量，精确到分钟。');
    if(s.alerts.includes(m))return err('此提醒已存在。');
    return changeStep(x=>{x.alerts.push(m);x.alertOverride=true})}
  case 'removeAlert':return changeStep(x=>{x.alerts=x.alerts.filter(t=>t!==i);x.alertOverride=true});
  case 'conflicts':return box('重叠时段 · '+ex.pairs.length,notice('重叠可以保留。若同一人无法同时操作，可点击步骤调整时间。'+(ex.pairs.length>40?'当前列出最早的 40 处。':''),true)+ex.pairs.slice(0,40).map(([x,y])=>`<div class="top"><h3>${fmt(y.at,true)}</h3>${[x,y].map(t=>btn('open:'+t.key,safe(t.title)+' · '+fmt(t.at),'edit','action')).join('<br>')}</div>`).join(''));
  case 'save':return box('保存为模板',field('模板名称','savedName',d.title,'maxlength="50"')+'<p class="sub top8">保存后可在「新建实验」中选择。保留分支规则，不含判定结果。重名时自动编号。</p>','saveOk','保存模板');
  case 'saveOk':return proposedSave();
  case 'library':return templates();
  case 'standard':return loadDoc(S.base());
  case 'empty':return confirmBlank();
  case 'emptyOk':
   if(blankTarget!==d||LabSync.snapshot().readOnly)return err('草稿或权限已变更，请关闭后重试。');
   return loadDoc({...S.base(d.t0),title:val('blankName')||'新建实验流程',nodes:[],defaultAlerts:StepList.defaults(d)});
  case 'load':return loadDoc(read(LIB,[])[i]);
  case 'delLib':return box('移除已保存的模板？',notice('将从所有设备的模板库移除「'+safe(read(LIB,[])[i].title)+'」，不影响当前草稿。',true),'removeLib:'+i,'移除');
  case 'removeLib':{const a=read(LIB,[]);a.splice(i,1);if(write(LIB,a))templates();else err('保存失败。');return}
  case 'import':return $('fileInput').click();
  case 'subscribe':M.close();return LabReminders.open('cal');
  case 'export':return box('导出草稿',menu([['subscribe','订阅 iCal','可在系统日历持续更新','cal'],['ics','设备日历 · ICS','所有展开的时间节点及每条提醒','cal'],['json','可编辑模板 · JSON','保留时间规则、重复与提醒，可在模板库导入','down']]));
  case 'ics':return icsDialog();
  case 'dlICS':return download(d.title+'.ics',editorICS(ex.list,d.title,d.id,d.revision),'text/calendar');
  case 'json':return download(d.title+'.json',JSON.stringify(d,null,2),'application/json');
  case 'run':return startRun();
  case 'resume':return simView();
  case 'newRun':return box('重置试运行？',notice('仅替换模拟进度，不改变模板、实验批次及样品记录。'),'replaceRun','开始新的试运行');
  case 'replaceRun':return freshRun();
  case 'completeRun':case 'skipRun':case 'fast':case 'dismiss':{
    const p=S.calc(sim.doc),item=p.list.find(v=>!sim.results[v.uid]&&(!q||v.uid===q));
    if(k!=='dismiss'&&!item)return;
    const messages=p.alerts.filter(x=>!sim.results[x.event.uid]);
    if(k==='fast')sim.at=Math.min(item.at,messages.find(x=>x.when>sim.at)?.when??Infinity);
    if(k==='dismiss')sim.seen.push(...messages.filter(x=>x.when<=sim.at).map(x=>x.aid));
    if((k==='completeRun'||k==='skipRun')&&item.at<=sim.at)sim.results[item.uid]=k==='completeRun'?'完成':'跳过';
    return simView()}
 }
}
function editProp(z){
 if(!curr())return;
 const id=z.id;
 if(['name','details'].includes(id)){
  if(id==='name'&&!z.value.trim())return;
  changeStep(s=>s[id]=z.value,id,'view');return
 }
 if(['presence','equipment','timing'].includes(id)){
  const value=z.value.trim(),defaults={presence:'full',equipment:'',timing:'flexible'};
  return changeStep(t=>{if(value===defaults[id])delete t[id];else t[id]=value},id,'view')
 }
 if(id==='kind')return changeStep(t=>t.kind=+z.value);
 if(id==='mode')return changeBase(z.value);
 if(id==='base')return changeStep(t=>{t.base=z.value;if(t.flow)delete t.flow.path});
 if(id==='path')return changeStep(t=>{t.flow??={};if(z.value)t.flow.path=z.value;else delete t.flow.path});
 if(id==='step-start'){
  if(!S.fixed(z.value)){err('请选择有效的开始时间。');return false}
  const b=findB(sel),at=S.minute(z.value);
  if(['after','parallel'].includes(b.s.mode)&&at<b.anchor){
   err('不可早于关联步骤的基准时间 '+fmt(b.anchor)+'，可在更多设置中调整依赖。');return false
  }
  // Keep the native date control focused as each segment is edited.
  if(!changed(doc=>S.offsetBy(doc,sel,at-b.begin),'step-start','view'))return false;
  $('step-dependency').innerHTML=dependencyFields(curr());
  return true
 }
 if(id==='repeat'){
  if(!changeStep(t=>t.count=z.checked?2:1))return false;
  $('repeat').focus({preventScroll:true});
  return true
 }
 const key=z.dataset.qty||id;
 if(['offset','len','gap','count'].includes(key)){
  if(val(key)===''){toast('时间和次数需要填写数字。');return false;}
  let v=key==='count'?+val(key):readQty(key);
  if(!Number.isInteger(v)||v<0||key==='count'&&v<2){err('请输入有效的整数时间或次数。');return false}
  if(key==='offset'&&val('mode')==='before')v*=-1;
  return changeStep(s=>s[key]=v,key,'view')
 }
}
document.addEventListener('click',e=>{
 const summary=e.target.closest('#step-more summary');
 if(summary&&!pc())requestAnimationFrame(()=>{
  if(summary.parentElement?.open){
   const header=$('inspector').querySelector('.insTitle');
   $('inspector').scrollTop+=summary.getBoundingClientRect().top-header.getBoundingClientRect().bottom
  }
 });
 const n=e.target.closest('button[data-a]');
 if(!n||n.disabled)return;
 try{perform(n.dataset.a)}catch(error){err(error.message)}
});
document.addEventListener('input',e=>{
 const z=e.target;
 if(z.id==='t0')updateT0();
 else if($('inspector').contains(z)&&['name','details'].includes(z.id))editProp(z)
});
document.addEventListener('change',async e=>{
 const z=e.target;
 if(z.id==='fileInput'){
   const f=z.files[0];if(!f)return;
   try{if(f.size>600000)throw Error('模板文件过大。');let obj=JSON.parse(await f.text());S.calc(obj);loadDoc(obj)}catch(x){err('无法导入，请使用有效的流程 JSON。'+x.message)}return
 }
 if(!$('inspector').contains(z))return;
 if(z.id==='name'&&!z.value.trim()){z.value=curr().name;toast('名称不能为空，已保留原名称。');return}
 if(z.id!=='details'&&z.id!=='name'){
   const r=editProp(z);
   if(r===false)inspector()
 }
});
document.addEventListener('keydown',e=>{
 if(document.querySelector("dialog[open]"))return;
 if(e.key==='Escape'){hide();return}
 const row=e.target.closest('.node');
 if(row&&e.altKey&&['ArrowUp','ArrowDown'].includes(e.key)&&row.querySelector('.step-arrows')){
  e.preventDefault();shiftStep(row.dataset.key,e.key==='ArrowUp'?-1:1);return
 }
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'&&!['INPUT','TEXTAREA'].includes(e.target.tagName)){e.preventDefault();travel(!e.shiftKey)}
});
$('view').addEventListener('dragstart',e=>{
 const k=e.target.closest('.node,.flow-node');if(!k||!pc()||LabSync.snapshot().readOnly||tab==='list'&&!StepList.chain(d)){e.preventDefault();return}
 dragged=k.dataset.key;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',dragged)
});
$('view').addEventListener('dragover',e=>{
 if(!dragged)return;
 const k=e.target.closest('.node,.flow-node');if(!k||k.dataset.key===dragged)return;
 e.preventDefault();document.querySelectorAll('.drop').forEach(x=>x.classList.remove('drop'));k.classList.add('drop');
});
$('view').addEventListener('drop',e=>{
 if(!dragged)return;e.preventDefault();
 const k=e.target.closest('.node,.flow-node'),a=dragged;clearDrag();if(k)dropOn(a,k.dataset.key)
});
function clearDrag(){dragged='';document.querySelectorAll('.drop').forEach(x=>x.classList.remove('drop'))}
document.addEventListener('dragend',clearDrag);
function applyCloud(keys,initial=false){
 if(keys.includes('trial'))sim=read(RUN,null);
 if(keys.includes('draft')){
   d=read(KEY,S.base());ex=S.calc(d);historyStack=[];future=[];series='';pickMode=false;
   if(!curr())sel=ex.blocks[0]?.key||'';
 }
 if(initial)shell();
 if(keys.includes('draft')||keys.includes('guide'))render();
 if(initial){
  const url=new URL(location.href),key=url.searchParams.get('decision');
  if(url.searchParams.get('newFlow')==='1'){
   url.searchParams.delete('newFlow');history.replaceState(null,'',url);
   if(!key)return confirmBlank()
  }
  if(key){
   url.searchParams.delete('decision');history.replaceState(null,'',url);
   if(ex.pending.some(b=>b.key===key)&&!LabSync.snapshot().readOnly)FlowUI.command('resolve',key)
  }
 }
}
window.addEventListener('hashchange',()=>{
 const next=editorTab();
 if(next===tab||!ex)return;
 tab=next;showAlerts=false;showGantt=true;hide();render();
 if(!M.open)$('bar').querySelector('.switcher .on, [data-a="t0"]').focus({preventScroll:true});
});
LabSync.boot({defaults:{draft:d},load(){applyCloud(['draft','trial','templates'],true)},apply:applyCloud});


window.labClockDefaults=()=>({label:curr()?.name||'独立计时',seconds:(curr()?.len||0)*60});
