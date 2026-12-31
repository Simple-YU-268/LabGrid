'use strict';
const safe=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
(()=>{
 const $=id=>document.getElementById(id),dialog=$('modal'),identity=document.body.dataset;
 // A cached home page cannot resolve a reminder against the signed-in account.
 // Keep offline edits intact and retry the original token only on user request.
 if(!identity.scope){
  const notice=document.createElement('p');notice.setAttribute('role','alert');
  const timers=()=>{
   notice.textContent='计时器需要联网查看。';
   const link=document.createElement('a');link.textContent='重新打开计时器';
   link.href=(location.pathname==='/'?'/dashboard.html':'/')+'?timers=1';
   notice.append(link);$('message').before(notice)
  };
  const explain=token=>{
   notice.textContent='请联网后核对提醒对应的轮次。';
   if(typeof token==='string'&&/^[0-9a-f]{32}$/.test(token)){
    const link=document.createElement('a');link.textContent='重新打开提醒';
    link.href=(location.pathname==='/'?'/dashboard.html':'/')+'#step='+token;notice.append(link)
   }
   $('message').before(notice)
  };
  if(location.hash.startsWith('#step='))explain(location.hash.slice(6));
  else if(location.search==='?timers=1')timers();
  navigator.serviceWorker?.addEventListener('message',e=>{
   if(e.data?.type==='open-step')explain(e.data.token);
   else if(e.data?.type==='open-timers')timers()
  })
 }
 const when=t=>new Date(t+28800000).toISOString().slice(0,16),stamp=t=>when(t).replace('T',' ');
 const btn=(act,label,icon,cls='',attrs='')=>`<button type="button" data-do="${act}" class="${cls}" ${attrs}>${safe(label)}</button>`;
 const options=(list,v)=>list.map(([id,name])=>`<option value="${safe(id)}" ${id===v?'selected':''}>${safe(name)}</option>`).join('');
 const {control,readAnswers,bind}=recordInputs({$,btn,options,dialog,now:Date.now,when});
 const statuses=[['open','待完成'],['done','完成'],['skip','跳过']];
 let vault,create=false,busy=false,runs=[],selected='',dirty=false;
 const notify=(msg,warning=false)=>{
  $('message').classList.toggle('warning',warning);
  $('message').textContent=msg
 };
 const index=(a,label,i,cls)=>btn(a,label,'',cls,'data-index="'+i+'"');
 const pack=id=>vault.state.packs.find(p=>p.id===id);
 // Derive the label from the local pack, never rewrite queued mutations.
 const labels=new Map(),repeated=new Set();
 function indexRuns(items){
  const names=new Set(),groups=new Map();
  labels.clear();repeated.clear();
  for(const p of items){
   if(names.has(p.name))repeated.add(p.name);
   names.add(p.name);
   const label=(p.project?p.project+' / ':'')+p.name;
   if(!groups.has(label))groups.set(label,[]);
   groups.get(label).push(p.id)
  }
  for(const [label,ids] of groups){
   const size=new Set(ids.map(id=>id.slice(0,8))).size===ids.length?8:undefined;
   for(const id of ids)labels.set(id,label+(ids.length>1?' · '+id.slice(0,size):''))
  }
 }
 const jobLabel=job=>labels.get(job.body.id)||job.name+' · '+job.body.id;
 const node=(p,i)=>p.nodes.find(n=>n.key===i.step);
 function answer(p,i){
  const a=p.answers.find(a=>a.key===i.key);
  // v5.15.0 packs only carry actual times as milliseconds on the task.
  if(a&&!a.actualStart&&Number.isFinite(i.actualStart)&&Number.isFinite(i.actualEnd))
   return {...a,actualStart:when(i.actualStart),actualEnd:when(i.actualEnd)};
  return a
 }
 const elapsed=(start,end)=>(Date.parse(end+':00+08:00')-Date.parse(start+':00+08:00'))/60000;
 const save=patch=>vault.save({...vault.state,...patch});
 const sendError=e=>e.status||e.name==='Error'?e.message:'连接中断，已保存的本机内容会在下次同步时重试。';
 function network(){
  $('network').textContent=navigator.onLine?'网络可用':'离线';
 }
 function render(){
  network();
  if(!vault)return;
  const {user,packs,jobs}=vault.state;
  const cached=new Set(packs.map(p=>p.id)),available=runs.filter(r=>!cached.has(r.id));
  indexRuns([...packs,...available]);
  $('gate').hidden=true;
  $('lock').hidden=$('sync').hidden=$('book').hidden=false;
  $('status').textContent=user+' · '+(busy?'处理中…':jobs.length?'待同步 '+jobs.length+' 条':'没有待同步内容');
  const q=$('queue');
  q.hidden=!jobs.length;
  q.innerHTML='<h2>待同步 · '+jobs.length+'</h2>'+jobs.map((j,k)=>`<article>
   <b>${safe(j.title)}</b><small>${safe(jobLabel(j))} · ${stamp(j.body.captured)}</small>
   ${j.error?`<p class="warning">${safe(j.error)}</p>`:''}
   <div class="row">${index('review',j.error?'核对内容':'查看',k)}${index('download','导出本机内容',k)}</div></article>`).join('');
  if(!pack(selected))selected=packs[0]?.id;
  const prev=$('runs').value;
  $('runs').innerHTML=options(available.map(r=>[r.id,labels.get(r.id)]),prev)||'<option value="">暂无可添加的实验</option>';
  $('add').disabled=!available.length||!navigator.onLine;
  $('tabs').innerHTML=packs.map((p,k)=>btn('select',repeated.has(p.name)?labels.get(p.id):p.name,'','',`data-index="${k}" aria-pressed="${selected===p.id}"`)).join('');
  const p=pack(selected);
  if(!p){$('work').innerHTML='<section>请联网选择实验并保存。断网后可查看任务、填写记录和添加图片。</section>';return}
  $('work').innerHTML=`<section><small>${safe(p.project)} · 副本更新于 ${stamp(p.saved)}</small>
   <h2>${safe(p.name)}</h2><div class="row">${p.canNote?btn('note','＋ 快速日志'):''}${btn('photo','＋ 实验图片')}${btn('remove','移除副本')}</div>
   ${p.items.map((i,k)=>{
    const a=answer(p,i),pending=jobs.some(j=>j.body.id===p.id&&j.body.key===i.key&&j.body.action==='record');
    return `<article><small>${stamp(i.start)} · ${pending?'待同步':safe(new Map(statuses).get(i.status))}${i.flagged?' · 异常':''}</small>
     <b>${safe(i.title)}</b><p>${safe(node(p,i)?.details)}</p>
     ${a?`<details><summary>已同步记录 · v${i.revision}</summary>${describe(a,a.fields)}</details>`:''}
     <div class="row">${index('record',pending?'查看待同步记录':i.done?'更正记录':'填写记录',k,'primary')}${index('photo','添加图片',k)}</div></article>`
   }).join('')||'<p>当前没有流程任务。</p>'}</section>
   ${p.logs.length?`<section><h2>最近日志</h2>${p.logs.slice().reverse().map(l=>`<article><small>${safe(l.when||l.recorded)}</small>${safe(l.text)}</article>`).join('')}</section>`:''}`
 }
 function describe(b,fields=[]){
  const lines=fields.map(f=>{
   const value=b.values?.[f.id];
   if(f.type==='samples')return f.label+(value?.length?sampleText(value,f.unit):'　—');
   const display=f.type==='table'&&Array.isArray(value)?[f.options.join(' | '),...value.map(row=>row.join(' | '))].join('\n'):
    Array.isArray(value)?value.join('、'):typeof value==='boolean'?value?'已勾选':'未勾选':value;
   return f.label+'　'+(display||'—')+(f.unit?' '+f.unit:'')
  });
  if(b.actualStart&&b.actualEnd)lines.push('实际起止　'+b.actualStart.replace('T',' ')+' – '+b.actualEnd.replace('T',' ')+' · '+elapsed(b.actualStart,b.actualEnd)+' 分钟');
  else if(b.actualStart===''&&b.actualEnd==='')lines.push('实际起止　清空');
  return '<pre>'+safe([...lines,new Map(statuses).get(b.status),b.flagged?'异常':'',b.note,b.reason,b.text,b.caption,b.filename].filter(Boolean).join('\n')||'（空）')+'</pre>'
 }
 async function exclusive(work){
  if(busy)return;
  busy=true;notify('');$('sync').disabled=$('enter').disabled=true;
  try{
   if(vault)$('status').textContent='正在处理…';
   await work()
  }catch(e){
   if(dialog.open&&$('run-error'))$('run-error').textContent=sendError(e);
   else notify(sendError(e))
  }finally{busy=false;$('sync').disabled=$('enter').disabled=false;render()}
 }
 async function api(url,init={}){
  const headers={'X-Lab-Scope':vault.state.scope,...init.headers};
  const res=await fetch('/api/'+url,{...init,headers,cache:'no-store',signal:AbortSignal.timeout(init.body?30000:10000)});
  if(res.headers.get('X-Lab-Session')==='changed'&&identity.scope){lock();throw Error('请重新登录。')}
  const data=await res.json().catch(()=>null);
  if(!res.ok||!data)throw Object.assign(Error(data?.error||'服务器未确认，请重试。'),{status:res.status});
  return data
 }
 const getPack=id=>api('field?id='+encodeURIComponent(id));
 function photoBlob(b){
  return new Blob([Uint8Array.from(atob(b.image),x=>x.charCodeAt(0))],{type:'application/octet-stream'})
 }
 async function submit(b){
  if(b.action!=='photo')return api('field',{method:'POST',headers:{'Content-Type':'application/json','X-Lab-Action':'field'},body:JSON.stringify(b)});
  const file=new FormData();
  file.set('file',photoBlob(b),b.filename);
  for(const k of ['mutation','caption','task','draftVersion'])file.set(k,b[k]);
  return api('attachments',{method:'POST',headers:{'X-Lab-Experiment':b.id,'X-Lab-Action':'upload'},body:file})
 }
 async function sync(){
  if(!navigator.onLine||!vault||dialog.open)return;
  runs=(await api('experiments')).runs.filter(r=>!r.deleted&&r.state==='active');
  const errors=[];
  for(const job of vault.state.jobs){
   if(job.blocked)continue;
   await vault.assertCurrent();
   let next;
   try{
    const receipt=await submit(job.body);
    if(!receipt.ok)throw Error('未收到同步回执。');
    next=vault.state.jobs.filter(j=>j!==job);
   }catch(e){
    if(![400,404,409,413,423].includes(e.status))throw e;
    next=vault.state.jobs.map(j=>j===job?{...j,error:e.message,blocked:[400,409,413].includes(e.status)}:j)
   }
   await save({jobs:next})
  }
  const packs=[];
  for(const p of vault.state.packs){
   try{packs.push(await getPack(p.id))}
   catch(e){
    if(![404,423].includes(e.status))throw e;
    errors.push(labels.get(p.id)+' · '+e.message);packs.push(p)
   }
  }
  if(packs.length)await save({packs});
  notify(errors.join('　')||(vault.state.jobs.length?'部分内容仍待同步，请查看下方提示。':''),!errors.length)
 }
 const retry=()=>{if(vault&&!dialog.open&&navigator.onLine&&!document.hidden)return exclusive(sync)};
 function lock(){
  dirty=false;vault=null;reviewing=null;
  $('book').replaceChildren();dialog.replaceChildren();$('status').textContent='已锁定';
  location.reload()
 }
 $('user').value=identity.username||'';
 $('user').readOnly=!!identity.username;
 $('login').hidden=!!identity.scope;
 $('mode').hidden=!identity.scope;
 $('mode').onclick=()=>{
  create=!create;
  $('again').hidden=!create;$('repeat').required=create;
  $('mode').textContent=create?'已有副本':'首次启用';
  $('enter').textContent=create?'启用离线记录':'解锁本机副本'
 };
 $('unlock').onsubmit=e=>{
  e.preventDefault();
  exclusive(async()=>{
   const phrase=$('phrase').value;
   if(create&&phrase!==$('repeat').value)throw Error('两次口令不同。');
   vault=await FieldStore.open($('user').value.trim().toLowerCase(),phrase,identity.scope,create);
   $('phrase').value=$('repeat').value='';
   if(create)navigator.storage?.persist?.().catch(()=>{});
   render();await sync()
  })
 };
 $('lock').onclick=lock;
 $('sync').onclick=retry;
 $('clear').onclick=()=>exclusive(async()=>{
  if(!confirm('移除当前账号在此设备的全部离线副本？服务器数据不受影响。'))return;
  await vault.clear();lock()
 });
 $('add').onclick=()=>exclusive(async()=>{
  const id=$('runs').value;if(!id||pack(id))return;
  const p=await getPack(id);await save({packs:[...vault.state.packs,p]});selected=id
 });
 function close(){dirty=false;reviewing=null;dialog.close();dialog.replaceChildren()}
 function cancel(){if(!busy&&(!dirty||confirm('放弃尚未保存的内容？')))close()}
 function show(title,html){
  dialog.innerHTML=`<div class="between"><h2 id="field-title">${safe(title)}</h2>${btn('cancel','关闭')}</div>${html}<p id="run-error" role="alert"></p>`;
  if(!dialog.open)dialog.showModal()
 }
 // Include unsynced earlier rounds of this step, never their readings or times.
 function roster(p,i,f){
  const [draft,step,round]=JSON.parse(i.key);
  for(let j=round-1;j>=0;j--){
   const key=JSON.stringify([draft,step,j]);
   const local=vault.state.jobs.find(job=>job.body.id===p.id&&job.body.key===key&&job.body.action==='record');
   if(local&&!local.blocked&&local.body.status!=='skip'&&local.body.draftVersion===p.draftVersion){
    const prior=local.body.values[f.id];
    if(prior?.length)return prior.map(({id,group,sample,repeat})=>({id,group,sample,repeat,value:'',observed:''}))
   }
   if(p.answers.some(a=>a.key===key&&a.values[f.id]?.length)&&p.items.some(item=>item.key===key&&item.status!=='skip'))break
  }
  return i.roster
 }
 function bindRecord(form,previous,correction){
  const {status,reason,actualStart:start,actualEnd:end}=form.elements;
  const panel=$('actual-time'),hint=$('time-hint'),clear=$('time-clear');
  function update(){
   const done=status.value==='done',filled=start.value||end.value;
   reason.required=!!correction||status.value==='skip';
   reason.parentElement.hidden=!reason.required&&!reason.value;
   panel.hidden=start.disabled=end.disabled=!done;
   hint.hidden=done||(!filled&&!previous&&status.value==='skip');
   hint.textContent=filled||previous?'仅完成记录保留实际起止，本次保存将移除时间。':'选择「完成」后可补录实际起止。';
   clear.hidden=!filled;
   const minutes=elapsed(start.value,end.value);
   $('time-summary').textContent=!filled?(previous?'将清空':'选填'):
    minutes>0&&minutes<=525600?minutes+' 分钟':'请核对时间'
  }
  status.onchange=panel.oninput=()=>{$('run-error').textContent='';update()};
  clear.onclick=()=>{start.value=end.value='';start.dispatchEvent(new Event('input',{bubbles:true}));start.focus()};
  start.oninvalid=end.oninvalid=()=>{panel.open=true};
  update()
 }
 function edit(action,p,i,old){
  const fields=i?node(p,i).fields:[],latest=i&&answer(p,i),prior=old?.body||latest||{};
  // An omitted pair preserves server times. An explicit empty pair clears
  // them, including when a queued correction is reopened after a conflict.
  const times=prior.actualStart===undefined?latest||{}:prior;
  const changed=i&&prior.fields&&JSON.stringify(prior.fields)!==JSON.stringify(fields);
  const correction=old&&i&&(old.body.base!==i.revision||old.body.draftVersion!==p.draftVersion);
  const html=action==='record'?`
   <small>${safe(node(p,i).details)} · ${stamp(i.start)} 北京时间</small>
   ${changed?'<p class="warning">表单已变更，原字段保留在历史中，请重新填写。</p>':''}
   ${correction?'<p class="warning">请核对本机内容，将以新版本提交并保留原历史。</p>':''}
   ${fields.map((f,n)=>control(f,changed?undefined:prior.values?.[f.id]??(f.type==='samples'&&!i.revision?roster(p,i,f):undefined),n)).join('')}
   <label>现场备注<textarea name="note" maxlength="2000">${safe(prior.note)}</textarea></label>
   <label class="flex"><input type="checkbox" name="flagged" ${prior.flagged?'checked':''}>标记异常</label>
   <label>处理方式<select name="status">${options(statuses,prior.status||i.status)}</select></label>
   <small id="time-hint"></small>
   <details id="actual-time">
    <summary>实际起止 · <span id="time-summary" aria-live="polite"></span></summary>
    <div class="time-pair">
     <label>实际开始<input type="datetime-local" name="actualStart" min="2020-01-01T00:00" max="2100-12-31T23:59" value="${safe(times.actualStart)}"></label>
     <label>实际结束<input type="datetime-local" name="actualEnd" min="2020-01-01T00:00" max="2100-12-31T23:59" value="${safe(times.actualEnd)}"></label>
    </div>
    <div class="between"><small>北京时间 · 留空不计耗时</small><button type="button" id="time-clear">清空起止</button></div>
   </details>
   <label>更正或跳过原因<textarea name="reason" maxlength="500">${safe(prior.reason)}</textarea></label>`:
   action==='photo'?`<label>选择图片 · 单张最多 12 MiB<input type="file" name="file" accept="image/*" required></label>
    <label>图片说明<input name="caption" maxlength="500"></label>`:
   `<label>快速日志<textarea name="text" rows="5" maxlength="2000" required>${safe(prior.text)}</textarea></label>`;
  const title=i?.title||(action==='note'?'快速日志':'实验图片');
  show(title,`<small>${safe(labels.get(p.id))}</small><form>${html}<button class="primary">保存到本机并排队</button></form>`);
  const form=dialog.querySelector('form');bind(form,fields);
  if(action==='record')bindRecord(form,latest?.actualStart,i.done||correction);
  form.oninput=()=>{dirty=true};
  form.onsubmit=e=>{
   e.preventDefault();
   exclusive(async()=>{
    const data=Object.fromEntries(new FormData(form));
    const body={id:p.id,action,mutation:crypto.randomUUID(),captured:old?.body.captured||Date.now()};
    if(action==='record'){
     const {actualStart,actualEnd}=data;
     if(data.status==='done'&&(actualStart||actualEnd||times.actualStart!==undefined)){
      const minutes=elapsed(actualStart,actualEnd);
      if((actualStart||actualEnd)&&!(minutes>0&&minutes<=525600)){
       $('actual-time').open=true;
       form.elements[actualStart?'actualEnd':'actualStart'].focus();
       throw Error(!actualStart||!actualEnd?'请同时填写实际开始和结束，或同时留空。':'实际结束须晚于开始，单次时长不能超过 365 天。')
      }
      Object.assign(body,{actualStart,actualEnd})
     }
     if((i.done||correction||data.status==='skip')&&!data.reason.trim())throw Error('请填写更正或跳过原因。');
     const values=readAnswers(fields,data);if(!values)return;
     if(data.status==='done')for(const f of fields){
      const v=values[f.id];
      if(f.required&&(!v||Array.isArray(v)&&!v.length||typeof v==='string'&&!v.trim()))throw Error('请填写「'+f.label+'」，也可以先保存为待完成。')
     }
     Object.assign(body,{key:i.key,base:i.revision,draftVersion:p.draftVersion,values,status:data.status,
      note:data.note,flagged:!!data.flagged,reason:data.reason})
    }else if(action==='note'){
     if(!data.text.trim())throw Error('请填写日志。');
     Object.assign(body,{batch:p.record,text:data.text})
    }else{
     const f=data.file;
     if(!f.size||f.size>12*1024*1024||!/\.(jpe?g|png|gif|webp|heic|heif|tiff?)$/i.test(f.name))throw Error('请选择 12 MiB 以内的 JPG、PNG、GIF、WebP、HEIC、HEIF 或 TIFF。');
     const image=await new Promise((resolve,reject)=>{
      const r=new FileReader();r.onload=()=>resolve(r.result.split(',')[1]);r.onerror=()=>reject(Error('图片读取失败。'));r.readAsDataURL(f)
     });
     Object.assign(body,{image,filename:f.name,caption:data.caption,task:i?.key||'',draftVersion:p.draftVersion})
    }
    const job={title,name:p.name,fields,body};
    await save({jobs:old?vault.state.jobs.map(j=>j===old?job:j):[...vault.state.jobs,job]});
    close();render();await sync()
   })
  }
 }
 let reviewing;
 function review(job){
  reviewing=job;
  const b=job.body,p=pack(b.id),i=p?.items.find(x=>x.key===b.key);
  const a=i&&answer(p,i);
  const editable=i&&b.action==='record'&&JSON.stringify(job.fields)===JSON.stringify(node(p,i).fields);
  show(job.title,`<small>${safe(jobLabel(job))} · 本机填写于 ${stamp(b.captured)}</small>
   ${job.error?`<p class="warning">${safe(job.error)}</p>`:''}
   <b>本机待同步内容</b>${describe(b,job.fields)}
   ${b.action==='record'?`<b>服务器副本 · ${stamp(p.saved)}</b>${i?describe({...a,status:i.status},a?.fields):'<p>当前流程中找不到此轮。</p>'}`:''}
   ${job.blocked&&!editable?'<p>请先导出本机内容，核对流程或附件后在线重新录入。</p>':''}
   <div class="row">${editable?btn('resolve',job.blocked?'以本机内容更正':'继续填写','','primary'):''}${btn('export','导出本机内容')}${btn('discard','放弃本机内容')}</div>`)
 }
 function download(job){
  const b=job.body,photo=b.action==='photo',a=document.createElement('a');
  a.href=URL.createObjectURL(photo?photoBlob(b):new Blob([JSON.stringify(job,null,2)],{type:'application/json'}));
  a.download=photo?b.filename:'record-'+b.mutation+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
 }
 dialog.addEventListener('cancel',e=>{e.preventDefault();cancel()});
 dialog.addEventListener('click',e=>{
  const act=e.target.closest('button')?.dataset.do;
  if(!act||busy)return;
  if(act==='cancel')return cancel();
  if(act==='export')return download(reviewing);
  if(act==='resolve'){
   const p=pack(reviewing.body.id);
   return edit('record',p,p.items.find(i=>i.key===reviewing.body.key),reviewing)
  }
  if(act==='discard'&&confirm('放弃此条本机内容？尚未上传的内容将无法恢复。服务器上的版本不会被删除。')){
   exclusive(async()=>{await save({jobs:vault.state.jobs.filter(j=>j!==reviewing)});close()})
  }
 });
 $('book').addEventListener('click',e=>{
  const b=e.target.closest('[data-do]');if(!b||busy)return;
  const act=b.dataset.do,k=b.dataset.index,p=pack(selected),i=p?.items[k],{packs,jobs}=vault.state;
  if(act==='select'){selected=packs[k].id;render();return}
  if(act==='download')return download(jobs[k]);
  if(act==='review')return review(jobs[k]);
  if(act==='remove')return exclusive(async()=>{
   if(jobs.some(j=>j.body.id===p.id))throw Error('请先处理该实验的待同步内容。');
   if(confirm('仅移除此实验的本机副本？'))await save({packs:packs.filter(x=>x!==p)})
  });
  if(act==='record'){
   const job=jobs.find(j=>j.body.id===p.id&&j.body.key===i.key&&j.body.action==='record');
   if(job)return review(job)
  }
  edit(act,p,i)
 });
 addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}});
 addEventListener('storage',e=>{if(e.key==='lab-auth-event')lock()});
 addEventListener('pageshow',e=>{if(e.persisted)lock()});
 addEventListener('offline',network);
 addEventListener('online',()=>{network();retry()});
 document.addEventListener('visibilitychange',retry);
 addEventListener('focus',retry);
 setInterval(()=>{if(vault?.state?.jobs.some(j=>!j.blocked))retry()},60000);
 network();
 if('serviceWorker' in navigator&&identity.scope){
  $('install').textContent='正在准备离线页面…';
  navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'}).then(async registration=>{
   // ready can resolve with the old worker while its replacement is still
   // installing. Wait for the chosen worker to own this page and its shell.
   if(registration.active&&!registration.installing&&!registration.waiting)await registration.update();
   const worker=registration.installing||registration.waiting||registration.active;
   for(let i=0;i<40&&worker&&worker.state!=='redundant';i++){
    if(worker.state==='activated'&&navigator.serviceWorker.controller===worker){
     const files=await Promise.all(['/offline.html','/field.js','/field-store.js'].map(path=>caches.match(path)));
     if(files.every(Boolean)){$('install').textContent='离线页面已就绪。';return}
     break
    }
    await new Promise(resolve=>setTimeout(resolve,250))
   }
   throw Error('离线安装未完成')
  })
   .catch(()=>$('install').textContent='离线页面安装失败，请联网刷新后再试。')
 }else if(!('serviceWorker' in navigator))$('install').textContent='浏览器不支持离线启动，请检查 HTTPS。'
})();
