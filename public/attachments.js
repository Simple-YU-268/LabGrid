'use strict';
const LabFiles=(()=>{
 const accept='.jpg,.jpeg,.png,.webp,.gif,.heic,.heif,.tif,.tiff,.pdf,.csv,.xlsx,.txt';
 const size=n=>n<1024?n+' B':n<1048576?(n/1024).toFixed(1)+' KiB':(n/1048576).toFixed(1)+' MiB';
 const preview=f=>/^image\/(jpeg|png|webp|gif)$/.test(f.mime);
 async function api(id,path='attachments',body){
  const headers={'X-Lab-Experiment':id};
  if(body){
   if(body instanceof FormData)headers['X-Lab-Action']='upload';
   else {
    headers['Content-Type']='application/json';headers['X-Lab-Action']=path;
    body=JSON.stringify(body)
   }
  }
  const r=await labFetch('/api/'+path,{cache:'no-store',headers,...(body?{method:'POST',body}:{})});
  if(!r.ok)throw Error((await r.json().catch(()=>null))?.error||(r.status===413?'文件过大，请检查文件大小及反向代理限制。':'操作失败，请检查网络并刷新。'));
  return path.includes('?file=')?r.blob():r.json()
 }
 const blob=f=>api(f.experiment,'attachments?file='+encodeURIComponent(f.id)+'&version='+f.version);
 function save(data,name,type){
  const href=URL.createObjectURL(type?new Blob([data],{type}):data);
  const a=document.createElement('a');a.download=name;a.href=href;document.body.append(a);
  a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(href),60000);
 }
 function picker(){
  return `<div class="row file-picker">
    <label class="btn primary">${icon('up')}选择文件<input type="file" multiple accept="${accept}" data-files></label>
    <label class="btn">拍照<input type="file" accept="image/*" capture="environment" data-files></label></div>`;
 }
 async function upload(run,task,caption,files,progress){
  const failures=[];
  let count=0;
  for(const file of files){
   progress('正在上传 '+(count+failures.length+1)+' / '+files.length);
   try{
    if(!file.size||file.size>12*1048576)throw Error('文件为空或超过 12 MiB');
    const form=new FormData();
    for(const [k,v] of Object.entries({task,caption,version:run.version,draftVersion:run.draftVersion}))form.set(k,v);
    form.set('file',file);
    await api(run.id,'attachments',form);count++;
   }catch(e){failures.push(file.name+' · '+e.message)}
  }
  return ['已保存 '+count+' 个附件',...failures].join('。')
 }
 function inline(run,item){
  const pop=document.getElementById('file-pop');
  pop.innerHTML=`<div class="between"><h2>本轮附件</h2><button class="action" type="button">返回填写</button></div>
   <p class="sub">${safe(run.name)} · ${safe(item.title)}</p>
   <p class="fine">选择后立即上传，独立于表单保存。每个文件最多 12 MiB。</p>
   <label class="field">附件说明<input maxlength="500" placeholder="可选，应用于本次选择的文件"></label>
   ${picker()}<p role="status"></p><div class="file-list"></div>`;
  const status=pop.querySelector('[role=status]'),list=pop.querySelector('.file-list');
  const tell=t=>status.textContent=t;
  const back=pop.querySelector('button');
  back.onclick=()=>pop.close();
  pop.oncancel=e=>{if(back.disabled)e.preventDefault()};
  async function load(){
   try{
    const {files}=await api(run.id);
    if(!list.isConnected)return;
    const current=files.filter(f=>f.task===item.key);
    list.innerHTML=current.map((f,i)=>`<button class="file-line" type="button" data-file="${i}"><b>${safe(f.name)}</b>
     <small>${safe(f.caption)} · ${size(f.bytes)} · 下载</small></button>`).join('')||'<p class="sub">本轮暂无附件</p>';
    list.onclick=async e=>{
     const f=current[e.target.closest('button')?.dataset.file];if(!f)return;
     try{save(await blob(f),f.name)}catch(e){tell(e.message)}
    }
   }catch(e){tell(e.message)}
  }
  pop.onchange=async e=>{
   if(!e.target.matches('[data-files]')||!e.target.files.length)return;
   const inputs=pop.querySelectorAll('input,button');
   inputs.forEach(z=>z.disabled=true);
   try{
    tell(await upload(run,item.key,pop.querySelector('input').value,[...e.target.files],tell));
    await load();
   }finally{inputs.forEach(z=>z.disabled=false);e.target.value=''}
  };
  pop.showModal();load()
 }
 return {api,blob,save,size,preview,picker,upload,inline};
})();
