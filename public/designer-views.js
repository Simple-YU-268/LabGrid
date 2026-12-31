'use strict';
// Pure presentation of a draft, except DOM replacement of the inspector.
function designerViews({S,$,btnMain,btn,iconBtn,findB,span,relative,fmt,kindImage,lead,badge,curr,notice,options,qty,field,dt},{d,ex,sel,showGantt,showAlerts}){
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
 const toolbar=`<div class="agenda"><div class="between draft-source"><strong>流程日程</strong><a class="action" href="/#calendar">查看统一日历</a></div><div class="between"><div class="row">${btn('gantt','甘特图','','chip '+(gantt?'selected':''))+btn('events','全部日程 '+ex.list.length,'','chip '+(showAlerts||gantt?'':'selected'))+btn('alarms','提醒 '+ex.alerts.length,'','chip '+(showAlerts?'selected':''))}</div><div class="row">${btn('ics','导出草稿日历','down','action')}</div></div>`;
 if(gantt)return toolbar+'<div id="gantt"></div></div>';
 return toolbar+`<div class="sub top8">${showAlerts?'相同时间的提醒按任务分别列出。':'点击日程可修改对应步骤。'}</div>
 ${set.length?set.map(({x,t,detail})=>{const date=S.time(t).slice(0,10),newDay=date!==day;day=date;return `${newDay?`<h3 class="dayHead">${date.replaceAll('-','/')}　周${'日一二三四五六'[new Date(date+'T00:00:00Z').getUTCDay()]}</h3>`:''}<button type="button" class="entry ${sel===x.key?'curr':''}" data-a="open:${x.key}"><span class="eventTime">${S.time(t).slice(-5)}</span>${kindImage(x.kind)}<span class="grow"><b>${safe(x.title)}</b><span class="desc">${detail}</span></span>${ex.overlap.has(x.uid)&&!showAlerts?badge('重叠','warm'):''}</button>`}).join(''):'<div class="empty">暂无记录</div>'}</div>`
}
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
return {design,agenda,summary,bases,dependencyFields,inspector};
}
