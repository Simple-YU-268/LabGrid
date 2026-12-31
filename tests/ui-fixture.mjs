// Render the actual shell, styles and dashboard code against a synthetic workspace.
// Only local resources are embedded. No account, session or server is needed.
import {readFileSync} from 'node:fs';
const read=path=>readFileSync(new URL('../public/'+path,import.meta.url),'utf8');
export function fixturePage(projectCount=1){
 const setup=`<script>
 Object.defineProperty(navigator,'serviceWorker',{value:new EventTarget()});
 const run={id:'demo',name:'示例批次 · 一组较长的实验名称用于检查换行与焦点',project:'样例项目',record:'A-01',
   items:[{step:'a',group:'步骤',start:Date.now(),key:'a',title:'核对记录',fieldCount:1,equipment:'工作台 A',presence:'edges'}],
   state:'active',color:'#097563',samples:3,notes:2,library:[],draftVersion:1,docsVersion:1,stepCount:1,fieldCount:1,fixedCount:0,customOnly:true};
 let dataset;
 const savedCharts=new Map();
 // Same column names, different measurement unit. Require an explicit remap.
 savedCharts.set('remote',{id:'remote',datasetId:'another',version:1,name:'其他数据集',stamp:Date.now(),
  config:{kind:'bar',aggregate:'mean',error:'sd',group:{name:'ID',type:'text',unit:''},
   x:{name:'Time',type:'number',unit:'h'},y:{name:'Value',type:'number',unit:'cm'}}});
 window.chartWrites=[];
 window.datasetWrites=0;
 window.fetch=async(path,opts)=>({ok:true,status:200,headers:new Headers(),json:async()=>{
  if(path.startsWith('/api/charts')){
   if(opts.method!=='POST')return {charts:JSON.parse(JSON.stringify([...savedCharts.values()]))};
   const body=JSON.parse(opts.body);
   window.chartWrites.push(body);
   const {action,datasetId,name,config}=body;
   const id=action==='create'?'chart-'+window.chartWrites.length:body.id;
   const version=(savedCharts.get(id)?.version||0)+1;
   if(action==='delete'){savedCharts.delete(id);return {id,version}}
   const chart={id,datasetId,name,version,stamp:Date.now(),config};
   savedCharts.set(id,chart);
   return JSON.parse(JSON.stringify(chart))
  }
  if(!path.startsWith('/api/datasets')){
   const runs=[run];
   for(let i=1;i<${projectCount};i++)runs.push({...run,id:'demo'+i,project:'项目 '+i});
   return {runs,now:Date.now()}
  }
  if(opts.method==='POST'){
   window.datasetWrites++;
   dataset={...JSON.parse(opts.body),id:'test',version:1,stamp:Date.now(),deleted:null};
   return {id:'test',version:1,stamp:dataset.stamp}
  }
  if(path.includes('?source=')){
   const columns=['实验','步骤','记录时间','状态','异常','备注','版本','实验 ID','任务键','组别','样品编号','重复编号','观测时间','长度']
    .map((name,i)=>({name,type:({2:'time',9:'category',10:'sample',11:'repeat',12:'time',13:'number'})[i]||'text',unit:i===13?'mm':''}));
   const rows=['10','12','13'].map((v,i)=>['示例','测量','2027-01-01T10:00','已完成','否','','v1','demo','a','甲',i===2?'02':'01',String(i+1),'',v]);
   return {source:true,name:'样品示例',links:['demo'],columns,rows,runLabels:{demo:'示例实验'},
    samples:{group:9,sample:10,repeat:11,observed:12,metrics:[13]},
    sources:rows.map((r,i)=>({rowId:'r'+i,metric:13,recorded:r[2],planned:'',observed:'',updated:r[2]}))}
  }
  if(path.includes('?id='))return JSON.parse(JSON.stringify(dataset));
  return {list:dataset?[dataset]:[]}
 }});
 </script>`;
 return read('dashboard.html')
  .replace('<base href="/">','')
  .replace(/<link [^>]+>/g,tag=>{
    const path=tag.match(/href="\/?([\w.-]+\.css)"/)?.[1];
    return path?'<style>'+read(path)+'</style>':''
  })
  .replace('<body>','<body data-primary="demo" data-scope="demo" data-username="demo">'+setup)
  .replace(/<script src="\/?([^"]+)"><\/script>/g,(_,src)=>
    ['common.js','project-context.js','project-compare.js','execution.js','record-inputs.js','data-model.js','data-chart.js','group-picker.js','chart-recommendations.js','chart-workbench.js','sample-ledger.js','result-model.js','results.js','dataset-views.js','datasets.js','schedule.js','planning-ui.js','quick-run.js','calendar-model.js','dashboard-views.js','dashboard.js','swipe-actions.js'].includes(src)?'<script>'+read(src)+'</script>':'')
  .replaceAll('/apple-touch-icon.png','data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=')
}

export async function exercise(w,layout=false){
 const doc=w.document,$=s=>doc.querySelector(s),all=s=>Array.from(doc.querySelectorAll(s));
 const check=(value,msg)=>{if(!value)throw Error(msg)};
 const click=s=>{const b=$(s);b.focus();b.click()};
 const swipe=(el,dx=-120,dy=0,{type='touch',start=160,cancel=false}={})=>{
  const pointer=(name,x,y)=>el.dispatchEvent(new w.PointerEvent(name,{
   bubbles:true,pointerType:type,isPrimary:true,pointerId:1,clientX:x,clientY:y
  }));
  pointer('pointerdown',start,20);
  pointer('pointermove',start+dx,20+dy);
  pointer(cancel?'pointercancel':'pointerup',start+dx,20+dy)
 };
 const wait=async f=>{
  for(let i=0;i<50;i++){
   if(f())return;
   await new Promise(resolve=>w.setTimeout(resolve,10))
  }
  throw Error('Missing page '+w.location.hash+' '+$('#sync-error').textContent)
 };
 const fit=()=>{
  if(!layout)return;
  const el=doc.documentElement;
  check(el.scrollWidth<=el.clientWidth+1,'overflow '+w.location.hash+' '+el.scrollWidth+' / '+el.clientWidth);
  for(const tab of all('.dash-nav a')){
   const box=tab.getBoundingClientRect();
   check(box.height>=44&&box.width>=44,'small tab')
  }
 };
 await wait(()=>$('.dash-week'));
 check(all('.dash-nav a').length===5&&!$('.dash-nav button'),'navigation destinations');
 check(all('.dash-week button[aria-label]').length===7,'week labels');
 check(!$('.dash-metrics')&&$('.today-list'),'one task list');
 check(!!$('#head a.open-wiki[href="/wiki.html"][aria-label]'),'dashboard help entry');
 if(layout){
  for(const control of all('#head .tools a,#head .tools button,.dash-actions button,.dash-week button,.run-shortcuts a,.run-shortcuts button')){
   const box=control.getBoundingClientRect();
   check(box.height>=44&&box.width>=44,'small control '+control.outerHTML.slice(0,56))
  }
 }
 const start=$('.dash-actions [data-do="new"]');
 check(start&&!$('[data-do="newFlow"]'),'single experiment entry');
 if(layout){
  const rect=start.getBoundingClientRect();
  check(rect.height>=44&&rect.bottom<w.innerHeight&&rect.right<=w.innerWidth,'experiment shortcut must be reachable on first screen');
 }
 fit();
 click('.dash-actions [data-do="new"]');
 check(!$('#plan-open').closest('details')&&$('#plan-open').getAttribute('aria-expanded')==='false','planning is directly available');
 const animated=layout&&w.matchMedia('screen and (prefers-reduced-motion: no-preference) and (forced-colors:none)').matches;
 if(layout)check((w.getComputedStyle($('#run-form')).animationName==='lab-arrive')===animated,'dialog follows motion preference');
 check(all('#qr-list .qr-row').length===1&&!$('#qr-manual').hidden,'start with a simple step');
 check(all('.qr-line :is(input,button,select)').length===3&&all('#run-form [data-do=close]').length===1,'only name, type and duration on each line and a single close action');
 check(!$('.qr-plan').open&&!$('.run-extras').open&&$('.qr-plan summary').textContent.includes('开始时提醒'),'show schedule and reminder summary by default');
 click('.qr-plan summary');
 if(layout){
  const dateInput=$('.qr-plan input');dateInput.focus();
  check(doc.activeElement===dateInput,'first-frame focus after disclosure')
 }
 $('#qr-remind').value='off';$('#qr-remind').dispatchEvent(new w.Event('input',{bubbles:true}));
 click('.qr-plan summary');
 check($('.qr-plan summary').textContent.includes('不提醒'),'summary follows changes to the reminder');
 click('.qr-use');
 check($('#qr-source [value=run0]')&&!$('#qr-source [value=tpl0]'),'offer existing experiments without empty templates');
 click('.qr-use');
 const stepPaste=new w.Event('paste',{bubbles:true,cancelable:true});
 Object.defineProperty(stepPaste,'clipboardData',{value:{getData:()=> '核对记录\n记录读数'}});
 $('.qr-row [data-prop=name]').dispatchEvent(stepPaste);
 check(all('.qr-row').length===2&&$('#qr-estimate').textContent.includes('2 项日程'),'paste steps into schedule');
 if(layout){
  const summary=$('.qr-summary');
  swipe(summary);
  check(!$('.qr-row .swipe-actions').inert&&$('.qr-row').querySelector('.qr-props').hidden,'swipe leaves settings closed');
  click('.qr-row [data-quick-swipe=duplicate]');
  check(all('.qr-row').length===3,'copy from swipe actions');
  const copy=$('.qr-row:nth-child(2) .qr-summary');
  swipe(summary);swipe(copy);
  check($('.qr-row .swipe-actions').inert,'only one step open');
  click('.qr-row:nth-child(2) [data-quick-swipe=remove]');
  check(all('.qr-row').length===2&&!$('#qr-removed').hidden,'swipe removal still offers undo');
  click('[data-quick=undo]');
  check(all('.qr-row').length===3&&copy.isConnected&&copy.closest('.swipe-row').querySelector('.swipe-actions').inert,'restored row is closed');
  swipe(copy);
  click('.qr-row:nth-child(2) [data-quick-swipe=remove]');
 }
 const sendKey=(el,key,modifiers={})=>{
  el.focus();
  el.dispatchEvent(new w.KeyboardEvent('keydown',{key,...modifiers,bubbles:true,cancelable:true}))
 };
 const project=$('#qr-project'),projectList=$('#qr-projects');
 check(project?.name==='project'&&!project.closest('details')&&project.getAttribute('role')==='combobox','project is visible without more settings');
 project.focus();
 check(!layout||project.selectionEnd-project.selectionStart===project.value.length,'keyboard users can replace the prefilled name');
 click('.qr-project-input button');
 const cancelPopup=new w.Event('cancel',{cancelable:true});
 $('#run-form').dispatchEvent(cancelPopup);
 check(cancelPopup.defaultPrevented&&projectList.hidden&&$('#run-form').open,'system back closes only the list');
 click('.qr-project-input button');
 check(!projectList.hidden&&projectList.textContent.includes('样例项目'),'prefill does not filter the list');
 sendKey(project,'ArrowDown');
 check(project.getAttribute('aria-activedescendant')===projectList.firstElementChild.id,'announce keyboard option');
 sendKey(project,'Enter');
 check(project.value==='样例项目'&&projectList.hidden&&$('#run-form').open,'selection does not submit');
 click('#qr-project');
 check($('#qr-projects [aria-selected=true]')?.textContent.trim()==='样例项目','mark current project');
 click('.qr-new-project');
 check(project.value===''&&doc.activeElement===project,'type in the same input');
 project.value='   ';project.dispatchEvent(new w.Event('input',{bubbles:true}));
 check(!project.checkValidity(),'whitespace cannot be saved as a project');
 project.value='  新项目 <b>  ';project.dispatchEvent(new w.Event('input',{bubbles:true}));
 check(project.checkValidity(),'correcting a project clears the error');
 check(projectList.textContent.includes('新项目 <b>')&&!projectList.querySelector('b'),'project labels are literal text');
 sendKey(project,'Enter',{isComposing:true});
 check(!projectList.hidden,'IME Enter does not select');
 sendKey(project,'Escape');
 check(projectList.hidden&&$('#run-form').open,'first Escape only closes list');
 click('#qr-project');click('#qr-projects [role=option]');
 check(new w.FormData(project.form).get('project')==='样例项目','one form value after reselect');
 const firstName=$('.qr-row [data-prop=name]');
 sendKey(firstName,'Enter',{keyCode:229});
 check(doc.activeElement===firstName&&all('.qr-row').length===2,'IME commit must not insert a step');
 sendKey(firstName,'ArrowDown',{altKey:true});
 check(doc.activeElement===firstName&&all('.qr-row [data-prop=name]')[1]===firstName,'keyboard reorder follows the step');
 sendKey(firstName,'ArrowUp',{altKey:true});
 check($('.qr-row [data-prop=name]')===firstName,'restore step order');
 const kindAt=i=>all('.qr-row [data-prop=kind]')[i];
 const editStep=(i,prop,value)=>{
  const el=all('.qr-row [data-prop='+prop+']')[i];el.value=value;el.dispatchEvent(new w.Event('input',{bubbles:true}))
 };
 const setKind=(i,value)=>editStep(i,'kind',value);
 check(kindAt(0).value==='auto'&&kindAt(1).value==='auto','pasted steps start in automatic mode');
 check([...kindAt(0).options].map(o=>o.text).join(',')==='自动 · 核对,准备,核对,操作,登记,复核,归档','automatic and six manual step types');
 check(kindAt(1).selectedOptions[0].text==='自动 · 登记','paste classifies each step independently');
 if(layout){
  check(w.getComputedStyle(kindAt(0)).backgroundImage==='none','step kind uses only its existing inline arrow');
  for(const el of [kindAt(0),$('.qr-summary')]){
   const box=el.getBoundingClientRect();
   check(box.width>=44&&box.height>=44,'step controls remain tappable')
  }
  check($('#run-form').scrollWidth<=$('#run-form').clientWidth+1,'step types fit on screen')
 }
 click('.qr-summary');
 check(!$('.qr-options').open&&!$('.qr-props').hidden,'only show common step settings at first');
 click('.qr-options summary');editStep(0,'count','2');click('.qr-options summary');
 check($('.qr-options summary').textContent.includes('2 次')&&$('#qr-estimate').textContent.includes('3 项日程'),'collapsed repeat settings still affect the schedule');
 click('.qr-row:nth-child(2) .qr-summary');
 check($('.qr-props').inert&&!$('.qr-row:nth-child(2) .qr-props').inert,'closing panel immediately stops accepting focus');
 check($('.qr-props').hidden&&all('.qr-props:not([hidden])').length===1,'only one step open at a time');
 click('.qr-summary');
 check($('.qr-row [data-prop=count]').value==='2','opening another step preserves settings');
 click('.qr-row [data-quick=field]');
 check(!$('.qr-props').hidden&&$('.qr-field [data-prop=type]').value==='number','add numeric field');
 check(kindAt(0).selectedOptions[0].text==='自动 · 核对','a name match takes precedence over fields');
 editStep(0,'name','第一组');
 check(kindAt(0).selectedOptions[0].text==='自动 · 登记','unknown name falls back to fields');
 setKind(0,'0');click('.qr-row [data-quick=dropField]');
 check(kindAt(0).value==='0'&&kindAt(0).options[0].text==='自动 · 操作','field removal keeps manual choice');
 click('.qr-row [data-quick=field]');
 check(kindAt(0).value==='0','field addition keeps manual choice');
 editStep(0,'name','数据复核');
 check(kindAt(0).value==='0'&&kindAt(0).options[0].text==='自动 · 复核','renaming keeps the manual type and refreshes the automatic option');
 setKind(0,'auto');
 check(kindAt(0).selectedOptions[0].text==='自动 · 复核','switch back to current automatic type');
 editStep(0,'name','归档记录');
 check(kindAt(0).selectedOptions[0].text==='自动 · 归档','automatic classification follows edits again');
 click('.qr-resource summary');
 editStep(0,'presence','edges');editStep(0,'equipment','A');editStep(0,'timing','clock');
 check($('.qr-resource summary span').textContent.includes('起止')&&$('.qr-resource summary span').textContent.includes('A'),'shows attendance and equipment');
 click('.qr-resource summary');
 setKind(0,'0');click('.qr-row [data-quick=duplicate]');
 check(['edges','A','clock'].every((v,i)=>all('.qr-row [data-prop='+['presence','equipment','timing'][i]+']')[1].value===v),'duplicate occupancy settings');
 check(kindAt(1).value==='0'&&$('.qr-row:nth-child(2) .qr-field'),'duplicate with manual type and field');
 click('.qr-row:nth-child(2) .qr-summary');
 if(layout)check($('.qr-row:nth-child(2) [data-quick=remove]').getBoundingClientRect().height>=44,'remove reachable inside details');
 click('.qr-row:nth-child(2) [data-quick=remove]');
 click('.qr-summary');
 click('.qr-row [data-quick=down]');
 check($('.qr-row [data-prop=name]').value==='记录读数'&&kindAt(0).value==='auto'&&kindAt(1).value==='0'&&$('.qr-row:nth-child(2) .qr-field'),'reorder with field and type');
 check(doc.activeElement===$('.qr-row:nth-child(2) .qr-summary'),'focus follows the moved row');
 const moved=$('.qr-row:nth-child(2)');
 check(!moved.querySelector('.qr-props').hasAttribute('data-fold'),'moving a step does not replay its expansion');
 if(layout)check(moved.getAnimations().some(a=>a.id==='lab-step')===animated,'step movement follows motion preference');
 click('.qr-row:nth-child(2) [data-quick=remove]');
 check(all('.qr-row').length===1&&!$('#qr-removed').hidden,'undo is offered for removed step');
 click('[data-quick=undo]');
 check($('.qr-row:nth-child(2) .qr-field')&&kindAt(1).value==='0','restore step with fields and type');
 const estimate=$('#qr-estimate').textContent;
 click('[data-quick=add]');
 check(all('.qr-row').length===3&&kindAt(2).value==='auto'&&$('#qr-estimate').textContent===estimate,'empty trailing line starts in auto and adds no time');
 $('#run-form [name=name]').value='清单测试';
 click('#run-form [type=submit]');
 check(!$('.qr-row:nth-child(2) .qr-props').hidden&&doc.activeElement===$('.qr-field [data-prop=label]'),'reveal and focus a missing record field in a collapsed step');
 check($('#run-error').textContent&&$('#run-form').open,'validation keeps the checklist open');
 click('#run-form .run-extras summary');
 check(all('.swatch input[aria-label]').length===6,'labels');
 if(layout)check($('.swatch').getBoundingClientRect().width>=44,'small swatch');
 const sampleKind=$('.qr-field [data-prop=type]');
 sampleKind.value='samples';sampleKind.dispatchEvent(new w.Event('change',{bubbles:true}));
 check(sampleKind.value==='samples'&&!$('.qr-field [data-prop=unit]').hidden,'quick sample field includes unit');
 const beforeClose=w.confirm;
 try{
  w.confirm=()=>false;click('#run-form [data-do="close"]');
  check($('#run-form').open,'protect unsaved list');
  w.confirm=()=>true;click('#run-form [data-do="close"]')
 }finally{w.confirm=beforeClose}
 check(!!$('.run-shortcuts a[href*="editor"]'),'workflow shortcut');
 if(layout){
  const card=$('.run-card'),rail=$('.run-grid .swipe-actions');
  for(const args of [[-32],[-80,92],[-120,0,{start:12}],[-120,0,{cancel:true}],[-120,0,{type:'mouse'}]]){
   swipe(card,...args);
   check(rail.inert,'ignore short, vertical, edge, cancelled and mouse drags')
  }
  swipe(card,-320);
  check(!rail.inert&&!$('#run-form').open,'full swipe only reveals actions');
  check(rail.parentElement.dataset.swipeLabel===card.querySelector('.run-name b').textContent,'retain experiment name');
  swipe(rail.querySelector('button'),64);
  check(rail.inert,'swipe right to close');
  swipe(card);
  const action=rail.querySelector('button');
  action.focus({preventScroll:true});
  action.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Tab',bubbles:true}));
  check(!rail.inert,'allow keyboard focus between visible actions');
  card.querySelector('.run-more').focus({preventScroll:true});
  check(rail.inert,'returning focus to the card reveals the focused control');
  swipe(card);
  action.focus({preventScroll:true});
  action.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
  check(rail.inert&&doc.activeElement===card.querySelector('.run-more'),'escape restores the original control');
  swipe(card);
  const alert=doc.createElement('dialog');
  alert.innerHTML='<button>知道了</button>';doc.body.append(alert);alert.showModal();
  check(rail.inert,'a foreground dialog takes focus and owns Escape');
  alert.close();alert.remove();
  swipe(card);
  click('.run-grid .swipe-actions [data-do=trash]');
  check(rail.inert&&$('#run-title').textContent==='移入回收站'&&$('#run-form').open,'confirm before trash');
  click('#run-form [data-do=close]');
  fit()
 }
 click('.run-card .run-more');
 check($('#run-form [href$="#report"]')&&$('#run-form [href$="#files"]')&&$('#run-form [data-do=trash]'),'report, attachments and management remain available');
 click('#run-form [data-do=close]');
 click('.run-shortcuts [data-do="copy"]');
 check($('#qr-manual').hidden&&$('#run-form [name=name]').value.endsWith('第 2 次')&&$('.qr-source-info').textContent.includes('1 个记录字段'),'repeat with prefilled details');
 click('#plan-open');
 const endField=$('#plan-end'),runForm=$('#run-form form'),savedFetch=w.fetch;
 endField.value='2031-02-02T15:00';endField.dispatchEvent(new w.Event('input',{bubbles:true}));
 click('#plan-open');
 check($('#plan-content').hidden&&$('#plan-limit').textContent.includes('2031-02-02 15:00'),'show folded deadline');
 let createBody;
 try{
  w.fetch=async(url,options)=>{
   createBody=JSON.parse(options.body);
   return {ok:false,status:400,json:async()=>({field:'deadline',error:'超过截止时间'})}
  };
  await runForm.onsubmit({preventDefault(){},target:runForm});
  check(createBody?.deadline===endField.value&&!$('#plan-content').hidden&&doc.activeElement===endField,'send folded deadline and reveal error');
  click('#plan-clear');
  check(!endField.value&&!$('#plan-limit').textContent&&!$('#run-error').textContent,'clear deadline explicitly');
  const conflict={title:'核对',runName:'其他项目实验',other:'设备登记',start:'2031-02-02T13:00',end:'2031-02-02T13:30'};
  const submissions=[];
  w.fetch=async(url,options)=>{
   const body=JSON.parse(options.body);
   if(body.action!=='create')return savedFetch(url,options);
   submissions.push(body);
   const blocked=!!body.confirmConflicts;
   return {ok:false,status:409,json:async()=>({field:'conflicts',blocked,conflictCount:1,
    conflicts:[{...conflict,equipment:blocked?'设备 A':''}],confirmToken:blocked?undefined:'reviewed',
    error:blocked?'设备已被占用':'到场时间重叠'})}
  };
  await runForm.onsubmit({preventDefault(){},target:runForm});
  check(submissions[0].checkConflicts&&!submissions[0].confirmConflicts&&!submissions[0].deadline,'check conflicts without implicit consent');
  check(!$('#plan-confirm').hidden&&$('#plan-conflicts').textContent.includes('其他项目实验'),'explain overlapping visit in the same form');
  click('#plan-confirm');
  await wait(()=>$('#plan-confirm').hidden);
  check(submissions[1]?.confirmConflicts==='reviewed'&&$('#plan-conflicts').textContent.includes('设备 A'),'new exclusive conflict blocks the confirmed time');
  check($('#run-form').open&&$('#run-form [name=name]').value===submissions[0].name,'keep input after simultaneous change');
  click('#plan-open')
 }finally{w.fetch=savedFetch}
 click('#run-form [data-do="close"]');
 click('.dash-week button');
 await wait(()=>$('.cal-mode'));
 check($('.dash-nav [aria-current]').hash==='#calendar','calendar navigation');
 const motion=(selector,id,expected=animated)=>{
  if(layout)check($(selector).getAnimations().some(a=>a.id===id)===expected,selector+' '+id+' motion')
 };
 motion('#board','lab-page');
 click('.segments [data-do="month"]');
 if(layout)check(!!$('.segments .lab-slider')===animated,'selection follows rebuilt buttons and motion settings');
 motion('.cal-days','lab-calendar');
 motion('.cal-agenda','lab-calendar');
 motion('#board','lab-page',false);
 check(doc.activeElement.dataset.do==='month','calendar focus');
 check(all('.cal-cell[aria-label]').length===42,'month');
 const dateCell=()=>$('.cal-cell.picked');
 const pickedTime=()=>Number(dateCell().dataset.date);
 check(all('.cal-cell[tabindex="0"]').length===1,'calendar has one tab stop');
 if(layout&&w.innerWidth>=1100)check($('.cal-agenda').getBoundingClientRect().left>=$('.cal-grid').getBoundingClientRect().right,'desktop month and agenda side by side');
 if(layout&&!w.matchMedia('(forced-colors:active)').matches){
  const menu=w.getComputedStyle($('#cal-run'));
  check(menu.backgroundImage.includes('svg')&&parseFloat(menu.paddingRight)>=24,'calendar filter reserves an arrow gutter');
 }
 const dayMs=86400000;
 const selected=pickedTime();
 sendKey(dateCell(),'ArrowDown');
 check(doc.activeElement===dateCell()&&pickedTime()===selected+7*dayMs,'calendar moves one week including month boundaries');
 sendKey(dateCell(),'ArrowLeft');
 check(pickedTime()===selected+6*dayMs,'left selects preceding date');
 sendKey(dateCell(),'ArrowRight');
 sendKey(dateCell(),'ArrowUp');
 check(pickedTime()===selected&&doc.activeElement===dateCell(),'calendar keeps date focus');
 const month=$('.cal-controls b').textContent;
 click('[data-do=next]');
 check($('.cal-controls b').textContent!==month&&doc.activeElement.dataset.do==='next','month advances and retains focus');
 motion('.cal-days','lab-calendar');
 fit();
 click('[data-do=prev]');
 check($('.cal-controls b').textContent===month,'returns to the original month');
 click('.cal-cell:not(.picked):not(.outside)');
 motion('.cal-cell.picked','lab-date');
 motion('.cal-days','lab-calendar',false);
 motion('.cal-agenda','lab-calendar');
 check(doc.activeElement.matches('.cal-cell[aria-pressed=true]'),'date focus');
 fit();
 click('[data-do=week]');
 check(all('.cal-cell').length===7,'week grid');
 click('.cal-cell');
 check(!$('.cal-days')&&$('.segments [data-do=day]').getAttribute('aria-pressed')==='true','week to day');
 click('[data-do=next]');
 motion('.cal-agenda','lab-calendar');
 click('[data-do=timeline]');
 click('[data-do=prev]');
 motion('.cal-agenda','lab-calendar');
 $('#show').value='all';$('#show').dispatchEvent(new w.Event('change',{bubbles:true}));
 motion('.cal-agenda','lab-calendar',false);
 w.location.hash='execute';
 await wait(()=>$('#exec-run'));
 check(!!$('.exec-focus')&&!!$('a[href="/field.html"]'),'execution');
 check($('.exec-actions .primary')&&!$('.dash-task [data-key="a"]'),'current step shown once');
 check($('.exec-focus').textContent.includes('工作台 A · 起止到场'),'focus retains equipment and attendance details');
 fit();
 w.location.hash='data';
 const ready=()=>$('#dc-list')&&!$('#data-center').hasAttribute('aria-busy');
 await wait(ready);fit();
 const settled=async()=>{
  await wait(()=>!$('#data-center').hasAttribute('aria-busy'));
  check(!$('#dc-error').textContent,$('#dc-error').textContent);
  check(!$('#dc-chart-alert')?.textContent,$('#dc-chart-alert')?.textContent)
 };
 const act=async name=>{click('[data-dc="'+name+'"]');await settled()};
 const select=async(s,value)=>{
  const el=$(s);
  check(el&&!el.disabled,'unavailable '+s);
  el.value=value;
  check(el.value===value,'missing '+s+' option '+value);
  el.dispatchEvent(new w.Event('change',{bubbles:true}));
  await settled()
 };
 const input=(s,value)=>{
  const el=$(s);el.value=value;el.dispatchEvent(new w.Event('input',{bubbles:true}))
 };
 await act('import');
 input('#dc-raw','ID\tTime [h]\tValue [mm]\nA\t0\t0.00\nB\t1\t1.20');
 await act('parse');await act('apply');
 check(all('.dc-column').length===3,'preview import');fit();
 input('#dc-name','UI test');
 await act('table');
 const firstCell=$('.dc-grid input[type=text][data-c="2"]');
 check(firstCell,'editable measurement column');
 if(layout&&!w.matchMedia('(forced-colors:active)').matches){
  check(w.getComputedStyle(firstCell).backgroundColor==='rgba(0, 0, 0, 0)','inline data cells keep a flat surface');
  const search=$('#dc-query'),style=w.getComputedStyle(search);
  check(search.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight)>=48,'room for lookup text and clear button')
 }
 sendKey(firstCell,'Enter',{isComposing:true});
 check(doc.activeElement===firstCell,'IME composition stays in the current cell');
 sendKey(firstCell,'Enter');
 check(doc.activeElement.matches('[data-r="1"][data-c="2"]'),'return moves down the current column');
 sendKey(doc.activeElement,'Enter',{shiftKey:true});
 check(doc.activeElement===firstCell,'shift return moves back');
 input('[data-r="0"][data-c="2"]','0.20');
 await act('row');
 check($('[data-c="2"]').value==='0.20','row view');
 await act('table');fit();
 await act('plot');
 check(all('.dc-chart circle').length===2&&$('.dc-chart polyline'),'line plot');
 fit();
 sendKey($('[data-kind=bar]'),'Home');
 check(doc.activeElement.matches('[data-kind][aria-pressed=true]'),'keyboard can return to the already active kind');
 for(const [kind,mark] of [['bar','rect'],['scatter','circle']]){
  sendKey($('[data-kind][aria-pressed=true]'),'ArrowRight');
  check(doc.activeElement===$('[data-kind='+kind+']'),'keyboard switches chart type and restores focus');
  check(all('.dc-chart '+mark).length===2&&!$('.dc-chart polyline'),kind);
  motion('.dc-series','lab-chart');
  motion('.dc-chart','lab-chart',false)
 }
 input('#dc-query','A');
 motion('.dc-series','lab-chart',false);
 input('#dc-query','');
 motion('.dc-series','lab-chart',false);
 const originalConfirm=w.confirm;
 let rejected=false;
 try{
  w.confirm=()=>{rejected=true;return false};
  await select('#dc-chart-list','remote');
  check(rejected&&!$('#dc-chart-list').value&&$('[data-kind=scatter][aria-pressed=true]'),'protect unnamed edits')
 }finally{w.confirm=originalConfirm}
 click('[data-chart-undo]');click('[data-chart-undo]');
 check($('.dc-chart polyline')&&$('[data-chart-undo]').disabled,'back to initial chart');
 await act('table');
 await act('append');
 const paste=new w.Event('paste',{bubbles:true,cancelable:true});
 Object.defineProperty(paste,'clipboardData',{value:{getData:()=>'A\t0\t3.00\nB\t1\t4.00\nA\t1\t2.00\nB\t0\t0.00'}});
 $('[data-r="2"][data-c="0"]').dispatchEvent(paste);
 await act('table');
 check($('[data-r="3"][data-c="2"]')?.value==='4.00'&&paste.defaultPrevented,'paste range');
 await act('save');await act('back');await act('open');
 check($('[data-r="0"][data-c="2"]').value==='0.20','saved data');
 await act('plot');
 const plot=(key,value)=>select('[data-plot="'+key+'"]',value);
 click('[data-kind=bar]');await plot('x','1');await plot('y','2');await plot('group','0');
 await plot('error','sd');
 check($('[data-plot=aggregate]').value==='mean','error selects mean');
 click('[data-chart-undo]');
 check($('[data-plot=aggregate]').value==='raw'&&$('[data-plot=error]').value==='none','undo both linked changes');
 click('[data-chart-redo]');
 check($('[data-kind=bar]').getAttribute('aria-pressed')==='true','bar selected');
 const bars=()=>all('.dc-chart rect').length,errors=()=>all('.dc-chart path.dc-error-bar').length;
 check(bars()===4&&errors()===2&&$('.dc-comparison table'),'two groups, two times and two singletons');
 const pointInfo=()=>$('[data-point-info]').textContent;
 const chartKey=key=>$('.dc-chart').dispatchEvent(new w.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
 $('.dc-chart [data-point="2"]').dispatchEvent(new w.MouseEvent('click',{bubbles:true}));
 check(pointInfo().includes('分组 B')&&pointInfo().includes('缺少重复'),'read a singleton');
 chartKey('ArrowLeft');
 check(pointInfo().includes('分组 A')&&pointInfo().includes('下限')&&pointInfo().includes('上限'),'inspect neighbouring error range');
 chartKey('End');
 check($('.dc-current').dataset.point==='4','last visible point');
 chartKey('Home');
 check($('.dc-current').dataset.point==='1','first visible point');
 const originalChart=$('svg.dc-chart');
 click('[data-chart-expand]');
 const firstViewer=$('dialog.dc-viewer[open]');
 check(firstViewer?.querySelector('.dc-chart')===originalChart,'expanded chart');
 click('[data-point-step="1"]');
 check($('.dc-current').dataset.point==='2','next data point');
 click('[data-chart-close]');
 check(!$('dialog.dc-viewer')&&$('svg.dc-chart')===originalChart,'return original chart immediately');
 check(doc.activeElement===$('[data-chart-expand]')&&$('.dc-current').dataset.point==='2','restore plot cursor and focus');
 click('[data-chart-expand]');
 // A delayed close from the previous viewer must leave the new one alone.
 firstViewer.dispatchEvent(new w.Event('close'));
 check($('dialog.dc-viewer[open] .dc-chart')===originalChart&&doc.activeElement===originalChart,'reopen chart without losing focus');
 click('[data-chart-close]');
 check($('.dc-current').dataset.point==='2'&&doc.activeElement===$('[data-chart-expand]'),'preserve point and focus on second close');
 click('[data-group-batch]');
 input('#dc-group-search','b');
 check(all('[data-group-item]').length===1,'search group');
 click('[data-group-item="1"]');
 click('#dc-group-cancel');
 check(bars()===4&&doc.activeElement===$('[data-group-batch]'),'cancel selection');
 click('[data-group-batch]');
 click('[data-group-item="1"]');click('[data-group-item="0"]');
 click('#dc-group-apply');
 check(pointInfo().includes('分组 B')&&all('.dc-picked').length===2,'batch comparison order');
 click('[data-chart-undo]');
 check(!$('.dc-picked')&&pointInfo().includes('分组 A'),'undo entire batch');
 await select('#dc-group-pick','1');
 check($('[data-chart-redo]').disabled,'new edit clears redo');
 check(bars()===2&&errors()===1&&pointInfo().includes('分组 B'),'single comparison group');
 await select('#dc-group-pick','0');
 check(bars()===4&&pointInfo().includes('分组 B'),'comparison order');
 click('[data-unpick="0"]');
 check(bars()===2&&pointInfo().includes('分组 A'),'remove one group');
 click('#dc-group-all');
 check(bars()===4&&!$('.dc-picked'),'return to all groups');
 click('.dc-filter-panel summary');
 input('#dc-query','A');
 check(bars()===2&&errors()===1&&$('#dc-filter-title').textContent.includes('已应用'),'filtered means and errors');
 input('#dc-query','');
 check(!$('#dc-filter-title').textContent.includes('已应用')&&bars()===4,'clear typed filter');
 input('#dc-query','A');
 await act('clear');
 check(bars()===4&&errors()===2&&$('[data-plot=error]').value==='sd','clear filters keeps chart');
 fit();
 const title='组间对比 <mm>';
 input('#dc-chart-name',title);
 await act('chartSave');
 check($('[data-chart-undo]').disabled&&$('[data-chart-redo]').disabled,'save resets history');
 const id=$('#dc-chart-list').value,first=w.chartWrites[0],cfg=first.config;
 check(id&&first.action==='create'&&first.datasetId==='test'&&first.version===0,'chart creation');
 check(!('rows' in first)&&Object.keys(cfg).sort().join(',')==='aggregate,error,group,kind,x,y','configuration only');
 check(cfg.x.name==='Time'&&cfg.x.unit==='h'&&cfg.y.name==='Value'&&cfg.y.unit==='mm'&&cfg.y.type==='number'&&cfg.group.name==='ID','column references');
 await act('back');await act('open');await act('plot');
 await select('#dc-chart-list',id);
 check($('#dc-chart-name').value===title&&bars()===4&&errors()===2&&$('[data-plot=error]').value==='sd','reload saved chart');
 await plot('error','sem');await act('chartSave');
 const update=w.chartWrites[1];
 check(update.action==='save'&&update.id===id&&update.version===1&&update.config.error==='sem','chart update');
 input('#dc-chart-name','另一份图表');
 click('[data-kind=scatter]');await act('chartCopy');
 const copy=$('#dc-chart-list').value;
 check(copy&&copy!==id&&w.chartWrites[2].action==='create'&&w.chartWrites[2].version===0,'copy saved chart');
 check(all('.dc-chart circle').length===4&&errors()===2,'scatter with error bars');
 fit();
 const confirm=w.confirm;
 try{
  w.confirm=()=>false;await act('chartDelete');
  check(w.chartWrites.length===3,'cancel chart deletion');
  w.confirm=()=>true;await act('chartDelete')
 }finally{w.confirm=confirm}
 check(w.chartWrites[3].action==='delete'&&w.chartWrites[3].id===copy,'delete only copy');
 await act('back');await act('open');await act('plot');
 await select('#dc-chart-list',id);
 check(!all('#dc-chart-list option').some(o=>o.value===copy)&&bars()===4&&$('[data-plot=error]').value==='sem','original preserved');
 await act('back');await act('analyze');
 await select('#dc-chart-list','remote');
 check(!$('.dc-chart')&&$('[data-plot=y]').value==='-2'&&$('[data-dc=chartSave]').disabled,'unit mismatch blocks reuse');
 await plot('y','2');
 check(bars()===4&&!$('[data-dc=chartDelete]'),'remap and preview without editing source');
 await select('#dc-group-pick','0');
 await act('chartSave');
 const reuse=w.chartWrites[4];
 check(reuse.action==='create'&&reuse.datasetId==='test'&&reuse.config.y.unit==='mm','save local chart with corrected unit');
 check(JSON.stringify(reuse.config.groupValues)==='["A"]','save selected group');
 const localId=$('#dc-chart-list').value;
 await act('back');await act('analyze');await select('#dc-chart-list',localId);
 check(bars()===2&&errors()===1&&pointInfo().includes('分组 A'),'reopen saved comparison');
 click('.dc-filter-panel summary');
 input('#dc-query','B');
 check(!$('.dc-chart')&&$('.dc-output').textContent.includes('没有选中分组'),'never fall back to unselected groups');
 await act('clear');
 check(bars()===2&&pointInfo().includes('分组 A'),'table reset retains selected group');
 await select('#dc-chart-list','');
 const suggested=$('#dc-chart-name').placeholder;
 check(suggested.includes('Value')&&$('#dc-chart-title').textContent===suggested,'automatic preview name');
 await act('chartSave');
 check(w.chartWrites[5].name===suggested&&$('#dc-chart-name').value===suggested,'save suggested title');
 await select('#dc-chart-list','');
 check($('#dc-chart-name').placeholder!==suggested,'new suggestion avoids existing title');
 await act('table');
 check(w.datasetWrites===1&&$('[data-r="5"][data-c="2"]').value==='0.00','chart writes do not change measurements');
 await act('back');await act('source');await act('samples');
 check(all('[data-sample-index]').length===2,'one card for a repeated sample');fit();
 click('[data-sample-index]');
 check(all('#sample-origin article').length===2&&$('#sample-origin [data-more]').hidden,'two readings without an empty pager');
 click('#sample-origin [data-dismiss]');await wait(()=>!$('#sample-origin'));
 await act('plot');await select('[data-plot=error]','sem');
 check($('[data-plot=aggregate]').value==='sample','sample error bars do not automatically count repeated rows');
 const result=$('[data-point-info]').textContent;
 check(result.includes('均值 12')&&result.includes('n = 2')&&result.includes('SEM 1'),'same sample counts once');
 click('[data-chart-source]');
 check(all('#sample-origin article').length===3&&$('.sample-history').dataset.key==='a','recover all contributing rows');
 click('#sample-origin [data-dismiss]');await wait(()=>!$('#sample-origin'));fit();
 // The numbers 10 and 12 are repeated readings of one sample. Correct only
 // its second reading, keeping the other sample, chart settings and filter.
 {
  const prior=w.fetch,base=(await (await prior('/api/experiments')).json()).runs[0];
  const original=base.items[0],table=await (await prior('/api/datasets?source=',{})).json();
  base.items[0]={...original,done:true,status:'done',revision:1};
  const requests=[];
  let offline=false;
  w.fetch=async(path,opts)=>{
   if(path==='/api/experiments'&&opts?.method==='POST'){
    const body=JSON.parse(opts.body);requests.push(body);
    base.items[0].revision=2;
    for(const r of table.rows)r[6]='v2';
    table.rows[1][13]=body.correction.value;
    table.rows.reverse();table.sources.reverse();
    return {ok:true,json:async()=>({ok:true,id:body.id})}
   }
   if(path.startsWith('/api/datasets?source=')){
    if(offline)throw TypeError('Failed to fetch');
    return {ok:true,json:async()=>table}
   }
   return prior(path,opts)
  };
  try{
   if(!$('.dc-filter-panel').open)click('.dc-filter-panel summary');
   input('#dc-query','甲');
   click('[data-chart-source]');
   click('#sample-origin [data-row-id="r1"]');
   check($('#reading-value').value==='12'&&$('#run-form [name=reason]').required,'correct only selected repeat');
   click('#run-form [data-do=close]');
   check(!requests.length&&w.location.hash==='#data','cancel leaves projection unchanged');
   click('[data-chart-source]');click('#sample-origin [data-row-id="r1"]');
   input('#reading-value','16');input('#run-form [name=reason]','再次核对');
   offline=true;click('#run-form [type=submit]');
   await wait(()=>$('[data-dc=retryReading]'));
   const saved=requests[0];
   check(requests.length===1&&saved.key==='a'&&saved.id==='demo'&&saved.base===1&&saved.correction.rowId==='r1'&&saved.correction.previous==='12'&&saved.reason==='再次核对','write only one version-bound reading');
   offline=false;click('[data-dc=retryReading]');
   await wait(()=>$('[data-point-info]')&&!$('#data-center').hasAttribute('aria-busy'));
   check(requests.length===1&&$('#dc-query').value==='甲'&&$('[data-plot=error]').value==='sem','retry refresh without rewriting or resetting chart');
   check($('[data-point-info]').textContent.includes('均值 13')&&w.location.hash==='#data','recompute the sample mean after correction');
   click('[data-chart-source]');
   check($('#sample-origin [data-row-id="r1"]').dataset.value==='16','new projection maps rows by stable ID');
   click('#sample-origin [data-dismiss]');fit()
  }finally{w.fetch=prior;base.items[0]=original}
 }
 w.location.hash='runs';
 await wait(()=>$('#query'));
 const search=$('#query');
 if(layout&&!w.matchMedia('(forced-colors:active)').matches){
  const style=w.getComputedStyle(search);
  check(style.backgroundImage.includes('svg')&&parseFloat(style.paddingLeft)>=40,'search icon has its own space');
  search.focus();
  check(style.outlineStyle==='solid'&&parseFloat(style.outlineWidth)>=2,'search focus stays visible');
  const focusColor=style.outlineColor;
  search.setAttribute('aria-invalid','true');
  check(style.outlineColor!==focusColor,'invalid focus is distinct');
  search.removeAttribute('aria-invalid')
 }
 search.value='absent';search.dispatchEvent(new w.Event('input',{bubbles:true}));
 click('[data-do="resetFilters"]');
 check(doc.activeElement.id==='query'&&!!$('.run-card'),'search reset');
 fit();

 // A reminder can refer to a different run of the same name and a later repeat.
 {
  const token='0123456789abcdef0123456789abcdef',key=JSON.stringify(['workflow','a',2]);
  const prior=w.fetch,base=(await (await prior('/api/experiments')).json()).runs[0];
  const start=Date.parse('2031-04-01T23:55:00+08:00');
  const item={...base.items[0],title:'核对记录 · 第三轮',start:start+1200000,key,revision:0};
  const target={...base,id:'duplicate',version:3,items:[base.items[0],item]};
  const writes=[],reads=[];
  let status=200;
  const reply=(data,status=200)=>({ok:status===200,status,headers:new w.Headers(),json:async()=>data});
  w.fetch=async(path,opts)=>{
   if(path==='/api/push'){
    const data=JSON.parse(opts.body);
    check(opts.method==='POST'&&opts.headers.get('X-Lab-Action')==='push'&&data.action==='resolve'&&data.token===token,'resolve reminder');
    if(!status)throw Error('offline');
    return reply({id:target.id,key,start},status)
   }
   if(path.startsWith('/api/experiments?')){
    const params=new w.URLSearchParams(path.split('?')[1]);
    reads.push([params.get('records'),params.get('task'),params.has('form')]);
    return reply({version:target.version,draftVersion:target.draftVersion,fields:[],planned:start,
     history:item.done?[{title:item.title,task:key,version:1,stamp:start,fields:[],status:'done',note:'现场确认'}]:[]})
   }
   if(path==='/api/experiments'&&opts.method==='POST'){
    writes.push(JSON.parse(opts.body));
    item.done=true;item.revision++;item.status='done';target.version++;
    return reply({})
   }
   if(path==='/api/experiments')return reply({runs:[base,target],now:Date.now()});
   return prior(path,opts)
  };
  const notify=()=>w.navigator.serviceWorker.dispatchEvent(new w.MessageEvent('message',{data:{type:'open-step',token}}));
  const closeForm=async selector=>{
   click('#run-form '+selector);
   await wait(()=>!$('#run-form').open)
  };
  w.location.hash='step='+token;
  await wait(()=>$('#run-form[open] #delay-wrap'));
  check(w.location.hash==='#execute'&&$('#exec-run').value===target.id,'select reminder experiment');
  check(reads[0][0]===target.id&&reads[0][1]===key&&reads[0][2]&&!writes.length,'open matching repeat without writing');
  check($('#run-form').textContent.includes('已改期')&&$('#run-form').textContent.includes('2031-04-02 00:15'),'show cross-day move');
  input('#run-form [name=note]','现场确认');notify();
  check($('#step-choice[open] a').hash==='#step='+token,'offer a separate page while editing');
  click('#step-choice button');
  check($('#run-form [name=note]').value==='现场确认'&&reads.length===1,'protect unfinished form');fit();
  await closeForm('[type=submit]');
  check(writes.length===1&&writes[0].id===target.id&&writes[0].key===key&&writes[0].status==='done','record exactly this repeat');
  notify();await wait(()=>$('#run-form[open] .exec-version'));
  check(!reads.at(-1)[2]&&$('#run-form').textContent.includes('现场确认')&&!$('#run-form [type=submit]'),'completed reminder opens latest record');
  await closeForm('[data-do=close]');
  status=0;notify();await wait(()=>$('#run-form[open] [type=submit]'));
  check($('#run-form').textContent.includes('网络'),'offline retry');
  status=404;click('#run-form [type=submit]');
  await wait(()=>$('#run-form').textContent.includes('已失效'));
  check(reads.length===2&&writes.length===1&&!$('#run-form').textContent.includes(target.name),'no fallback to another task');
  await closeForm('[data-do=close]');
  w.fetch=prior
 }
}
