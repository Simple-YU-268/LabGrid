'use strict';
// The comparison may be a saved snapshot. Never substitute a newer record for
// its original readings, even when the live experiment has since been edited.
const LabReviewSource=(()=>{
 const {stamp}=LabExport;
 const fmt=v=>Number.isFinite(v)?String(+v.toPrecision(7)):'—';
 const status={done:'已完成',open:'草稿',skip:'已跳过'};
 const unit=m=>m.unit?' '+safe(m.unit):'';
 const flag=v=>v.flagged?'<span class="rs-flag">'+icon('flag')+' 异常</span>':'';
 const observed=row=>row.observed?safe(row.observed.replace('T',' ')):'未填观测时间';

 // Text is immediate. Replacing the status also removes its delayed animation.
 function reading(status,label){
  status.textContent=label;
  status.insertAdjacentHTML('beforeend','<span class="rs-flow" aria-hidden="true"><i></i><i></i><i></i></span>')
 }

 function details(batch,metric,value){
  const samples=metric.type==='samples',suffix=unit(metric);
  let source='';
  if(samples){
   // Match the chart's running mean per sample. IDs are text, including zeros.
   const groups=new Map();
   for(const row of value.readings){
    if(row.group!==metric.group||row.value===''||!row.sample||!Number.isFinite(+row.value))continue;
    if(!groups.has(row.sample))groups.set(row.sample,{rows:[],mean:0});
    const sample=groups.get(row.sample);
    sample.rows.push(row);
    sample.mean+=(+row.value-sample.mean)/sample.rows.length
   }
   for(const [sample,{mean,rows}] of groups){
    source+='<section class="rs-sample"><h3 class="rs-pair"><span>样品 '+safe(sample)+'</span><span>均值 '+fmt(mean)+suffix+'</span></h3>'+
     rows.map(row=>'<div class="rs-pair"><div>'+(row.repeat?'重复 '+safe(row.repeat):'原始读数')+
      '<small>'+observed(row)+'</small></div><b>'+safe(row.value)+suffix+'</b></div>').join('')+'</section>'
   }
  }else{
   const row=value.readings[0];
   if(row)source='<div class="rs-pair"><span>原始读数</span><b>'+safe(row.value)+suffix+'</b></div>'
  }
  return `<div class="rs-context">
    <small>${safe(batch.project)} / ${safe(batch.name)}</small>
    <h3>${safe(metric.step)} · 第 ${safe(metric.round)} 轮${samples?' · '+(metric.group?'组别 '+safe(metric.group):'未分组'):''}</h3>
   </div>
   <section class="rs-result">
    <div class="rs-pair"><b>${safe(metric.label)}</b><strong>${fmt(value.mean)}${suffix}</strong></div>
    ${samples?`<p>样品等权均值 · ${safe(value.n)} 个样品 · ${safe(value.rows)} 行</p>
      <small>同编号的重复读数先取均值，每个样品权重相同。</small>`:'<p>单值</p>'}
   </section>
   <div class="rs-pair"><div>记录 v${safe(value.version)} ${flag(value)}
    <small>${stamp(value.stamp)} · 北京时间</small></div>
    <button type="button" class="action" data-rs-history>${icon('history')}原记录</button>
   </div>
   ${source||'<p class="sub">没有可核对的原始读数。</p>'}`
 }

 // Look up a field within each revision by its stable ID. Show that revision's
 // own label, unit and groups so schema or roster changes are never relabelled.
 function revision(r,value){
  const chosen=r.version===value.version&&r.stamp===value.stamp;
  const field=r.fields?.find(f=>f.id===value.fieldId);
  const v=field&&Object.hasOwn(r.values||{},field.id)?r.values[field.id]:null;
  let cells='';
  if(field?.type==='samples'&&Array.isArray(v)){
   cells=v.map(row=>'<div class="rs-pair"><div>'+[row.group,'样品 '+row.sample,row.repeat&&'重复 '+row.repeat].filter(Boolean).map(safe).join(' · ')+
    '<small>'+observed(row)+'</small></div><b>'+(row.value===''?'—':safe(row.value)+unit(field))+'</b></div>').join('')
  }else if(field?.type==='number'&&v!=null&&v!=='')cells='<p>'+safe(v)+unit(field)+'</p>';
  return `<details class="rs-revision" ${chosen?'open data-rs-origin':''}>
   <summary><span>v${safe(r.version)} · ${status[r.status]||'历史记录'}${chosen?' · 本次采用':''} ${flag(r)}
    <small>${stamp(r.stamp)} · ${safe(r.actor)}</small></span>${icon('downArrow')}</summary>
   <div class="rs-body">
    <b>${safe(r.title)}</b>
    ${r.reason?'<p class="rs-reason">原因　'+safe(r.reason)+'</p>':''}
    ${r.note?'<p>备注　'+safe(r.note)+'</p>':''}
    ${r.actualStart&&r.actualEnd?'<small>实际起止　'+safe(r.actualStart.replace('T',' '))+' – '+safe(r.actualEnd.replace('T',' '))+'</small>':''}
    ${cells?'<h3>'+safe(field.label)+'</h3>'+cells:'<small>此版本没有该指标的读数。</small>'}
   </div>
  </details>`
 }

 // The endpoint paginates by execution row ID, not by the per-task version.
 // Seek the comparison version automatically. Bound each interaction in case
 // an old saved snapshot is hundreds of revisions behind.
 async function historyPage(batch,value,signal,before=null,found=false){
  const records=[];
  const q=new URLSearchParams({records:batch.id,task:value.task});
  for(let page=0;page<5;page++){
   if(before!=null)q.set('before',before);
   const response=await labFetch('/api/experiments?'+q,{cache:'no-store',signal});
   if(response.status===404)throw Error('原实验已移除或无法访问。');
   if(!response.ok)throw Error('暂时无法读取原记录。');
   const {history,more}=await response.json();
   if(!Array.isArray(history)||more&&!history.length)throw Error('记录分页异常。');
   for(const r of history){
    if(r.experiment!==batch.id||r.task!==value.task||!Number.isSafeInteger(r.id)||before!=null&&r.id>=before)
     throw Error('无法核对本轮记录。');
    if(r.version===value.version&&r.stamp===value.stamp)found=true;
    records.push(r);before=r.id
   }
   if(!more){before=null;break}
   if(found||history.at(-1).version<=value.version)break
  }
  return {records,before,found}
 }

 function open({batch,metric,value,trigger}){
  const dialog=document.createElement('dialog');
  dialog.id='review-source';
  dialog.setAttribute('aria-labelledby','rs-title');
  dialog.innerHTML=`<div class="rs-head">
    <button type="button" data-rs-back class="btn only ghost" aria-label="返回读数来源" hidden>${icon('left')}</button>
    <h2 id="rs-title">读数来源</h2>
    <button type="button" data-rs-close autofocus class="btn only ghost" aria-label="关闭读数来源">${icon('x')}</button>
   </div>
   <div class="rs-pane" data-rs-details>${details(batch,metric,value)}</div>
   <div class="rs-pane" data-rs-versions hidden>
    <b>${safe(batch.name)} · ${safe(metric.step)} · 第 ${safe(metric.round)} 轮</b>
    <small>记录时间为北京时间 · 本次采用 v${safe(value.version)}</small>
    <div data-rs-list></div>
    <p class="sub" role="status"></p>
    <button type="button" class="action" data-rs-more hidden>更早的版本</button>
   </div>`;
  const el=s=>dialog.querySelector(s);
  const close=el('[data-rs-close]'),back=el('[data-rs-back]'),history=el('[data-rs-history]');
  const title=el('h2'),more=el('[data-rs-more]'),message=el('[role=status]'),list=el('[data-rs-list]');
  const summary=el('[data-rs-details]'),versions=el('[data-rs-versions]');
  let controller,before=null,found=false;
  function display(showHistory){
   summary.hidden=showHistory;
   versions.hidden=back.hidden=!showHistory;
   title.textContent=showHistory?'本轮原记录':'读数来源';
   (showHistory?back:history).focus({preventScroll:true})
  }
  async function load(){
   if(controller)return;
   const request=controller=new AbortController();
   const timer=setTimeout(()=>request.abort(),16000);
   more.hidden=true;reading(message,'正在读取原记录');
   try{
    const page=await historyPage(batch,value,request.signal,before,found);
    if(controller!==request||!dialog.open)return;
    const initial=!found;
    const first=page.records.find(r=>r.version===value.version&&r.stamp===value.stamp);
    if(first)list.insertAdjacentHTML('afterbegin',revision(first,value));
    list.insertAdjacentHTML('beforeend',page.records.filter(r=>r!==first).map(r=>revision(r,value)).join(''));
    before=page.before;found=page.found;
    if(initial&&found)versions.scrollTop=0;
    message.textContent=found?'':before?'尚未定位到本次采用的版本。':'未找到本次采用的版本，已保留复盘明细。';
    more.textContent=found?'更早的版本':'继续查找';
    more.hidden=before==null
   }catch(error){
    if(controller!==request||!dialog.open)return;
    message.textContent=request.signal.aborted?'读取超时。':error.name==='TypeError'?'请检查网络连接。':error.message;
    more.textContent='重试';more.hidden=false
   }finally{clearTimeout(timer);if(controller===request)controller=null}
  }
  history.onclick=()=>{display(true);if(!list.childElementCount)load()};
  back.onclick=()=>{
   if(controller){
    controller.abort();controller=null;
    message.textContent='';more.hidden=before==null
   }
   display(false)
  };
  more.onclick=load;
  close.onclick=()=>dialog.close();
  dialog.onclick=e=>{
   if(e.target!==dialog)return;
   const box=dialog.getBoundingClientRect();
   if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom)dialog.close()
  };
  dialog.onclose=()=>{
   controller?.abort();dialog.remove();
   if(trigger?.isConnected)trigger.focus({preventScroll:true})
  };
  document.body.append(dialog);
  dialog.showModal()
 }
 return {open,details,revision,historyPage,reading}
})();
