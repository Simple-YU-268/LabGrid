'use strict';
(()=>{
 const $=id=>document.getElementById(id),query=new URLSearchParams(location.search);
 const name=$('office-name'),save=$('office-save'),analyze=$('office-analyze'),fork=$('office-fork'),versions=$('office-history');
 const status=t=>$('office-status').textContent=t;
 const date=t=>new Date(t+28800000).toISOString().slice(0,16).replace('T',' ');
 const doc=query.get('kind')==='doc',kind=doc?'doc':'sheet',label=doc?'文档':'工作簿';
 const home=doc?'/office.html?kind=doc':'/office.html';
 const link=id=>home+(doc?'&':'?')+'id='+encodeURIComponent(id);
 let meta={kind,version:0,links:[],origin:null},engine,last='',busy=false,leaving=false;
 const api=async(path,body,run)=>{
  const resource=path.split('?')[0],headers=run?{'X-Lab-Experiment':run}:{};
  const r=await labFetch('/api/'+path,body?{method:'POST',headers:{...headers,'Content-Type':'application/json','X-Lab-Action':resource},body:JSON.stringify(body)}:{headers});
  const result=await r.json().catch(()=>({}));
  if(!r.ok)throw Error(result.error||(r.status===413?'文件过大，请拆分。':'操作未完成，请重试。'));
  return result
 };
 function go(path){leaving=true;location.assign(path)}
 function trap(fn){
  return async e=>{
   if(busy)return;
   busy=true;
   const dialog=document.querySelector('dialog[open]'),alert=dialog?.querySelector('[role=alert]')||$('office-error');
   alert.textContent='';
   const controls=[save,analyze,fork,versions,name,$('app')];
   for(const el of controls)el.inert=true;
   try{await fn(e)}catch(error){
    const target=dialog&&!dialog.open?$('office-error'):alert;
    target.textContent=error.message;status('')
   }
   finally{busy=false;for(const el of controls)el.inert=false}
  }
 }
 function closeButtons(dialog){
  dialog.querySelector('[data-close]').onclick=()=>dialog.close()
 }
 const docs=doc?documentTools({api,trap,closeButtons,date,status}):null;
 async function library(){
  document.title=label+' · 发酵手记';
  $('office-new').href=home+(doc?'&':'?')+'new';
  $('office-new').textContent='新建'+label;
  for(const type of ['sheet','doc']){
   const tab=$(type+'-tab');
   tab.innerHTML=icon(type==='sheet'?'table':'file')+tab.textContent;
   if(type===kind)tab.setAttribute('aria-current','page')
  }
  const [{list},{list:templates}]=await Promise.all([api('office?kind='+kind),doc?api('office?kind=template'):{list:[]}]);
  const search=$('office-search'),toggle=$('office-trash'),box=$('office-list');
  search.placeholder='查找'+label;search.setAttribute('aria-label',search.placeholder);
  let trash=false;
  function draw(){
   toggle.setAttribute('aria-pressed',String(trash));
   const q=search.value.trim().toLowerCase();
   docs?.drawTemplates(templates,trash,q);
   const items=list.filter(r=>!!r.deleted===trash&&r.name.toLowerCase().includes(q));
   box.innerHTML=items.map(r=>{
    const text=safe(r.name)+'<small>v'+r.version+' · '+date(r.stamp)+'</small>';
    return `<div class="o-item">${icon(doc?'file':'table')}
     ${trash?'<span>'+text+'</span>':'<a href="'+link(r.id)+'">'+text+'</a>'}
     <button data-item="${safe(r.id)}" title="${trash?'恢复':'移入回收站'}" aria-label="${trash?'恢复':'回收'} ${safe(r.name)}">${icon(trash?'redo':'trash')}</button></div>`
   }).join('')||'<p class="o-empty">'+(trash?'没有匹配的已回收文件':list.length||q?'没有匹配的文件':doc?'新建文档，选择模板，或从实验报告生成副本。':'新建工作簿，或从数据表打开一份副本。')+'</p>'
  }
  $('office-templates').onclick=box.onclick=trap(async e=>{
   const b=e.target.closest('[data-item]');if(!b)return;
   const r=list.find(r=>r.id===b.dataset.item)||templates.find(r=>r.id===b.dataset.item);
   if(!trash&&!confirm('将「'+r.name+'」移入回收站？'))return;
   Object.assign(r,await api('office',{action:trash?'restore':'trash',id:r.id,version:r.version}));draw()
  });
  toggle.onclick=()=>{trash=!trash;draw()};search.oninput=draw;draw()
 }
 async function input(){
  const id=query.get('id');
  if(id){
   const {snapshot,...current}=await api('office?id='+encodeURIComponent(id));
   if(current.deleted||current.kind!==kind)throw Error('请从对应的文件列表打开，已回收文件需先恢复。');
   meta=current;return {snapshot}
  }
  if(doc)return docs.input(query,meta);
  for(const type of ['dataset','run','result']){
   const key=query.get(type);
   if(!key)continue;
   const path=({dataset:'datasets?id=',run:'datasets?source=',result:'results?id='})[type];
   const table=await api(path+encodeURIComponent(key));
   if(table.deleted||type==='run'&&!table.runId)throw Error('原始数据已不可用。');
   if(type==='run')table.rows=table.rows.filter(r=>r[3]==='已完成');
   const v=table.version||table.resultToken;
   if(query.has('v')&&String(v)!==query.get('v'))throw Error('来源已更新，请刷新数据表后重新打开。');
   meta.origin={type,id:key,...(v?{version:v}:{})};
   meta.links=table.links||[];meta.name=table.name.slice(0,100);
   return {table}
  }
  meta.name='未命名'+label;return {}
 }
 function fingerprint(snapshot=engine.model.save()){return JSON.stringify([name.value.trim(),snapshot])}
 function dirty(){return !!engine&&(engine.model.isCellEditing?.()||last!==fingerprint())}
 function versionLabel(){
  versions.hidden=!meta.id;
  status(meta.version?'上次保存 · v'+meta.version:'尚未保存');
  document.title=(meta.name||label)+' · 发酵手记'
 }
 async function persist(copy=false){
  await engine.settle();
  const title=name.value.trim();
  if(!title)throw Error('请填写名称。');
  const snapshot=engine.model.save(),next=fingerprint(snapshot);
  if(!copy&&meta.id&&next===last){versionLabel();return}
  const create=copy||!meta.id;
  const value=copy?title.slice(0,94)+' · 副本':title;
  status('正在保存…');
  const result=await api('office',{action:create?'create':'save',kind,id:create?undefined:meta.id,
    version:create?0:meta.version,name:value,snapshot,links:meta.links,origin:meta.origin});
  meta=result;name.value=result.name;
  last=fingerprint(snapshot);history.replaceState(null,'',link(meta.id));versionLabel()
 }
 async function historyPanel(){
  const d=$('office-versions');
  const {history}=await api('office?id='+encodeURIComponent(meta.id)+'&history');
  const action={save:'保存',create:'创建',revert:'恢复版本',trash:'回收',restore:'移出回收站'};
  d.innerHTML='<div class="o-tools"><h2>历史版本</h2><button data-close>关闭</button></div><p role="alert"></p>'+
   history.map(r=>`<div class="o-item"><span>v${r.version} · ${action[r.action]}<small>${date(r.stamp)} · ${safe(r.actor)}</small></span>
   ${r.version===meta.version?'当前':r.version<meta.version&&!r.deleted?'<button data-revert="'+r.version+'">恢复</button>':''}</div>`).join('');
  closeButtons(d);
  d.onclick=trap(async e=>{
   const target=Number(e.target.closest('[data-revert]')?.dataset.revert);
   if(!target||!confirm('恢复 v'+target+' 并生成新版本？未保存的修改会丢失。'))return;
   await api('office',{action:'revert',version:meta.version,id:meta.id,target});
   go(link(meta.id))
  });
  d.showModal()
 }
 async function publish(){
  await engine.settle();
  const d=$('publish-dialog'),form=d.querySelector('form'),range=form.elements.range;
  form.elements.title.value=(name.value.trim().slice(0,92)+' · 分析');
  range.value='all';let table;
  const project=()=>{
   const alert=d.querySelector('[role=alert]');
   alert.textContent='';$('publish-count').textContent='';table=null;
   try{
    table=engine.toDataset(range.value==='selection');
    $('publish-count').textContent=table.rows.length+' 行 · '+table.columns.length+' 列'
   }catch(e){alert.textContent=e.message}
   form.querySelector('[type=submit]').disabled=!table
  };
  range.onchange=project;project();
  closeButtons(d);
  form.onsubmit=e=>{
   e.preventDefault();
   trap(async()=>{
    if(!table)return;
    await persist();
    const result=await api('datasets',{action:'create',version:0,...table,name:form.elements.title.value.trim(),
     links:meta.links,description:'工作簿「'+meta.name+'」 v'+meta.version+' · '+(range.value==='all'?'整表':'选区')+' · '+meta.id});
    go('/?dataset='+encodeURIComponent(result.id)+'#data')
   })()
  };
  d.showModal()
 }
 async function editor(){
  $('office-main').hidden=true;$('office-edit').hidden=false;$('office-new').hidden=true;
  $('office-back').href=home;
  $('office-back').textContent='‹ '+label;
  if(doc){
   analyze.textContent='插入结果';
   fork.title='文档选项';fork.setAttribute('aria-label',fork.title)
  }
  fork.innerHTML=icon(doc?'more':'copy');versions.innerHTML=icon('history');
  name.disabled=true;
  status('正在打开…');
  const data=await input();
  name.value=meta.name;
  const css=document.createElement('link');css.rel='stylesheet';css.href='/univer/'+kind+'.css';
  const styled=new Promise((resolve,reject)=>{css.onload=resolve;css.onerror=()=>reject(Error('编辑器未构建，请检查服务版本。'))});
  document.head.append(css);
  const [module]=await Promise.all([import('/univer/'+kind+'.js'),styled]);
  engine=await module.mount({...data,name:meta.name});
  last=fingerprint();versionLabel();
  $('office-hint').textContent=(meta.origin?'独立副本，修改不影响来源。':'')+
   (doc?'插入的结果保留当时的数值。':'')+
   (innerWidth<760?'左右滑动查看。':doc?'':'首行填写列名和单位，例如「长度 [mm]」。选择整表或选区即可分析。');
  save.disabled=analyze.disabled=fork.disabled=name.disabled=false;
  save.onclick=trap(()=>persist());fork.onclick=trap(()=>doc?docs.actions(engine,name,()=>persist(true)):persist(true));
  versions.onclick=trap(historyPanel);
  analyze.onclick=trap(doc?()=>docs.insert(engine):publish);
  const changed=()=>{if(!busy)status('尚未保存')};
  name.oninput=changed;
  const changes=engine.onEdit(changed);
  document.addEventListener('keydown',e=>{
   if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){
    e.preventDefault();e.stopPropagation();if(!document.querySelector('dialog[open]'))save.click()
   }
  },true);
  addEventListener('beforeunload',e=>{if(!leaving&&dirty()){e.preventDefault();e.returnValue=true}});
  addEventListener('pagehide',()=>{changes.dispose();engine.dispose()},{once:true})
 }
 const editing=['new','id','template','dataset','run','result'].some(k=>query.has(k));
 (editing?editor():library()).catch(e=>{
  status('');$('office-error').textContent=e.message;
  if(!engine)$('office-frame').hidden=true
 })
})();
