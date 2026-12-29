'use strict';
// Use the same account, revision history and recovery paths as workbooks.
// Templates are independent snapshots. Instantiating one always creates a copy.
function documentTools({api,trap,closeButtons,date,status}){
 const $=id=>document.getElementById(id);
 const base='/office.html?kind=doc';
 const templates={weekly:'实验周报',plan:'实验计划'};
 async function input(query,meta){
  const template=query.get('template'),run=query.get('run'),id=query.get('result');
  if(template){
   if(Object.hasOwn(templates,template)){
    meta.name=templates[template];return {template}
   }
   const source=await api('office?kind=template&id='+encodeURIComponent(template));
   if(source.deleted)throw Error('模板已回收，请先恢复。');
   meta.name=source.name;
   meta.origin={type:'template',id:source.id,version:source.version};
   return {snapshot:source.snapshot}
  }
  if(run){
   const report=await api('report',null,run);
   if(report.run.id!==run)throw Error('找不到这个实验，请重新打开报告。');
   meta.name=report.run.name.slice(0,90)+' · 实验报告';
   meta.origin={type:'run',id:run};meta.links=[run];
   return {report}
  }
  if(id){
   const result=await api('results?id='+encodeURIComponent(id));
   meta.name=result.name.slice(0,90)+' · 分析记录';meta.origin={type:'result',id};
   return {result}
  }
  meta.name='未命名文档';return {}
 }
 function drawTemplates(list,trash,search){
  const box=$('office-templates');
  const items=list.filter(r=>!!r.deleted===trash&&r.name.toLowerCase().includes(search));
  box.hidden=(trash||!!search)&&!items.length;
  const label=trash?'恢复':'移入回收站';
  const builtins=Object.entries(templates).map(([k,t])=>
   `<a class="o-btn" href="${base}&amp;template=${k}">${icon(k==='weekly'?'cal':'flow')}${t}</a>`).join('');
  const saved=items.map(r=>{
   const text=safe(r.name)+'<small>'+date(r.stamp)+'</small>';
   return `<div class="o-item">${icon('copy')}
    ${trash?'<span>'+text+'</span>':`<a href="${base}&amp;template=${encodeURIComponent(r.id)}" data-template-id="${safe(r.id)}" title="套用模板">${text}</a>`}
    <button data-item="${safe(r.id)}" title="${label}" aria-label="${label} ${safe(r.name)}">${icon(trash?'redo':'trash')}</button></div>`
  }).join('');
  box.innerHTML=(!trash&&!search?`<div class="o-actions">${builtins}</div>`:'')+
   (items.length?`<details ${items.length<=3||search?'open':''}><summary>我的模板 · ${items.length}</summary>${saved}</details>`:'')
 }
 async function insert(engine){
  await engine.settle();
  const {results}=await api('results'),dialog=$('doc-results');
  dialog.innerHTML='<div class="o-tools"><h2 id="insert-title">插入已存结果</h2><button data-close>取消</button></div><p role="alert"></p>'+
   (results.length?'<p>将结果与来源追加到文末。原分析保持不变。</p><input type="search" aria-label="查找结果" placeholder="查找结果或数据来源"><section></section>':
    '<p>在「数据」中打开图表，点「保存本次结果」后即可插入。</p>');
  closeButtons(dialog);
  const search=dialog.querySelector('input');
  if(search){
   const draw=()=>{
    const q=search.value.trim().toLowerCase();
    dialog.querySelector('section').innerHTML=results.filter(r=>(r.name+' '+r.sourceName).toLowerCase().includes(q)).map(r=>
     `<button class="o-choice" data-insert="${safe(r.id)}">${icon('chart')}<span>${safe(r.name)}<small>${safe(r.sourceName)} · ${date(r.stamp)}</small></span></button>`).join('')||'<p>没有匹配的结果。</p>'
   };
   search.oninput=draw;draw()
  }
  dialog.onclick=trap(async e=>{
   const id=e.target.closest('[data-insert]')?.dataset.insert;
   if(!id)return;
   const result=await api('results?id='+encodeURIComponent(id));
   await engine.appendResult(result);
   dialog.close();status('已追加到文末 · 尚未保存')
  });
  dialog.showModal()
 }
 function actions(engine,name,copy){
  const dialog=$('doc-actions');
  dialog.innerHTML=`<div class="o-tools"><h2 id="doc-title">文档选项</h2><button data-close>关闭</button></div><p role="alert"></p>
   <button class="o-choice" data-copy>${icon('copy')}另存为副本</button>
   <button class="o-choice" data-template-save>${icon('book')}存为模板</button>
   <button class="o-choice" data-text>${icon('down')}导出纯文本</button>`;
  closeButtons(dialog);
  dialog.querySelector('[data-copy]').onclick=trap(async()=>{await copy();dialog.close()});
  dialog.querySelector('[data-text]').onclick=trap(async()=>{
   await engine.settle();
   const text=engine.model.save().body.dataStream.replace(/\r\n?/g,'\n').replace(/[\x00-\x08\x0b-\x1f]/g,'');
   const a=document.createElement('a');
   a.download=(name.value.trim()||'实验文档').replace(/[\\/:*?"<>|]/g,'-')+'.txt';
   a.href=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));
   a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);dialog.close()
  });
  dialog.querySelector('[data-template-save]').onclick=()=>{
   dialog.innerHTML=`<form><h2 id="doc-title">存为模板</h2>
    <label>模板名称<input name="title" required maxlength="100"></label>
    <p>模板会保留当前正文和数据。请先移除不想复用的内容。原文档需单独保存。</p>
    <p role="alert"></p><div class="o-actions"><button type="button" data-close>取消</button><button class="o-primary" type="submit">保存模板</button></div></form>`;
   closeButtons(dialog);
   const form=dialog.querySelector('form');
   form.elements.title.value=name.value.trim();form.elements.title.select();
   form.onsubmit=e=>{
    e.preventDefault();
    trap(async()=>{
     await engine.settle();
     await api('office',{action:'create',kind:'template',version:0,name:form.elements.title.value.trim(),snapshot:engine.model.save()});
     dialog.close();status('已存入「我的模板」')
    })()
   }
  };
  dialog.showModal()
 }
 return {input,drawTemplates,insert,actions}
}
