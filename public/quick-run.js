'use strict';
// Match only new checklist rows, never reclassify saved steps. The rule
// indexes follow Schedule.types. English words must match whole tokens.
const inferQuickKind=(()=>{
 const rules=[
  /准备|预备|备料|备样|配制|预处理|初始化|创建|新建|布置|预热|配置|\b(?:prep|prepare|preparation|set\s*up|initialize|create)\b/,
  /核对|检查|核查|核验|核实|确认|校验|校对|查验|比对|清点|自检|点检|\b(?:check|verify|inspect|confirm|verification|inspection)\b/,
  /操作|执行|启动|运行|处理|测量|测定|检测|取样|采样|称量|混合|清洗|转移|分析|\b(?:run|start|execute|process|measure|test|perform|operate)\b/,
  /登记|记录|录入|填写|填报|填表|填入|补录|打卡|采集数据|数据采集|\b(?:record|register|log|enter|data\s+entry)\b/,
  /复核|复查|复检|复审|复验|复算|复测|审核|审阅|审查|审批|复盘|(?:再次|二次|交叉|双人|重新)(?:核对|检查|确认)|\b(?:review|re-?check|double[ -]?check|audit|approve)\b/,
  /归档|存档|封存|备份|收尾|结项|结题|整理归档|导出|保存|\b(?:archive|backup|back\s+up|export|save|close[ -]?out)\b/
 ];
 // One capture per kind. Tokenize once, so "双人核对" does not also
 // match "核对", and "预处理" does not also match "处理".
 const actions=new RegExp(rules.map(rule=>'('+rule.source+')').join('|'),'g');
 const kindOf=hit=>hit.slice(1).findIndex(Boolean);
 return (name,fieldCount=0)=>{
  const text=name.normalize('NFKC').toLowerCase().replace(/_/g,' ')
   .replace(/(\p{Script=Han})\s+(?=\p{Script=Han})/gu,'$1').replace(/[\s。.!！]+$/,'');
  const hits=Array.from(text.matchAll(actions));
  if(!hits.length)return fieldCount?3:2;
  // Use the first action ("核对记录", "记录复核结果"), skipping time
  // qualifiers such as "归档前" when a main action is available.
  const main=hits.find(hit=>!/^(?:之?[前后]|完成后)/.test(text.slice(hit.index+hit[0].length)))||hits[0];
  const last=hits.at(-1);
  // In "测量记录" or "实验记录归档" the final verb describes the task.
  if(main!==last&&last.index+last[0].length===text.length&&
     (kindOf(main)===2||/^(?:记录|登记|record)$/.test(main[0]))&&
     !/(?:并|再|及|与|和|后|然后|and|then)\s*$/.test(text.slice(0,last.index)))return kindOf(last);
  return kindOf(main)
 }
})();

// Opening a prefilled field should show all projects. Only typing filters the
// list. Keep exact project identities, matching the server's trim-only storage.
function projectChoices(names,raw,filter){
 const value=raw.trim(),query=filter?value.toLowerCase():'';
 const items=names.filter(name=>name.toLowerCase().includes(query)).map(name=>({name}));
 if(query&&!names.includes(value))items.push({name:value,create:true});
 if(!query)items.push({name:'',create:true});
 return items
}

// /api/experiments already orders runs by latest activity. Assign identity
// before filtering, especially the index inside each run's template library.
function reuseSources(runs){
 const choices=new Map();
 let runCount=0,templateCount=0;
 for(const run of runs){
  if(run.deleted)continue;
  function add(key,title,template){
   const info=template===undefined?run:run.libraryInfo?.[template];
   const text=[title,run.name,run.project,run.record,run.id].join(' ').toLowerCase();
   choices.set(key,{key,title,run,template,info,text})
  }
  if(run.stepCount||run.record)add('run'+runCount++,run.name);
  run.library.forEach((title,index)=>add('tpl'+templateCount++,title,index))
 }
 function list(project,query){
  const term=query.trim().toLowerCase(),recent=[],templates=[];
  for(const entry of choices.values()){
   if(project&&entry.run.project!==project||term&&!entry.text.includes(term))continue;
   (entry.template===undefined?recent:templates).push(entry)
  }
  return {recent,templates}
 }
 return {choices,list}
}

// Compose the list locally. Only the Start button creates an experiment and
// its schedule, in a single request. Advanced graphs stay in the full editor.
function quickRunUI({dialog,showForm,mutate,options,colors,projects,now,wall}){
 const S=Schedule;
 const $=s=>dialog.querySelector(s);
 const wrappedName=input=>`<span class="qr-name"><span aria-hidden="true"></span>${input}</span>`;
 // Keep a native single-line editor and let the full name wrap while reading.
 function showName(editor){
  const label=editor.previousElementSibling;
  if(label.textContent!==editor.value)label.textContent=editor.value
 }
 const text=(key,title,value,max)=>`<label class="field">${title}<input name="${key}" maxlength="${max}" value="${safe(value)}"></label>`;
 const lead=[['0','开始时'],['15','提前 15 分钟'],['30','提前 30 分钟'],['60','提前 1 小时'],['off','不提醒']];
 const unit=[['1','分钟'],['60','小时'],['1440','天']];
 const kindOptions=options([['auto','自动'],...S.types.map((label,i)=>[String(i),label])],'auto');
 const alertValue=v=>v==='off'?[]:[Number(v)];
 const alerts=(v='0',inherit=false)=>options(inherit?[['default','跟随统一设置'],...lead]:lead,v);
 const tool=(action,title,label)=>`<button type="button" class="qr-tool" data-quick="${action}" title="${title}" aria-label="${title}">${label}</button>`;
 const number=(key,title,min,max,value)=>`<input data-prop="${key}" type="number" inputmode="numeric" min="${min}" max="${max}" step="1" aria-label="${title}" value="${value}" required>`;
 const measure=(key,title,min,value,u)=>`<label class="field">${title}<span class="qr-measure">${number(key,title,min,525600,value)}<select data-prop="${key}Unit" aria-label="${title}单位">${options(unit,u)}</select></span></label>`;
 function step(name=''){
  const row=document.createElement('article');
  row.className='qr-row';
  row.dataset.key=S.id();
  row.innerHTML=`<div class="swipe-row"><div class="qr-line">
    <span class="qr-grip" draggable="true" aria-hidden="true" title="拖动排序"></span>
    ${wrappedName(`<input data-prop="name" type="text" maxlength="50" placeholder="步骤名称" autocomplete="off" enterkeyhint="next" aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown" value="${safe(name)}">`)}
    <label class="qr-type"><select class="qr-kind" data-prop="kind" aria-describedby="qr-kind-hint">${kindOptions}</select>${icon('chevron')}</label>
    <button type="button" class="qr-summary" data-quick="expand" aria-expanded="false" aria-controls="qr-${row.dataset.key}">
     <span class="qr-slot"><span class="qr-clock"></span><span class="qr-duration"></span><span class="qr-count"></span></span>${icon('chevron')}
    </button>
   </div>
   <div class="swipe-actions" role="group" aria-label="步骤快捷操作" inert>
    <button type="button" class="swipe-action" data-quick-swipe="duplicate">${icon('copy')}复制</button>
    <button type="button" class="swipe-action" data-quick-swipe="remove">${icon('trash')}移除</button>
   </div></div>
   <div class="qr-props" id="qr-${row.dataset.key}" hidden>
    <div class="dash-pair">
      ${measure('offset','等待时间',0,0,'1')}${measure('len','持续时间',0,15,'1')}
    </div>
    <details class="qr-options">
     <summary>重复与提醒<span></span>${icon('chevron')}</summary>
     <div class="dash-pair">
      <label class="field">执行次数${number('count','执行次数',1,99,1)}</label>
      <label class="field">开始提醒<select data-prop="lead">${alerts('default',true)}</select></label>
      <div class="qr-repeat" hidden>${measure('gap','每轮开始间隔',1,1,'1440')}</div>
     </div>
    </details>
    <details class="qr-options qr-resource">
     <summary>到场与设备<span></span>${icon('chevron')}</summary>
     <div class="dash-pair">
      <label class="field">到场方式<select data-prop="presence">${options([['full','全程到场'],['edges','起止各 5 分钟'],['none','无需到场']],'full')}</select></label>
      <label class="field">时间约束<select data-prop="timing">${options([['flexible','允许顺延'],['clock','锁定其他轮次'],['strict','严格间隔']],'flexible')}</select></label>
     </div>
     <label class="field">独占设备（选填）<input data-prop="equipment" maxlength="40" placeholder="同名设备全程独占"></label>
    </details>
    <div class="qr-fields"></div>
    <button class="action" type="button" data-quick="field">${icon('plus')} 添加记录字段</button>
    <div class="qr-tools">
     ${tool('up','上移步骤','上移')}${tool('down','下移步骤','下移')}${tool('duplicate','复制步骤','复制')}${tool('remove','移除步骤','移除')}
    </div>
   </div>`;
  return row
 }
 function addField(row){
  const field=document.createElement('div');
  field.className='qr-field';
  field.dataset.key=S.id();
  field.innerHTML=`<input data-prop="label" aria-label="字段名称" maxlength="40" placeholder="字段名称" required>
    <select data-prop="type" aria-label="字段类型">${options([['number','数值'],['samples','多样品读数'],['text','文本'],['check','勾选'],['time','时间'],['memo','长文本']],'number')}</select>
    <input data-prop="unit" aria-label="字段单位" maxlength="16" placeholder="单位">
    <label class="qr-check"><input type="checkbox" data-prop="required">必填</label>
    ${tool('dropField','移除记录字段',icon('x'))}`;
  row.querySelector('.qr-fields').append(field);
  field.firstElementChild.focus()
 }
 const prop=(el,key)=>el.querySelector('[data-prop="'+key+'"]');
 const val=(el,key)=>prop(el,key).value.trim();
 const minutes=(el,key)=>Number(val(el,key))*Number(val(el,key+'Unit'));
 function definition(row,previous,plan,defaults){
  const reminder=val(row,'lead'),count=Number(val(row,'count'));
  const fields=Array.from(row.querySelectorAll('.qr-field'),el=>{
   const type=val(el,'type');
   return {id:el.dataset.key,label:val(el,'label'),type,required:prop(el,'required').checked,
    ...(type==='number'?{unit:val(el,'unit'),precision:null,min:null,max:null}:type==='samples'?{unit:val(el,'unit')}:{})}
  });
  const choice=val(row,'kind'),name=val(row,'name');
  return {key:row.dataset.key,kind:choice==='auto'?inferQuickKind(name,fields.length):Number(choice),name,details:'',
   ...(val(row,'equipment')?{equipment:val(row,'equipment')}:{}),
   ...(val(row,'presence')!=='full'?{presence:val(row,'presence')}:{}),
   ...(val(row,'timing')!=='flexible'?{timing:val(row,'timing')}:{}),
   mode:previous?'after':'relative',base:previous?.dataset.key||'',fixed:plan,
   offset:minutes(row,'offset'),len:minutes(row,'len'),count,gap:count>1?minutes(row,'gap'):1440,
   alerts:reminder==='default'?[...defaults]:alertValue(reminder),...(reminder==='default'?{}:{alertOverride:true}),recordFields:fields}
 }
 function expand(row,open,fold=false){
  if(open){
   const previous=row.parentElement.querySelector('.qr-props:not([hidden])');
   if(previous&&previous.parentElement!==row)expand(previous.parentElement,false,fold)
  }
  const panel=row.querySelector('.qr-props');
  panel.toggleAttribute('data-fold',fold);
  panel.inert=!open;
  panel.hidden=!open;
  row.querySelector('.qr-summary').setAttribute('aria-expanded',String(open))
 }
 function freshName(x,runs){
  const base=x.name.replace(/ · 第 \d+ 次$/,'').slice(0,46).toWellFormed().trim();
  const names=new Set(runs.map(r=>r.name));
  let i=2;
  while(names.has(base+' · 第 '+i+' 次'))i++;
  return base+' · 第 '+i+' 次'
 }
 function projectField(value){
  return `<div class="field qr-project">
    <label for="qr-project">所属项目</label>
    <div class="qr-project-input">
     <input id="qr-project" name="project" role="combobox" aria-expanded="false" aria-autocomplete="list" aria-controls="qr-projects"
      placeholder="选择或输入新项目名" autocomplete="off" enterkeyhint="done" value="${safe(value)}" required maxlength="40">
     <button type="button" aria-label="展开项目列表" aria-controls="qr-projects" aria-expanded="false" tabindex="-1">${icon('downArrow')}</button>
    </div>
    <div role="listbox" aria-label="项目列表" id="qr-projects" hidden></div>
   </div>`
 }
 function bindProject(){
  const input=$('#qr-project'),root=input.closest('.qr-project'),form=input.form;
  const toggle=root.querySelector('button'),list=$('#qr-projects');
  const names=projects();
  let items=[],active=-1,choosing=false;
  function expanded(open){
   active=-1;
   input.removeAttribute('aria-activedescendant');
   input.setAttribute('aria-expanded',String(open));
   toggle.setAttribute('aria-expanded',String(open));
   toggle.setAttribute('aria-label',open?'收起项目列表':'展开项目列表');
   list.hidden=!open
  }
  function show(filter=false){
   items=projectChoices(names,input.value,filter);
   const current=input.value.trim();
   list.innerHTML=items.map(({name,create},i)=>{
    const selected=!create&&name===current;
    const label=create?(name?'新建「'+name+'」':'输入新项目名'):name;
    return `<div role="option" id="qr-project-${i}" data-index="${i}" aria-selected="${selected}"${create?' class="qr-new-project"':''}${create&&!name?' data-prompt':''}>
     ${create?icon('plus'):''}<span>${safe(label)}</span>${selected?icon('tick'):''}</div>`
   }).join('');
   const opening=list.hidden;
   expanded(true);list.scrollTop=0;
   if(opening){
    const footer=form.querySelector('.form-actions');
    const bottom=getComputedStyle(footer).position==='sticky'?footer.getBoundingClientRect().top:dialog.getBoundingClientRect().bottom;
    const overflow=list.getBoundingClientRect().bottom+8-bottom;
    if(overflow>0)dialog.scrollTop+=overflow
   }
  }
  function choose(name){
   expanded(false);
   if(!name)input.focus({preventScroll:true});
   if(input.value!==name){
    input.value=name;
    choosing=true;
    input.dispatchEvent(new Event('input',{bubbles:true}));
    choosing=false;
    input.dispatchEvent(new Event('change',{bubbles:true}))
   }
  }
  input.addEventListener('focus',()=>{
   if(input.value===input.defaultValue||names.includes(input.value))input.select()
  });
  input.addEventListener('click',()=>{
   if(list.hidden){show();input.select()}
  });
  input.addEventListener('input',()=>{
   input.setCustomValidity(input.value&&!input.value.trim()?'请填写所属项目。':'');
   if(!choosing)show(true)
  });
  input.addEventListener('change',()=>{input.value=input.value.trim()});
  toggle.addEventListener('mousedown',e=>e.preventDefault());
  toggle.addEventListener('click',()=>{
   if(!list.hidden)return expanded(false);
   // The arrow lets touch users choose without opening the software keyboard.
   if(globalThis.matchMedia?.('(pointer:coarse)').matches)toggle.focus({preventScroll:true});
   else{input.focus({preventScroll:true});input.select()}
   show()
  });
  // Keep keyboard focus on the combobox, including during touch scrolling.
  list.addEventListener('mousedown',e=>e.preventDefault());
  list.addEventListener('click',e=>{
   const el=e.target.closest('[role=option]');
   if(el)choose(items[el.dataset.index].name)
  });
  root.addEventListener('keydown',e=>{
   if(e.isComposing||e.keyCode===229||e.ctrlKey||e.metaKey)return;
   if(e.key==='Escape'&&!list.hidden){
    e.preventDefault();e.stopPropagation();expanded(false)
   }else if(e.key==='Enter'&&!list.hidden){
    e.preventDefault();choose(items[active]?.name??input.value.trim())
   }else if(e.key==='ArrowDown'||e.key==='ArrowUp'){
    e.preventDefault();
    input.focus({preventScroll:true});
    if(list.hidden)show();
    const down=e.key==='ArrowDown';
    if(active>=0)list.children[active].classList.remove('is-active');
    active=active<0?(down?0:items.length-1):(active+(down?1:-1)+items.length)%items.length;
    const el=list.children[active];
    input.setAttribute('aria-activedescendant',el.id);
    el.classList.add('is-active');el.scrollIntoView({block:'nearest'})
   }
  });
  root.addEventListener('focusout',e=>{if(!root.contains(e.relatedTarget))expanded(false)});
  form.addEventListener('pointerdown',e=>{if(!list.hidden&&!root.contains(e.target))expanded(false)});
  form.addEventListener('submit',()=>expanded(false))
 }
 function meta(x,count){
  const color=x?.color||colors[count%colors.length];
  const palette=colors.includes(color)?colors:[...colors,color];
  return `<div class="dash-pair">${text('assignee','负责人',x?.assignee??labAccount.username,32)}${text('tag','标签',x?.tag||'',32)}</div>
   <div class="row colors" role="group" aria-label="实验颜色"><span>实验颜色</span>${palette.map((c,i)=>`<label class="swatch" style="--run:${c}"><input type="radio" name="color" value="${c}" aria-label="${['蓝色','紫色','橙色','玫红','青色','松绿'][i]||'原实验颜色'}" ${c===color?'checked':''}><span></span></label>`).join('')}</div>`
 }
 function title(name,quick=false){
  const input=`<input name="name" maxlength="60" value="${safe(name)}" required placeholder="例如批次复核" autocomplete="off">`;
  return `<label class="field">实验名称${quick?wrappedName(input):input}</label>`
 }
 function edit(x){
  showForm('编辑实验',title(x.name)+projectField(x.project)+meta(x,0),data=>mutate({...data,action:'edit',id:x.id,version:x.version},'实验已更新'));
  bindProject()
 }
 let snapshot,initial;
 const dirty=()=>dialog.open&&!!$('#qr-list')&&snapshot()!==initial;
 function canClose(){return !dirty()||confirm('放弃尚未创建的实验和步骤？')}
 dialog.addEventListener('cancel',e=>{
  const dismiss=$('.qr-project-input button[aria-expanded=true]');
  if(dismiss){e.preventDefault();dismiss.click()}
  else if($('#qr-source:not([hidden])')){e.preventDefault();$('.qr-use').click()}
  else if(!canClose())e.preventDefault()
 });
 addEventListener('beforeunload',e=>{if(dirty()){e.preventDefault();e.returnValue=true}});
 function create(runs,project,again){
  let sources;
  const displayName=experimentNames(runs);
  function nameOf(run){
   // The generated batch code already carries the short ID. Retain full IDs
   // for prefix collisions and custom batch labels.
   const name=displayName(run),short=run.id.slice(0,8);
   return run.record==='EXP-'+short.toUpperCase()&&name===run.name+' · '+short?run.name:name
  }
  const picker=again?'':`<div class="between qr-pick"><h3>实验步骤</h3>
    <button type="button" class="qr-use" aria-expanded="false" aria-controls="qr-source"><span>复用流程</span>${icon('chevron')}</button>
   </div>
   <section id="qr-source" aria-label="复用实验或模板" hidden>
    <div class="qr-search">
     <div class="segments" role="group" aria-label="流程来源范围">
      <button type="button" class="segment" data-scope="project">本项目</button>
      <button type="button" class="segment" data-scope="all">全部来源</button>
     </div>
     <input type="search" id="qr-find" placeholder="搜索实验、批次或模板" aria-label="搜索实验、批次或模板" autocomplete="off" enterkeyhint="search">
    </div>
    <div id="qr-matches"></div>
    <div class="qr-alternatives">
     <button type="button" class="action" value="">手动添加</button>
     <button type="button" class="action" value="guide">仅使用内置批次引导</button>
    </div>
   </section>`;
  showForm(again?'再做一次':'新建实验',`
    ${title(again?freshName(again,runs):'',true)}
    ${projectField(again?.project||project||'默认项目')}
    ${picker}
    <div class="qr-source-info" hidden></div>
    <div id="qr-manual">
     <span id="qr-kind-hint" hidden>按步骤名称自动分类。未匹配时，有记录字段归为登记，否则归为操作。手动选择后保持不变，可选回自动。</span>
     <div id="qr-list"></div>
     <div class="between" id="qr-removed" hidden><small role="status">已移除步骤</small><button type="button" class="action" data-quick="undo">撤销移除</button></div>
     <div class="between qr-add"><button class="action" type="button" data-quick="add">${icon('plus')} 添加步骤</button><small class="sub"><span>回车添加 · Alt + ↑↓ 排序 · </span>可粘贴多行</small></div>
    </div>
    <div class="qr-settings">
     <details class="qr-plan" name="qr-settings">
      <summary>${icon('clock')}<b>开始时间</b><span></span>${icon('chevron')}</summary>
      <div class="qr-time">
       <label class="field">北京时间<input type="datetime-local" name="plan" aria-label="开始时间 · 北京时间" required value="${wall(now())}" min="2020-01-01T00:00" max="2099-12-31T23:59"></label>
       <label class="field">统一提醒<select id="qr-remind">${alerts()}</select></label>
      </div>
     </details>
     <div id="plan-picker"></div>
     <details class="run-extras" name="qr-settings">
      <summary>${icon('more')}<b>更多设置</b><span></span>${icon('chevron')}</summary>
      <div class="stack">${meta(again,runs.length)}
       <label class="qr-check"><input type="checkbox" id="qr-guide">同时启用内置批次日程</label>
      </div>
     </details>
    </div>`,
    submit,'开始实验','<div id="qr-estimate" role="status"></div>');
  const form=$('form'),list=$('#qr-list'),source=$('#qr-source'),manual=$('#qr-manual'),plan=$('[name=plan]');
  const info=$('.qr-source-info'),button=$('[type=submit]'),message=$('#run-error'),estimate=$('#qr-estimate');
  const heading=$('[name=name]'),guide=$('#qr-guide'),remind=$('#qr-remind');
  bindProject();
  heading.enterKeyHint='next';
  // Keep validation beside the action even when its field is far up the list.
  estimate.before(message);
  const rows=()=>Array.from(list.children);
  let original,template,dragged,removed,lastAutoName=heading.value;
  const undo=$('#qr-removed');
  const untouched=row=>!val(row,'name')&&!row.querySelector('.qr-field')&&
   Array.from(row.querySelectorAll('[data-prop]')).every(el=>el.tagName==='SELECT'?el.selectedOptions[0]?.defaultSelected:el.value===el.defaultValue);
  // Enter can leave an empty line after the last step. Ignore only unconfigured trailing lines.
  function steps(){
   const all=rows();
   while(all.length&&untouched(all.at(-1)))all.pop();
   return all
  }
  form.noValidate=true;
  list.append(step());
  const planning=planPicker({form,plan,compose,estimate,refresh(keep){clearError();preview(keep)}});
  function appointmentChoices(detail){
   const entries=detail?.appointments||[];
   if(!entries.length)return '';
   const one=entries.length===1;
   return `<label class="qr-check"><input type="checkbox" id="qr-shift" checked>随起点平移${one?'「'+safe(entries[0].name)+'」':entries.length+' 个固定预约'}</label>
    ${one?'<small id="qr-fixed-time"></small>':`<details class="qr-history"><summary>逐项选择</summary>
    ${entries.map(a=>`<label class="qr-check"><input type="checkbox" data-appointment="${safe(a.key)}" checked>
      <span>${safe(a.name)}<br><small></small></span></label>`).join('')}</details>`}`
  }
  const appointments=()=>Array.from(info.querySelectorAll('[data-appointment]'));
  function updateFixed(){
   const detail=original||template?.info,master=$('#qr-shift');
   if(!master)return;
   const delta=S.fixed(plan.value)?S.minute(plan.value)-S.minute(detail.t0):null;
   const list=appointments();
   for(const [index,a] of detail.appointments.entries()){
    const checkbox=list[index]||master;
    const old=a.fixed.replace('T',' ');
    const result=delta===null?'待选择起点':S.time(S.minute(a.fixed)+delta).replace('T',' ');
    (list.length?checkbox.parentElement.querySelector('small'):$('#qr-fixed-time')).textContent=
      checkbox.checked?old+' → '+result:'保留 '+old
   }
  }
  info.addEventListener('input',e=>{
   const master=$('#qr-shift'),list=appointments();
   if(e.target===master)list.forEach(box=>box.checked=master.checked);
   if(e.target.matches('[data-appointment]')){
    master.checked=list.every(box=>box.checked);
    master.indeterminate=!master.checked&&list.some(box=>box.checked)
   }
  });
  function preview(keepChoice=false){
   updateFixed();
   showName(heading);
   if(keepChoice!==true)planning.update();
   const all=rows(),used=steps();
   const date=plan.value.replace('T',' ');
   const when=date.startsWith(wall(now()).slice(0,4))?date.slice(5):date;
   const reminder=remind.selectedOptions[0].text+(remind.value==='off'?'':'提醒');
   $('.qr-plan summary span').textContent=(when||'请选择时间')+(manual.hidden?'':' · '+reminder);
   $('.run-extras summary span').textContent=[$('[name=assignee]').value.trim(),$('[name=tag]').value.trim()].filter(Boolean).join(' · ');
   if(manual.hidden){
    button.textContent='开始实验';
    estimate.hidden=false;
    estimate.classList.remove('amber');
    estimate.textContent=when?'开始于 '+when:'请选择开始时间';
    return
   }
   let start=S.fixed(plan.value)?S.minute(plan.value):NaN,rounds=0,overlap=false;
   all.forEach((row,i)=>{
    const name=val(row,'name');
    showName(prop(row,'name'));
    row.classList.toggle('qr-long',name.length>5);
    const count=Number(val(row,'count')),len=minutes(row,'len'),gap=minutes(row,'gap');
    const summary=row.querySelector('.qr-summary');
    row.querySelector('.qr-grip').textContent=i+1;
    prop(row,'name').setAttribute('aria-label','步骤 '+(i+1)+' 名称');
    prop(row,'offset').closest('label').firstChild.textContent=i?'上一步结束后等待':'实验开始后等待';
    row.querySelector('[data-quick=up]').hidden=i===0;
    row.querySelector('[data-quick=down]').hidden=i===all.length-1;
    const lead=prop(row,'lead');
    row.querySelector('.qr-options summary span').textContent=[count>1?count+' 次':'',lead.value==='default'?'':lead.selectedOptions[0].text].filter(Boolean).join(' · ');
    row.querySelector('.qr-resource summary span').textContent=[
     val(row,'presence')==='full'?'':prop(row,'presence').selectedOptions[0].text,
     val(row,'timing')==='flexible'?'':prop(row,'timing').selectedOptions[0].text,
     val(row,'equipment')].filter(Boolean).join(' · ');
    row.querySelector('.qr-repeat').hidden=count<=1;
    prop(row,'gap').disabled=count<=1;
    const fields=row.querySelectorAll('.qr-field').length;
    const types=row.querySelectorAll('[data-prop=type]');
    const samples=Array.from(types).find(t=>t.value==='samples');
    for(const t of types)t.querySelector('option[value=samples]').disabled=!!samples&&samples!==t;
    const kind=prop(row,'kind'),autoLabel=name||fields?'自动 · '+S.types[inferQuickKind(name,fields)]:'自动';
    kind.setAttribute('aria-label','步骤 '+(i+1)+' 类型');
    // Update the automatic option only. The current selection belongs to this row.
    if(kind.options[0].text!==autoLabel)kind.options[0].text=autoLabel;
    const addFieldButton=row.querySelector('[data-quick=field]');
    addFieldButton.disabled=fields>=20;
    addFieldButton.lastChild.textContent=fields>=20?' 已达 20 个字段':' 添加记录字段';
    start+=minutes(row,'offset');
    const ok=Number.isFinite(start)&&start>0&&start<70000000;
    const time=ok?S.time(start):'';
    const clock=time?time.slice(time.slice(0,10)===plan.value.slice(0,10)?11:5).replace('T',' '):'待设置';
    const duration=val(row,'len')+' '+prop(row,'lenUnit').selectedOptions[0].text;
    const extra=[count>1?'× '+count:'',fields?fields+' 字段':''].filter(Boolean).join(' · ');
    summary.querySelector('.qr-clock').textContent=clock;
    summary.querySelector('.qr-duration').textContent=duration;
    summary.querySelector('.qr-count').textContent=extra;
    summary.setAttribute('aria-label',`步骤 ${i+1} 设置，${clock} 开始，持续 ${duration}${extra?'，'+extra:''}`);
    if(name)rounds+=count;
    if(count>1&&len>gap)overlap=true;
    if(i<used.length)start+=len+(count>1?(count-1)*gap:0)
   });
   const empty=!used.length;
   button.textContent=empty?'创建空白流程':'开始实验';
   estimate.hidden=false;
   const validEnd=Number.isFinite(start)&&start>0&&start<70000000;
   const end=validEnd?S.time(start):'';
   const finish=end.slice(0,10)===plan.value.slice(0,10)?end.slice(11):end.slice(5).replace('T',' ');
   estimate.textContent=(empty?'步骤可稍后添加':rounds>500?'日程超过 500 项，请减少轮次':rounds+' 项日程'+(validEnd?' · 预计 '+finish+' 结束':''))+
    (guide.checked?' · 含批次引导':'')+(overlap?' · 轮次有重叠':'');
   estimate.classList.toggle('amber',overlap||rounds>500)
  }
  let sourceKey='';
  function identity(run){
   return [run.project,run.record].filter(Boolean).join(' · ')
  }
  function bindSources(){
   const toggle=$('.qr-use'),target=$('#qr-project'),search=$('#qr-find'),matches=$('#qr-matches');
   const scope=source.querySelector('.segments');
   let all;
   function draw(){
    const project=target.value.trim();
    const {recent,templates}=sources.list(all?'':project,search.value);
    function group(label,items){
     if(!items.length)return '';
     return `<div role="group" aria-label="${label}"><h4>${label}</h4>${items.map(item=>{
      const {key,title,run,template,info}=item;
      const name=template===undefined?nameOf(run):title;
      const meta=[identity(run),template===undefined?'':nameOf(run),info?.stepCount?info.stepCount+' 步':''].filter(Boolean).join(' · ');
      return `<button type="button" value="${key}" aria-pressed="${key===sourceKey}">
       <span>${safe(name)}<small>${safe(meta)}</small></span>${key===sourceKey?icon('tick'):''}</button>`
     }).join('')}</div>`
    }
    // Leave templates near the top even with a long history.
    const top=templates.length?2:recent.length;
    matches.innerHTML=group('最近实验',recent.slice(0,top))+group('已保存的模板',templates)+group('更多实验',recent.slice(top))||
     (sources.choices.size?`<p class="sub" role="status">${search.value.trim()?'没有匹配的流程':'本项目暂无可复用的流程'}</p>`:'');
    matches.scrollTop=0;
    for(const b of scope.querySelectorAll('button'))b.setAttribute('aria-pressed',String((b.dataset.scope==='all')===all))
   }
   function reset(){
    sources??=reuseSources(runs);
    const current=target.value.trim();
    const items=Array.from(sources.choices.values());
    $('.qr-search').hidden=!items.length;
    // With no target yet, make all existing sources available in one tap.
    all=!current||!project&&current===target.defaultValue&&!items.some(item=>item.run.project===current);
    scope.hidden=!current||!items.some(item=>item.run.project!==current);
    search.value='';
    $('.qr-alternatives [value=""]').hidden=!sourceKey;
    $('.qr-alternatives [value="guide"]').hidden=sourceKey==='guide';
    draw()
   }
   function close(){
    source.hidden=true;
    toggle.setAttribute('aria-expanded','false')
   }
   toggle.onclick=()=>{
    if(!source.hidden){close();toggle.focus();return}
    reset();
    source.hidden=false;
    toggle.setAttribute('aria-expanded','true');
    if(!search.closest('[hidden]')&&matchMedia('(pointer:fine)').matches)search.focus({preventScroll:true});
    source.scrollIntoView({block:'nearest'})
   };
   target.addEventListener('input',close);
   search.oninput=draw;
   source.onclick=e=>{
    const b=e.target.closest('button');
    if(!b)return;
    if(b.dataset.scope){
     const prior=scope.querySelector('[aria-pressed=true]');
     all=b.dataset.scope==='all';draw();
     if(b!==prior)LabMotion.segment(prior,b);
     return
    }
    close();
    if(sourceKey!==b.value){sourceKey=b.value;clearError();choose()}
    toggle.focus()
   };
   source.onkeydown=e=>{
    if(e.isComposing||e.keyCode===229)return;
    if(e.key==='Escape'){
     e.preventDefault();e.stopPropagation();close();toggle.focus()
    }else if(e.target===search&&(e.key==='Enter'||e.key==='ArrowDown')){
     e.preventDefault();
     const buttons=matches.querySelectorAll('button');
     if(e.key==='Enter'&&buttons.length===1)buttons[0].click();
     else buttons[0]?.focus()
    }
   }
  }
  function choose(){
   const selected=sources?.choices.get(sourceKey);
   original=again||(selected?.template===undefined?selected?.run:null);
   template=selected?.template!==undefined?selected:null;
   const guideOnly=sourceKey==='guide',reuse=!!(original||template||guideOnly);
   if(!again&&(heading.value===lastAutoName||!heading.value)){
    heading.value=lastAutoName=original?freshName(original,runs):''
   }
   const detail=original||template?.info;
   manual.hidden=reuse;info.hidden=!reuse;
   if(source)$('.qr-use span').textContent=reuse?'更换流程':'复用流程';
   guide.closest('label').hidden=!!original||guideOnly;
   remind.closest('label').hidden=reuse;
   $('.qr-time').classList.toggle('single',reuse);
   if(!reuse){info.replaceChildren();preview();return}
   const origin=original||template?.run;
   const summary=[detail?.stepCount?detail.stepCount+' 步':'',detail?.fieldCount?detail.fieldCount+' 个记录字段':'',
    detail?.stepCount?'提醒设置':'',original?'分组':'',original?.hasSamples?'样品清单（如有）':'',
    original&&!original.customOnly?'批次引导':'',original?.stepCount?'图表配置（如有）':''].filter(Boolean);
   info.innerHTML=guideOnly?'<b>批次引导</b><p>从文档核对开始，默认次日启动批次。</p>':
    `<b>${safe(original?nameOf(original):template.title)}</b>
     <small>来自 ${safe(identity(origin))}${template?' · '+safe(nameOf(origin)):''}</small>
     ${summary.length?'<p>'+summary.join(' · ')+'</p>':''}
     ${original?.timing?.reusable?`<label class="qr-check"><input type="checkbox" id="qr-actual">参考实际耗时 · ${original.timing.reusable} 步</label>
      <details class="qr-history"><summary>查看耗时中位数</summary>
       ${original.timing.steps.filter(t=>t.reusable).map(t=>`<p>${safe(t.title)} · ${t.planned} → ${t.median} 分钟（${t.count} 轮）</p>`).join('')}
      </details>`:''}
     ${appointmentChoices(detail)}`;
   preview()
  }
  function clearError(){
   message.textContent='';
   const field=form.querySelector('[aria-errormessage="run-error"]');
   field?.removeAttribute('aria-invalid');field?.removeAttribute('aria-errormessage')
  }
  function fail(reason,el){
   clearError();
   message.textContent=reason;
   if(el){
    el.setAttribute('aria-invalid','true');
    el.setAttribute('aria-errormessage','run-error')
   }
   const row=el?.closest('.qr-row');
   if(row&&el.closest('.qr-props'))expand(row,true);
   if(el?.closest('details'))el.closest('details').open=true;
   el?.focus({preventScroll:true});el?.scrollIntoView({block:'nearest'})
  }
  function add(after,names=['']){
   if(list.children.length+names.length>80)return fail('每份流程最多 80 步。');
   const opened=list.querySelector('.qr-props:not([hidden])');
   if(opened)expand(opened.parentElement,false);
   const added=names.map(step);
   after.after(...added);preview();prop(added.at(-1),'name').focus();
   if(added.length===1)LabMotion.enter(added[0])
  }
  function move(row,target,editor){
   if(!target||target===row)return;
   // Reinserting an open panel would otherwise replay its entry transition.
   row.querySelector('.qr-props').removeAttribute('data-fold');
   const finishMove=LabMotion.beforeMove(list,'.qr-row');
   // As in the list editor, preserve the start time and gaps between positions.
   const offsets=rows().map(r=>[val(r,'offset'),val(r,'offsetUnit')]);
   if(rows().indexOf(row)<rows().indexOf(target))target.after(row);else target.before(row);
   rows().forEach((r,i)=>{prop(r,'offset').value=offsets[i][0];prop(r,'offsetUnit').value=offsets[i][1]});
   preview();(editor||row.querySelector('.qr-summary')).focus();finishMove()
  }
  form.addEventListener('click',e=>{
   const el=e.target.closest('[data-quick],[data-quick-swipe]');if(!el)return;
   const row=el.closest('.qr-row');
   switch(el.dataset.quick||el.dataset.quickSwipe){
    case 'expand':expand(row,row.querySelector('.qr-props').hidden,true);break;
    case 'add':return add(list.lastElementChild);
    case 'field':addField(row);break;
    case 'dropField':el.closest('.qr-field').remove();break;
    case 'remove':{
     const next=row.nextElementSibling||row.previousElementSibling;
     if(!untouched(row)){
      removed={row,index:rows().indexOf(row)};undo.hidden=false
     }
     expand(row,false);
     if(next)row.remove();else row.replaceWith(step());
     prop(next||list.firstElementChild,'name').focus();break
    }
    case 'undo':{
     if(!removed)break;
     if(list.children.length===1&&untouched(list.firstElementChild))list.replaceChildren();
     if(list.children.length>=80)return fail('每份流程最多 80 步。');
     list.insertBefore(removed.row,list.children[removed.index]||null);
     prop(removed.row,'name').focus();LabMotion.enter(removed.row);removed=null;undo.hidden=true;break
    }
    case 'up':return move(row,row.previousElementSibling);
    case 'down':return move(row,row.nextElementSibling);
    case 'duplicate':{
     if(list.children.length>=80)return fail('每份流程最多 80 步。');
     const copy=step();
     for(const _ of row.querySelectorAll('.qr-field'))addField(copy);
     const inputs=row.querySelectorAll('[data-prop]');
     copy.querySelectorAll('[data-prop]').forEach((to,i)=>{
      to.value=inputs[i].value;to.checked=inputs[i].checked;to.hidden=inputs[i].hidden
     });
     for(const f of copy.querySelectorAll('.qr-field'))if(val(f,'type')==='samples')prop(f,'label').placeholder='指标名称';
     expand(row,false);row.after(copy);prop(copy,'name').select();LabMotion.enter(copy);break
    }
   }
   clearError();preview()
  });
  list.addEventListener('keydown',e=>{
   if(e.isComposing||e.keyCode===229||!e.target.matches('input'))return;
   if(e.altKey&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&e.target.dataset.prop==='name'&&['ArrowUp','ArrowDown'].includes(e.key)){
    e.preventDefault();
    const row=e.target.closest('.qr-row');
    return move(row,e.key==='ArrowUp'?row.previousElementSibling:row.nextElementSibling,e.target)
   }
   if(e.key!=='Enter')return;
   e.preventDefault();
   if(e.target.dataset.prop==='name'&&e.target.value.trim())add(e.target.closest('.qr-row'))
  });
  list.addEventListener('paste',e=>{
   if(e.target.dataset.prop!=='name')return;
   const input=e.clipboardData?.getData('text/plain');
   if(!input||!/[\n\r]/.test(input))return;
   e.preventDefault();
   const names=input.split(/[\r\n]+/).map(s=>s.trim()).filter(Boolean);
   if(!names.length)return;
   if(names.some(n=>n.length>50))return fail('请将每个步骤名称控制在 50 字以内。',e.target);
   const row=e.target.closest('.qr-row');
   if(list.children.length+names.length-1>80)return fail('每份流程最多 80 步。');
   if(e.target.value.trim()&&!confirm('用粘贴的步骤替换当前名称，并插入后续步骤？'))return;
   e.target.value=names.shift();
   if(names.length)add(row,names);else preview()
  });
  list.addEventListener('dragstart',e=>{dragged=e.target.closest('.qr-grip')?.closest('.qr-row');if(dragged)e.dataTransfer.setData('text/plain',dragged.dataset.key)});
  list.addEventListener('dragover',e=>{if(dragged&&e.target.closest('.qr-row'))e.preventDefault()});
  list.addEventListener('drop',e=>{if(dragged){e.preventDefault();move(dragged,e.target.closest('.qr-row'));dragged=null}});
  list.addEventListener('dragend',()=>{dragged=null});
  form.addEventListener('input',e=>{
   if(source?.contains(e.target))return;
   clearError();
   // Project changes only invalidate scheduling, not the contents of each step.
   if(e.target.id==='qr-project')return planning.update();
   if(e.target.dataset.prop==='type'){
    const field=e.target.closest('.qr-field');
    prop(field,'unit').hidden=!['number','samples'].includes(e.target.value);
    prop(field,'label').placeholder=e.target.value==='samples'?'指标名称':'字段名称'
   }
   preview()
  });
  if(source)bindSources();
  form.addEventListener('keydown',e=>{
   if(e.key!=='Enter'||e.isComposing||e.keyCode===229||e.target!==heading)return;
   e.preventDefault();
   if(manual.hidden)plan.closest('details').open=true;
   (manual.hidden?plan:prop(list.firstElementChild,'name')).focus()
  });
  function compose(data,previewError){
   const reject=previewError||fail;
   const invalid=Array.from(form.querySelectorAll('input,select')).find(el=>!(manual.hidden&&manual.contains(el))&&!el.closest('#plan-picker')&&!(previewError&&el===heading)&&!el.checkValidity());
   if(invalid){
    const label={name:'实验名称',project:'所属项目'}[invalid.name]||invalid.getAttribute('aria-label')||invalid.placeholder;
    const message=invalid.validity.customError?invalid.validationMessage:invalid.validity.valueMissing?'请填写'+(label||'必填项')+'。':
     invalid.type==='number'?'请将'+label+'设为 '+invalid.min+' 至 '+invalid.max+' 的整数。':'请检查时间或填写内容。';
    return reject(message,invalid)
   }
   if(!data.name.trim())return reject('请填写实验名称。',heading);
   if(!data.project.trim())return reject('请填写所属项目。',$('[name=project]'));
   const body={...data,action:'create'};
   if(original){
    Object.assign(body,{again:true,source:original.id,sourceVersion:original.draftVersion,sourceGuideVersion:original.docsVersion,shiftFixed:!!$('#qr-shift')?.checked})
    if($('#qr-actual')?.checked)Object.assign(body,{useActual:true,historyVersion:original.historyVersion})
   }else if(template){
    Object.assign(body,{source:template.run.id,sourceVersion:template.run.libraryVersion,template:template.template,
     shiftFixed:!!$('#qr-shift')?.checked,customOnly:!guide.checked})
   }else if(!manual.hidden){
    const defaults=alertValue(remind.value),all=steps(),nodes=[];
    for(const [i,row] of all.entries()){
     const node=definition(row,all[i-1],data.plan,defaults);
     if(!node.name)return reject('请填写第 '+(i+1)+' 步的名称，或移除空白步骤。',prop(row,'name'));
     try{S.checkFields(node.recordFields)}catch(e){return reject(e.message,row.querySelector('[data-prop=label]'))}
     nodes.push(node)
    }
    try{S.calc({title:'预览',id:'preview',revision:1,t0:data.plan,nodes,defaultAlerts:defaults})}catch(e){return reject(e.message)}
    body.workflow={nodes,defaultAlerts:defaults};body.customOnly=!guide.checked
   }
   if($('#qr-shift')?.indeterminate)
    body.shiftKeys=appointments().filter(box=>box.checked).map(box=>box.dataset.appointment);
   return body
  }
  async function submit(data){
   const deadline=$('#plan-end');
   if(!deadline.checkValidity()){
    planning.revealDeadline();return fail('请检查最晚完成时间。',deadline)
   }
   const body=compose(data);
   if(!body)return;
   if(deadline.value)body.deadline=deadline.value;
   body.checkConflicts=true;
   const token=planning.confirmation(),sent=snapshot();
   if(token)body.confirmConflicts=token;
   const count=original?.stepCount??template?.info?.stepCount??body.workflow?.nodes.length;
   const customOnly=original?.customOnly??body.customOnly;
   await mutate(body,'实验已创建',count?'execute':customOnly?'editor':'guide',result=>{
    if(result.field!=='deadline'&&result.field!=='conflicts')return false;
    if(!form.isConnected||!dialog.open)return true;
    if(snapshot()!==sent){fail('内容已修改，请重新提交。');return true}
    if(result.field==='conflicts'){
     clearError();button.textContent='重试创建';planning.revealConflicts(result);return true
    }
    planning.revealDeadline();fail(result.error,deadline);return true
   })
  }
  choose();
  snapshot=()=>JSON.stringify([sourceKey,...Array.from(form.querySelectorAll('input:not(#qr-find),select'),el=>el.type==='checkbox'||el.type==='radio'?el.checked:el.value)]);
  initial=snapshot();
  if(!again)heading.focus({preventScroll:true})
 }
 return {create,edit,canClose}
}
