(()=>{
'use strict';
const keys=['guide','draft','templates','trial'], names={guide:'实验记录与样品台账',draft:'实验流程',templates:'模板库',trial:'试运行进度'};
const legacy={guide:'gastrodin-run-v1.1',draft:'gastro.custom.v1',templates:'gastro.custom.v1.library',trial:'gastro.custom.v1.run'};
const keyFrom=k=>keys.find(x=>legacy[x]===k)||k;
const plain=JSON.stringify, copy=v=>v==null?v:JSON.parse(plain(v)),same=(a,b)=>plain(a)===plain(b);
const id=()=>crypto.randomUUID(),actor=id(),by=i=>document.getElementById(i);
const store={},risk=new Set(),versions=()=>keys.map(k=>store[k].version).join(',');
const panel=document.createElement('dialog');panel.id='ws-panel';panel.setAttribute('aria-labelledby','ws-title');document.body.append(panel);
const cloud='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 19H5a4.5 4.5 0 0 1-.6-8.9 7.4 7.4 0 0 1 14.4-.9 5 5 0 0 1 .2 9.8h-2M8 14l2.7 2.8L16 11"/></svg>';
let readOnly=false;
let db,channel,scope='',hooks,loading=true,working=false,offline='',last=0,delayed=false,nextTimer,recheck=false,sessionChanged=false,shownHistory='',migrated=0,busyRecover=false;
function local(k,v){try{if(v===undefined)return localStorage.getItem(k);if(v===null)localStorage.removeItem(k);else localStorage.setItem(k,v);return true}catch{return null}}
function valid(key,v){
 try{
  if(key==='guide')return v?.ver===1&&Array.isArray(v.log)&&v.samples&&Array.isArray(v.groups)&&v.checks&&v.dates;
  if(key==='draft')return !!Schedule.calc(v);
  if(key==='templates')return Array.isArray(v)&&v.every(x=>Schedule.calc(x));
  return !!v?.doc&&!!Schedule.calc(v.doc)&&v.results&&Array.isArray(v.seen)
 }catch{return false}
}
function clock(t){return t?new Date(t+28800000).toISOString().slice(5,19).replace('T',' ').replace('-','/'):'—'}
function summary(k,v){
 if(!v)return '暂无记录';
 if(k==='guide')return `${v.id} · ${v.log.length} 条日志 · ${Object.keys(v.samples).length} 份样品记录`;
 if(k==='templates')return `${v.length} 个模板`+(v[0]?' · '+v[0].title:'');
 if(k==='trial')return v.doc.title+' · 已处理 '+Object.keys(v.results).length+' 项';
 return v.title+' · '+v.nodes.length+' 步';
}
// Pending local edits are scoped to the signed-in account. The server owns the committed versions.
function openQueue(){
 return new Promise(resolve=>{
   let req;try{req=indexedDB.open('lab-pending-v1',1)}catch{return resolve(null)}
   req.onupgradeneeded=()=>req.result.createObjectStore('changes',{keyPath:'uid'});
   req.onsuccess=()=>resolve(req.result);req.onerror=req.onblocked=()=>resolve(null);
 })
}
function transaction(method,value){
 return new Promise((resolve,reject)=>{
   if(!db)return reject();
   const tx=db.transaction('changes',method==='getAll'?'readonly':'readwrite');
   const o=tx.objectStore('changes'),req=method==='getAll'?o.getAll():o[method](value);
   tx.oncomplete=()=>resolve(req.result);tx.onabort=tx.onerror=()=>reject();
 })
}
const prefix=()=>`lab:queue:${scope}:`;
async function cache(k){
 const s=store[k],pending=s.dirty||s.conflict,uid=s.uid,stamp=s.mutation;
 const edit={uid,scope,actor,k,version:s.version,base:s.base,value:s.value,mutation:stamp,time:Date.now(),conflict:!!s.conflict};
 const fallback='lab-pending:'+uid;
 try{
  await transaction(pending?'put':'delete',pending?edit:uid);
  local(fallback,null);
  if(s.mutation===stamp)risk.delete(k)
 }catch{
  if(s.mutation!==stamp)return;
  if(local(fallback,pending?plain(edit):null))risk.delete(k);
  else if(pending)risk.add(k);else risk.delete(k);
 }
 status()
}
async function queued(){
 let jobs=await transaction('getAll').catch(()=>[]);
 try{for(let i=0;i<localStorage.length;i++){
   const key=localStorage.key(i);
   if(key?.startsWith('lab-pending:'+prefix()))jobs.push(JSON.parse(local(key)))
 }}catch{}
 let active=new Set();
 try{const snap=await navigator.locks.query();active=new Set(snap.held.map(x=>x.name))}catch{}
 return jobs.filter(x=>x?.scope===scope&&keys.includes(x.k)&&!active.has('lab-editor:'+x.actor)&&valid(x.k,x.value)).sort((a,b)=>a.time-b.time)
}
async function forget(uid){local('lab-pending:'+uid,null);await transaction('delete',uid).catch(()=>{})}
function pickCloud(k,v,n){
 const s=store[k];s.seeded=false;s.base=copy(v);s.version=n;s.value=copy(v);s.dirty=false;s.conflict=null;s.problem='';s.mutation=id();risk.delete(k);
}
function mark(k,v){
 const s=store[k];s.seeded=false;s.value=copy(v);s.mutation=id();s.dirty=true;s.problem='';cache(k);status();
}
function reconcile(k,remote,n,mutation,legacyImport=false){
 const s=store[k],previous=s.value;
 if(!valid(k,remote)){s.problem='服务器数据格式异常，已暂停同步';return false}
 if(n<s.version)return false;
 if(!s.dirty||s.seeded||same(remote,s.value)||s.mutation===mutation){
    pickCloud(k,remote,n);cache(k);return !same(previous,remote)
 }
 const res=!legacyImport&&s.base&&!s.conflict?LabMerge.merge(k,s.base,s.value,remote):null;
 if(res?.ok&&valid(k,res.value)){
   pickCloud(k,remote,n);
   if(!same(res.value,remote))mark(k,res.value);else cache(k);
   return !same(previous,res.value)
 }
 s.conflict={remote:copy(remote),version:n,fields:res?.fields||[legacyImport?'本机原有数据与服务器内容不同':'两台设备修改了相同内容']};
 cache(k);return false
}
function write(name,v){
 const k=keyFrom(name),s=store[k];if(!s||readOnly||sessionChanged||!valid(k,v))return false;
 if(same(s.value,v))return true;
 mark(k,v);plan(350);return true
}
function read(name,def){return copy(store[keyFrom(name)]?.value??def)}
function unsafe(){
 const a=document.activeElement;
 return by('modal')?.open||by('cf-pop')?.open||a?.matches('input:not([type=checkbox]),textarea,select,[contenteditable=true]')||!!document.querySelector('.dragging');
}
async function call(suffix='',payload=null,leaving=false){
 const body=payload?plain(payload):null,ctrl=new AbortController(),tid=setTimeout(()=>ctrl.abort(),16000);
 try{
   const r=await labFetch('/api/workspace'+suffix,{cache:'no-store',signal:ctrl.signal,...(payload?{
      method:'POST',headers:{'Content-Type':'application/json','X-Lab-Action':'sync'},body,
      keepalive:leaving&&new Blob([body]).size<50000
   }:{})});
   const data=await r.json().catch(()=>({}));
   if(r.status===403||r.status===401||(scope&&data.scope&&data.scope!==scope)){
      sessionChanged=true;throw Error('登录状态有变化，请刷新后重新登录')
   }
   if((r.status===423||r.status===404)&&scope){
     readOnly=true;
     document.body.classList.add('run-readonly');
     by('run-bar').querySelector('small').textContent='状态已变更，请返回工作台';
   }
   if(!r.ok&&r.status!==409){const e=Error(data.error||'暂时无法连接服务器');if(r.status===400||r.status===413||r.status===422)e.invalid=true;throw e}
   if(data.experiment){
     const x=data.experiment;
     if(x.id!==experimentId)throw Error('实验标识不匹配，请检查反向代理是否转发 X-Lab-Experiment。');
     const resume=readOnly&&x.state==='active';
     readOnly=x.state!=='active';
     const bar=by('run-bar');
     bar.querySelector('strong').textContent=x.project+' / '+x.name;
     bar.querySelector('small').textContent=readOnly?'只读 · 在工作台恢复后编辑':'';
     document.body.classList.toggle('run-readonly',readOnly);
     if(resume&&!waitForSave())location.reload();
   }
   if(!data.scope)throw Error('未能确认账号，请重新登录');
   return {...data,conflict:r.status===409}
 }finally{clearTimeout(tid)}
}
const waitForSave=()=>keys.some(k=>store[k]?.dirty&&!store[k].problem&&!store[k].conflict);
async function push(k,leaving=false){
 const s=store[k];if(!s.dirty||s.problem||s.conflict)return;
 const sent={key:k,version:s.version,mutation:s.mutation,value:copy(s.value),scope};
 let data;
 try{data=await call('',sent,leaving)}
 catch(e){
   if(!e.invalid)throw e;
   // A later edit may already have moved this reservation out of conflict.
   if(s.mutation===sent.mutation){s.problem=e.message;status()}
   return
 }
 if(data.conflict){
   if(!unsafe()&&!leaving){
     if(reconcile(k,data.value,data.version,data.mutation))hooks.apply([k])
   }else{delayed=true;s.hold=true}
   return
 }
 if(data.mutation!==sent.mutation&&!same(data.value,sent.value)){
   if(!unsafe()&&reconcile(k,data.value,data.version,data.mutation))hooks.apply([k]);
   else delayed=true;
   return
 }
 s.version=data.version;s.seeded=false;s.base=copy(sent.value);
 if(s.mutation===sent.mutation||same(s.value,sent.value))s.dirty=false;
 s.hold=false;last=Date.now();offline='';cache(k);
 channel?.postMessage({scope,by:actor})
}
async function pull(){
 const data=await call('?since='+versions());
 offline='';last=Date.now();
 if(unsafe()||panel.open&&shownHistory){delayed=Object.keys(data.docs).length>0||keys.some(k=>store[k].hold);return}
 delayed=false;const touched=[];
 for(const k of keys){
   const s=store[k];s.hold=false;
   if(data.docs[k]!==undefined&&reconcile(k,data.docs[k],data.versions[k],data.mutations[k]))touched.push(k)
 }
 if(touched.length)hooks.apply(touched);
}
async function sync(readBack=false,leaving=false){
 if(loading||sessionChanged)return;
 if(working){recheck=true;return}
 working=true;status();clearTimeout(nextTimer);
 try{
   for(const k of keys)if(!readOnly&&!store[k].hold)await push(k,leaving);
   if(!leaving&&(readBack||delayed))await pull()
 }catch(e){offline=e.message||'网络未连接'}
 finally{
   working=false;status();
   if(panel.open&&!shownHistory&&!busyRecover)home();
   if(recheck){recheck=false;plan(350,true)}
   else if(!readOnly&&!leaving&&!offline&&waitForSave()&&!keys.some(k=>store[k].hold))plan(480);
 }
}
function plan(ms,check=false){clearTimeout(nextTimer);nextTimer=setTimeout(()=>sync(check),ms)}
function state(){
 if(sessionChanged)return ['请重新登录','err'];
 if(loading)return ['读取服务器','wait'];
 if(keys.some(k=>store[k]?.conflict))return ['需要合并','err'];
 if(keys.some(k=>store[k]?.problem)||risk.size)return ['保存异常','err'];
 if(offline)return ['离线待同步','err'];
 if(delayed)return ['有新版本','wait'];
 if(readOnly&&waitForSave())return ['等待恢复实验','err'];
 if(waitForSave())return ['同步中','wait'];
 return ['已同步','ok']
}
function control(){const [label,kind]=state();return `<button type="button" data-ws="open" class="ws-control" data-state="${kind}" aria-label="服务器同步 · ${label}" title="服务器同步与版本记录">${cloud}<span>${label}</span></button>`}
function status(){
 const [label,kind]=state();
 for(const btn of document.querySelectorAll('.ws-control')){
   btn.dataset.state=kind;btn.querySelector('span').textContent=label;btn.setAttribute('aria-label','服务器同步 · '+label)
 }
 const b=by('ws-alert');if(!b)return;
 b.hidden=kind!=='err';
 if(!b.hidden)b.textContent=(sessionChanged?'登录状态已变，请刷新。':risk.size?'此设备不能缓存未上传的编辑，请保持页面打开。':offline?'服务器连接中断，联网后自动重试。':keys.some(k=>store[k].conflict)?'发现不同版本，已保留两边的编辑。':
   store.draft.problem?'流程未保存。'+store.draft.problem:'部分内容未能保存。')+' 查看详情';
}

const act=(a,t,cl='btn')=>`<button type="button" data-ws="${a}" class="${cl}" ${cl.includes('ws-close')?'aria-label="关闭服务器同步"':''}>${t}</button>`;
function heading(t){return `<div class="between"><h2 id="ws-title">${t}</h2>${act('close',icon('x'),'btn only ws-close')}</div>`}
function describe(k,v){return safe(summary(k,v))}
function detail(k,v){
 if(!v)return '';
 const lines=k==='guide'?[...v.log.slice(-4).map(x=>x.recorded.replace('T',' ')+' · '+x.text)]:
   k==='draft'?v.nodes.map(x=>x.name+' · '+x.len+' 分钟　'+x.details):k==='templates'?v.map(x=>x.title):[v.doc.title+' · '+clock(v.at*60000)];
 return `<div class="ws-desc">${lines.length?lines.map(x=>`<div>${safe(x)}</div>`).join(''):'暂无明细'}</div>`;
}
function home(){
 shownHistory='';
 const [label,kind]=state();
 const msg=sessionChanged?'账号已变化，本次编辑已停止上传。请刷新页面。':offline?'暂时未能同步。重新联网后自动重试。':risk.size?'当前浏览器无法缓存待上传的内容，请保持此页打开。':delayed?'其他设备有更新，离开编辑框后将读取。':(last?clock(last)+' 北京时间':'正在连接');
 panel.innerHTML=`${heading('服务器同步')}
 <div class="ws-summary" data-state="${kind}"><div><b>${cloud} ${label}</b><div class="fine">${safe(msg)}</div></div>${act(sessionChanged?'reload':'sync',sessionChanged?'刷新页面':working?'同步中…':'立即同步')}</div>
 ${migrated?`<p class="ws-sub">已读取本机旧版数据，共 ${migrated} 项。原始副本仍保留在此浏览器。</p>`:''}
 ${keys.map(k=>{const s=store[k];return `<div class="ws-doc">
  <div class="between"><b>${names[k]}</b><div class="flex">${s.conflict?act('compare:'+k,'对比版本','btn primary'):s.version?act('history:'+k,'历史版本','action'):''}</div></div>
  <p class="ws-sub">${describe(k,s.value)}</p><div class="fine">${s.conflict?'等待选择':s.problem?safe(s.problem):s.dirty?'等待上传':s.version?'服务器版本 '+s.version:'暂无服务器版本'}</div>
  </div>`}).join('')}
  <p class="ws-sub">使用同一工作区的设备自动同步。每类数据保留最近 12 个版本，样品和批次一起保存。JSON 副本不含附件、执行记录、计时器与历史，完整备份请使用 SQLite。</p>
  <div class="between ws-footer">${act('backup','导出当前副本','action')}${readOnly?'':'<button type="button" class="action" data-lab="restore">导入原有数据</button>'}${act('close','完成','btn primary')}</div>`;
 for(const b of panel.querySelectorAll('.ws-close'))b.setAttribute('aria-label','关闭服务器同步');
}
function compare(k){
 shownHistory=k;const s=store[k],c=s.conflict;
 if(!c)return home();
 panel.innerHTML=`${heading('核对两个版本')}<div class="ws-warning">${safe(c.fields.slice(0,4).join('、'))}。请先核对，再选择要同步的整份内容。</div>
 ${[['此设备',s.value,'local'],['服务器版本 '+c.version,c.remote,'remote']].map(([t,v,a])=>`<div class="ws-doc"><b>${t}</b><p class="ws-sub">${describe(k,v)}</p>${detail(k,v)}<div class="between">${act('download:'+k+':'+a,'下载 JSON','action')}${act('choose:'+k+':'+a,a==='local'?'采用此设备版本':'采用服务器版本')}</div></div>`).join('')}
 ${act('home','返回','action')}`;
}
function download(data,name){
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([plain(data)],{type:'application/json'}));
 a.download='知格-'+name+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
// Bound both depth and output for large sample ledgers.
function versionDiff(old,current){
 const rows=[];
 const names={title:'标题',name:'名称',nodes:'步骤',log:'日志',recordFields:'记录表单',details:'说明',len:'时长',offset:'偏移',samples:'样品',notes:'备注',pos:'进度',flow:'步骤关系',groups:'分组'};
 const fmt=v=>safe(v===undefined?'（无）':JSON.stringify(v).slice(0,120));
 function compare(a,b,path,depth){
  if(a===b||rows.length>40)return;
  if(depth<8&&a&&b&&typeof a==='object'&&typeof b==='object'){
   for(const key of new Set([...Object.keys(a),...Object.keys(b)])){
    if(rows.length>40)break;
    const label=Object.hasOwn(names,key)?names[key]:/^\d+$/.test(key)?'#'+(Number(key)+1):key;
    compare(a[key],b[key],path+' / '+label,depth+1)
   }
  }else if(JSON.stringify(a)!==JSON.stringify(b))rows.push(`<p class="ws-sub"><b>${safe(path.slice(3))}</b><br>${fmt(a)} → ${fmt(b)}</p>`)
 }
 compare(old,current,'',0);
 return `<div class="ws-doc"><b>此版本 → 当前内容</b>${rows.slice(0,40).join('')||' · 无差异'}${rows.length>40?'仅显示前 40 处，完整内容可下载。':''}</div>`
}
let past=null;
async function history(k,n){
 shownHistory=k;past=null;
 panel.innerHTML=heading(names[k])+'<p class="ws-sub">正在读取…</p>';
 try{
  const r=await call('?history='+k+(n?'&version='+n:''));
  if(!panel.open||shownHistory!==k)return;
  if(!n){
   panel.innerHTML=heading(names[k])+`<p class="ws-sub">最近的服务器版本 · 北京时间</p>`+r.history.map(x=>`<div class="ws-rev"><span>版本 ${x.version}</span><span class="ws-sub">${clock(x.updated)}</span>${act('version:'+k+':'+x.version,'查看','action')}</div>`).join('')+act('home','返回同步中心','action')
  }else{
   past={...r,head:store[k].version};
   panel.innerHTML=heading(names[k])+`<h3 class="top">版本 ${r.version}　${clock(r.updated)}</h3><p class="ws-sub">${describe(k,r.value)}</p>${detail(k,r.value)}${versionDiff(r.value,store[k].value)}
   <div class="between ws-footer">${act('history:'+k,'返回','action')}${act('oldcopy','下载 JSON')}${!readOnly&&r.version<store[k].version?act('restore:'+k,'恢复此版本','btn primary'):''}</div>`
  }
 }catch(e){panel.innerHTML=heading(names[k])+`<p class="ws-warning">${safe(e.message)}</p>`+act('home','返回')}
}
function ask(k,which){
 shownHistory=k;
 const warning=which==='old'?'恢复后，将生成一个新的服务器版本。':which==='local'?'此设备的整份内容将同步到其他设备。原服务器版本仍可在历史中查看。':'服务器的整份内容会替换此设备的未上传内容。建议先下载本机副本。';
 panel.innerHTML=heading('确认更新'+names[k]+'？')+`<div class="ws-warning">${warning}</div><div class="between">${act('download:'+k+':local','下载当前副本','action')}${act('home','取消')}${act('confirm:'+k+':'+which,'确认采用','btn primary')}</div>`
}
async function resolve(k,which){
 const s=store[k],c=s.conflict;
 if(busyRecover||working||sessionChanged){home();return}
 if(which==='old'&&past&&past.key===k&&!s.dirty){
   if(readOnly||s.version!==past.head)return history(k);
   const v=copy(past.value);
   if(k==='draft')v.revision=Math.max(s.value.revision,v.revision)+1;
   mark(k,v)
 }else if(c&&which!=='old'){
   const localVersion=s.value;
   pickCloud(k,c.remote,c.version);
   if(which==='local')mark(k,localVersion);else cache(k)
 }else return home();
 s.hold=false;shownHistory='';busyRecover=true;hooks.apply([k]);home();await sync(true);busyRecover=false;home()
}
document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-ws]');if(!b)return;
 const [a,k,more]=b.dataset.ws.split(':');
 if(a==='open'||a==='home'){home();if(!panel.open)panel.showModal();panel.scrollTop=0}
 if(a==='close')panel.close();
 if(a==='sync'){
  for(const x of keys)if(store[x].dirty)store[x].problem='';
  await sync(true);home()
 }
 if(a==='reload')location.reload();
 if(a==='compare')compare(k);
 if(a==='history')history(k);
 if(a==='version')history(k,more);
 if(a==='oldcopy'&&past)download(past.value,names[past.key]+'-v'+past.version);
 if(a==='restore')ask(k,'old');
 if(a==='choose')ask(k,more);
 if(a==='confirm')await resolve(k,more);
 if(a==='download')download(more==='local'?store[k].value:store[k].conflict?.remote,names[k]+(more==='local'?'-本机':'-服务器'));
 if(a==='backup')download(Object.fromEntries(keys.map(k=>[k,store[k].value])),'全部记录');
});
panel.addEventListener('close',()=>{shownHistory='';past=null;if(delayed)plan(200,true)});
async function boot(opts){
 hooks=opts;
 const bar=document.createElement('div');bar.id='run-bar';bar.className='wrap';
 bar.innerHTML=`<a href="/">‹ 工作台</a><strong></strong><small></small><a href="/?run=${encodeURIComponent(experimentId)}#execute">执行 ›</a>`;
 if(projectContext(labAccount.scope).state.position?.id===experimentId){
   const back=bar.querySelector('a');
   back.href='/#runs';back.textContent='‹ 返回实验'
 }
 document.querySelector('main').before(bar);
 try{
   const [data,database]=await Promise.all([call(),openQueue()]);db=database;scope=data.scope;
   if(navigator.locks)navigator.locks.request('lab-editor:'+actor,()=>new Promise(done=>window.addEventListener('pagehide',done,{once:true}))).catch(()=>{});
   const jobs=readOnly?[]:await queued();
   for(const k of keys){
     store[k]={uid:prefix()+actor+':'+k,hold:false};
     const v=data.docs[k];if(data.versions[k]&&!valid(k,v))throw Error('无法读取'+names[k]+'，请保留原有副本。');
     pickCloud(k,v,data.versions[k]);
   }
   for(const job of jobs){
     const k=job.k,s=store[k];
     if(!s.dirty&&s.version>=job.version){
       if(!same(job.value,s.value)&&job.mutation!==data.mutations[k]){
         const remote=s.value,n=s.version;
         s.version=job.version;s.base=job.base;s.value=job.value;s.dirty=true;s.mutation=job.mutation;
         if(n>job.version||job.conflict)reconcile(k,remote,n,data.mutations[k],job.conflict);
         await cache(k)
       }
       if(!risk.has(k))await forget(job.uid)
     }else if(s.dirty&&!same(job.value,s.value)){
       // Preserve a second interrupted tab separately for the next visit.
       s.problem='本机还有另一份待同步的编辑，请先同步当前内容，再刷新。'
     }
   }
   const migrate='lab-migrated:v1',prior=local(migrate);
   if(!readOnly&&experimentId===primaryExperiment&&labAccount.admin&&(!prior||prior===scope)){
     local(migrate,scope);
     for(const k of keys){
       let v;try{v=JSON.parse(local(legacy[k]))}catch{}
       const s=store[k],label=migrate+':'+scope+':'+k;
       if(!valid(k,v)||local(label)||s.dirty)continue;
       migrated++;
       if(!s.version)mark(k,v);
       else if(!same(s.value,v)){
         const untouched=k==='draft'&&v.revision===1&&same(v.nodes,Schedule.base(v.t0).nodes)&&v.title==='批次记录与归档';
         const blank=k==='guide'&&v.pos===0&&!v.log.length&&!Object.keys(v.samples).length&&!Object.keys(v.checks).length&&v.id==='DEMO-001'&&v.owner==='记录员 A';
         if(!untouched&&!blank&&!(k==='templates'&&!v.length)){
           const other=s.value;s.value=copy(v);s.dirty=true;
           if(k==='templates'){
             const result=LabMerge.merge(k,[],v,other);
             if(result.ok){s.value=copy(other);s.dirty=false;if(!same(result.value,other))mark(k,result.value)}
             else reconcile(k,other,s.version,null,true)
           }else reconcile(k,other,s.version,null,true)
         }
       }
       await cache(k);if(!risk.has(k))local(label,'1')
     }
   }
   if(!readOnly)for(const [k,v] of Object.entries(opts.defaults))if(!store[k].value){mark(k,v);store[k].seeded=true}
   last=Date.now();loading=false;hooks.load();by('ws-loading')?.remove();
   const alert=document.createElement('button');alert.id='ws-alert';alert.type='button';alert.hidden=true;alert.dataset.ws='open';by('head').after(alert);
   try{channel=new BroadcastChannel('lab-workspace-v1');channel.onmessage=e=>{if(e.data.scope===scope&&!document.hidden)plan(170,true)}}catch{}
   status();sync(true);
   if(new URLSearchParams(location.search).has('versions')){home();panel.showModal()}
   setInterval(()=>{if(!document.hidden&&!working&&!shownHistory)sync(true)},8500);
   for(const event of ['focus','online','pageshow'])window.addEventListener(event,()=>plan(100,true));
   window.addEventListener('offline',()=>{offline='网络未连接';status()});
   document.addEventListener('visibilitychange',()=>{if(document.hidden)sync(false,true);else plan(50,true)});
   document.addEventListener('focusout',()=>{if(delayed)plan(350,true)});
   by('modal')?.addEventListener('close',()=>{if(delayed)plan(200,true)});
   window.addEventListener('pagehide',()=>sync(false,true));
 }catch(e){
   const cover=by('ws-loading');
   if(cover)cover.innerHTML=`<div><strong>未能读取服务器记录</strong><p>${safe(e.message||'请检查网络后重试。')}</p><p>为避免覆盖已有数据，暂未创建新批次。<a href="/">返回工作台</a></p>${act('reload','重新连接','btn primary')}</div>`;
 }
}
// Archived pages retain navigation, version inspection and downloads.
document.addEventListener('click',e=>{
 if(!readOnly)return;
 const target=e.target.closest('button,input,textarea,select,[draggable=true]');
 if(!target||target.closest('#lab-settings,#tc-pop,#tc-dock')||target.matches('[data-lab],[data-tc]'))return;
 const [action]=(target.dataset.a||target.dataset.ws||'').split(':');
 if(['design','agenda','list','normal','larger','smaller','events','alarms','see','nav','export','json','csv','logcsv','close','open','backup','history','old','oldcopy','download','back','all','reload','dlJSON','dlICS','help','methods','home','version','sync','report','labels','ics','subscribe','hide','reload'].includes(action))return;
 e.preventDefault();e.stopImmediatePropagation();
 by('run-bar').scrollIntoView({block:'center'});
},true);
window.LabSync=Object.freeze({boot,read,write,control,snapshot:()=>({scope,readOnly,versions:Object.fromEntries(keys.map(k=>[k,store[k].version])),ready:!loading&&!offline&&!sessionChanged&&!keys.some(k=>store[k].dirty||store[k].conflict||store[k].problem)})});
})();
