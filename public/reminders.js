(()=>{
'use strict';
const d=document.createElement('dialog');d.id='lab-settings';d.setAttribute('aria-labelledby','lab-title');document.body.appendChild(d);
const q=s=>d.querySelector(s),when=r=>r.started+r.duration+r.paused_total;
const isIos=/iP(hone|ad|od)/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const standalone=()=>matchMedia('(display-mode: standalone)').matches||!!navigator.standalone;
const a=(act,t,cls='btn')=>`<button type="button" class="${cls}" data-lab="${act}">${t}</button>`;
const row=(act,i,t,sub)=>`<button type="button" class="lab-choose" data-lab="${act}"><i>${icon(i)}</i><span><b>${t}</b><small>${sub}</small></span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="m9 6 6 6-6 6"/></svg></button>`;
const nav=(key,label)=>`<button type="button" data-lab="${key}" class="lab-tab${view===key?' on':''}" aria-pressed="${view===key}">${label}</button>`;
const labels={accounts:'账号与成员',home:'订阅与设备',cal:'订阅 iCal',push:'本机推送',install:'添加到主屏幕',restore:'导入原有数据',logout:'退出登录',disable:'撤销订阅',rotate:'更换订阅链接'};
let view='',calendar,swiper=null,info,sub,selection,rows=[],now=()=>Date.now(),job=0,backup,busy=false,installPrompt;
const supported='serviceWorker'in navigator&&'PushManager'in window&&'Notification'in window;
let workerError='';
if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js',{scope:'/',updateViaCache:'none'}).catch(()=>{workerError='无法注册后台通知，请检查 HTTPS 和浏览器设置。'});
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e});
async function api(path,body,action=path){
 const r=await labFetch('/api/'+path,{cache:'no-store',...(body?{method:'POST',headers:{'Content-Type':'application/json','X-Lab-Action':action},body:JSON.stringify(body)}:{})});
 const value=await r.json().catch(()=>null);
 if(!r.ok||!value)throw Object.assign(Error(value?.error||'未能连接私人服务器，请检查网络。'),{status:r.status});
 return value
}
function shell(content){
 const onTab=document.activeElement?.classList.contains('lab-tab');
 d.innerHTML=`<div class="lab-caption"><h2 id="lab-title">${labels[view]}</h2><button type="button" data-lab="close" aria-label="关闭订阅与设备" class="btn only">${icon('x')}</button></div>
 ${['home','cal','push','install'].includes(view)?`<nav class="lab-nav" aria-label="订阅与设备">${nav('home','概览')}${nav('cal','订阅日历')}${nav('push','推送')}${nav('install','安装')}</nav>`:''}
 <div class="lab-body">${content}</div><p id="lab-notice" role="status"></p>`;
 // Let the browser lay out a populated sheet and focus its close button.
 if(!d.open)d.showModal();
 d.scrollTop=0;
 if(onTab)q('.lab-tab.on')?.focus({preventScroll:true})
}
function tell(text,bad=false){
 const z=q('#lab-notice');if(!z)return;
 z.className=bad?'caution':'';z.textContent=text;
 if(text)z.scrollIntoView({block:'nearest'})
}
function waiting(flag){
 busy=flag;d.querySelectorAll('button').forEach(b=>{if(flag){b.dataset.was=b.disabled?'1':'0';b.disabled=true}else if(b.dataset.was!=null){b.disabled=b.dataset.was==='1';delete b.dataset.was}})
}
const launch=r=>`<button type="button" class="alarm-open" data-lab="${r?.duration?'home':'cal'}" data-id="${r?.id||''}">${icon('bell')}<span>${r?.duration?'日历与到期提醒':'订阅 iCal 与推送'}</span></button>`;
function update(list,clock){rows=list;now=clock}
function chosen(){return rows.find(r=>r.id===selection&&r.duration)}
function overview(){
 const r=chosen(),isLive=r&&!r.paused&&when(r)>now();
 shell(`${r?`<div class="lab-card"><strong>${safe(r.label)}</strong><p>${r.paused?'暂停中，恢复后会更新日程':isLive?new Date(when(r)+28800000).toISOString().slice(0,19).replace('T',' ')+' 到期 · 北京时间':'已到期'}</p>${isLive?a('single','下载本次提醒 · ICS','action'):''}</div>`:''}
 ${row('cal','cal','订阅 iCal','在系统日历查看最新排期与倒计时')}
 ${row('push','bell','本机推送','分别设置实验步骤和倒计时提醒')}
 ${row('install','grid',standalone()?'网页 App 已安装':'添加到主屏幕','在 iPhone 上以独立窗口打开')}
 ${window.LabSync&&!document.body.classList.contains('run-readonly')?row('restore','up','导入原有数据','迁入当前实验，保留历史版本'):''}
 ${row('accounts','user',labAccount.admin?'成员管理':'修改密码','当前账号 · '+safe(labAccount.username))}
 <a class="lab-choose" href="/wiki.html"><i>${icon('book')}</i><span><b>使用指南</b><small>快速上手、流程与绘图、常见问题</small></span><span aria-hidden="true" style="flex:none">›</span></a>
 <div class="lab-footer"><span>个人工作区</span>${a('logout','退出登录','action')}</div>`)
}
const check=(key,label,details,checked)=>`<label class="lab-option"><input type="checkbox" name="${key}" ${checked?'checked':''}><span><b>${label}</b><small>${details}</small></span></label>`;
function showCalendar(){
 const c=calendar;
 shell(`<div class="between"><b>${c.enabled?'订阅链接已开启':'选择订阅内容'}</b><span class="tag ${c.enabled?'':'neutral'}">${c.enabled?'只读':'尚未开启'}</span></div>
 <p class="lab-desc">系统日历定期更新。也可以使用${a('push','网页推送','lab-link')}。</p>
 ${c.enabled?`<div class="lab-card"><div class="lab-inline"><a class="btn primary" rel="noreferrer" href="${safe(c.url.replace(/^https?:/,'webcal:'))}">${icon('cal')} 在日历中订阅</a>${a('copy','复制链接')}</div>
 <details><summary>手动添加与链接管理</summary><input aria-label="只读订阅地址" readonly value="${safe(c.url)}" id="lab-url">
 <p>将 HTTPS 地址粘贴到 iPhone「日历 → 添加日历 → 添加订阅日历」，再确认提醒选项。</p>
 <div class="between">${a('rotate','更换链接','action')}${a('disable','撤销订阅','action danger')}</div></details></div>`:''}
 <label class="field">订阅范围<select id="lab-experiment">
 <option value="">全部实验（含今后新建）</option>
 ${c.experiment&&!c.experiments.some(x=>x.id===c.experiment)?'<option selected disabled value="missing">原实验已移至回收站，请重新选择</option>':''}
 ${c.experiments.map(x=>`<option value="${x.id}" ${x.id===c.experiment?'selected':''}>${safe(x.project)} / ${safe(x.name)}</option>`).join('')}
 </select></label><p class="lab-desc">仅同步进行中的实验。暂停、结束、归档或移入回收站后从订阅中移除。</p>
 <div id="lab-sources">
 ${check('includeTimers','倒计时到期','账号共 '+c.count+' 项。暂停或提前结束后移出日历。',c.includeTimers)}
 ${check('includeDraft','编辑器中的流程',c.draft?'同步每一轮及其已设置的提醒。':'首次保存流程后会自动加入。',c.includeDraft)}
 ${check('includeGuide','实验批次日历',c.guide?'包含当前批次的计划节点和预约。':'首次保存批次后会自动加入。',c.includeGuide)}
 ${check('showNames','显示实际标题','默认使用通用标题。打开后会包含步骤和倒计时名称。',c.showNames)}
 </div>
 <p class="lab-hint">持有链接的人可以读取所选日程，请妥善保管。不会读取笔记、样品和读数。若标题中有敏感信息，请关闭实际标题。</p>
 ${a(c.enabled?'save':'enable',c.enabled?'更新订阅内容':'生成订阅链接','btn primary lab-wide')}`)
}
function install(){
 shell(`<div class="lab-app"><img src="/apple-touch-icon.png" width="60" height="60" alt=""><div><b>知格 · LabGrid</b><small>${standalone()?'已从主屏幕打开':'网页 App · 使用同一个私人工作区'}</small></div></div>
 ${standalone()?`<p class="lab-desc">已从主屏幕打开，可以设置实验步骤和倒计时提醒。</p>${a('push','管理通知','btn primary lab-wide')}`:
 `<ol class="lab-steps">
   <li><b>用 Safari 打开本站</b><p>请使用服务器的 HTTPS 地址。如果正在使用内置浏览器，请先在 Safari 中打开。</p></li>
   <li><b>轻点「共享」</b><p>在页面菜单或工具栏中找到共享按钮，选择「添加到主屏幕」。</p></li>
   <li><b>打开「作为网页 App 打开」</b><p>若显示此开关请开启，轻点「添加」。从主屏幕启动后登录，在「推送」中允许通知。</p></li></ol>
   ${installPrompt?a('native','安装网页应用','btn primary lab-wide'):a('address','复制本站地址','btn lab-wide')}`}`)
}
async function loadPush(turn){
 if(isIos&&!standalone()){shell(`<div class="lab-card"><b>先从主屏幕打开</b><p>iOS 16.4 及更新版本支持已添加到主屏幕的网页 App 接收推送通知。</p></div>${a('install','查看安装步骤','btn primary lab-wide')}`);return}
 if(!supported||workerError){shell(`<p class="lab-hint">${safe(workerError||'当前浏览器不支持网页推送。请使用受支持的浏览器和 HTTPS 地址。')}</p>${a('cal','使用 iCal 订阅','btn lab-wide')}`);return}
 const reg=await Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(()=>reject(Error('后台服务尚未准备好，请重新打开设置。')),8000))]);
 const current=await reg.pushManager.getSubscription();
 const prefs=await api('push',{action:'status',endpoint:current?.endpoint});
 if(turn!==job)return;
 swiper=reg;sub=current;info=prefs;showPush()
}
function pushChannels(){
 // Legacy subscriptions only received timer alerts.
 return {steps:!!info.subscribed&&info.steps===true,timers:!!info.subscribed&&info.timers!==false}
}
function showPush(){
 const channels=pushChannels(),blocked=Notification.permission==='denied';
 const count=info.subscribed&&info.count>1?'已订阅 '+safe(info.count)+' 台设备，':'';
 const toggle=(key,title,detail)=>`<button type="button" class="lab-option lab-channel" data-lab="${key}" role="switch"
  aria-checked="${channels[key]}" aria-labelledby="lab-${key}" aria-describedby="lab-${key}-hint" ${blocked&&!channels[key]?'disabled':''}>
  <span><b id="lab-${key}">${title}</b><small id="lab-${key}-hint">${detail}</small></span><span aria-hidden="true"></span></button>`;
 shell(`${blocked?'<p class="lab-hint" role="alert">系统已阻止通知。请在系统设置中允许通知，再打开此页。</p>':''}
  ${toggle('steps','实验步骤','按步骤设定的时间提醒，点按打开对应轮次。')}
  ${toggle('timers','倒计时','计时结束时提醒。')}
  <p class="lab-desc">${count}仅影响本机。若 iCal 也开启提醒，同一项可能提醒两次。</p>
  ${info.subscribed&&!blocked?a('test','发送测试提醒','btn lab-wide'):''}
  <p class="lab-hint">通知不显示实验内容。请保持服务器在线。</p>`)
}
async function open(key='home'){
 const turn=++job;view=key;
 if(key==='home')return overview();
 if(key==='install')return install();
 if(key==='restore'){
   backup=null;
   shell(`<p class="lab-desc">从原工作区的同步面板选择「导出当前副本」，在这里选择 JSON 文件。</p><input type="file" accept=".json,application/json" id="lab-file">
   <div id="lab-preview"></div><p class="lab-hint">只替换文件中提供的项目，并保留历史版本。旧版副本不含正在运行的计时器、推送或订阅设置。</p>${a('home','返回','action')}`);return
 }
 if(['logout','disable','rotate'].includes(key)){
   const x={logout:'退出时会解绑能识别的本机推送。其他设备和日历订阅继续有效。共用设备请先确认本机推送已关闭。',disable:'旧链接立即失效，日历应用可能仍会保留已下载的事件。请在系统日历中移除订阅。',rotate:'旧链接立即失效，其他设备也需要重新订阅。'}[key];
   return shell(`<p class="lab-hint">${x}</p><div class="lab-inline">${a(key==='logout'?'home':'cal','取消')}${a('confirm-'+key,'确认'+labels[key],'btn primary')}</div>`)
 }
 shell('<p class="lab-desc">正在读取设置…</p>');
 try{
   if(key==='accounts'){const data=await api('accounts');if(turn===job)showAccounts(data);return}
   if(key==='cal'){
     const c=await api('calendar');if(turn!==job)return;calendar=c;showCalendar()
   }else await loadPush(turn)
 }catch(e){if(turn===job)tell(e.message,true)}
}
function showAccounts(data,change=false){
 const back=change?a('accounts','返回成员管理','action'):a('home','返回概览','action');
 if(!data.admin||change){
   shell(`<div class="lab-card">当前账号 · <b>${safe(data.username)}</b><p>修改成功后，所有设备都需要重新登录。</p></div>
   <label class="field">当前密码<input type="password" autocomplete="current-password" id="member-old" maxlength="256"></label>
   <label class="field">新密码<input type="password" autocomplete="new-password" id="member-new" maxlength="256" minlength="6" placeholder="至少 6 个字符"></label>
   <label class="field">确认新密码<input type="password" autocomplete="new-password" id="member-repeat" maxlength="256"></label>
   <div class="between">${back}${a('member-password','修改并重新登录','btn primary')}</div>`);
   return
 }
 const command=(key,label,name)=>`<button type="button" class="action" data-lab="member-${key}" data-name="${safe(name)}">${label}</button>`;
 shell(`<div class="lab-card"><b>管理员 · ${safe(data.username)}</b><p>每名成员拥有独立的实验记录、样品、计时器和日历。原有记录保留在此账号。</p></div>
   ${a('member-self','修改我的密码','btn lab-wide')}
   <label class="field">新成员用户名<input id="member-name" autocapitalize="none" spellcheck="false" autocomplete="off" maxlength="32" placeholder="2–32 位英文字母、数字、点、短横线或下划线"></label>
   ${a('member-create','创建账号并生成密码','btn primary lab-wide')}
   <p class="lab-hint">成员 · ${data.members.length} 人</p>
   ${data.members.map(m=>`<div class="lab-member"><span><b>${safe(m.username)}</b><small>${m.enabled?'已启用':'已停用'}</small></span>
   <span>${command('reset','重置密码',m.username)} ${command(m.enabled?'disable':'enable',m.enabled?'停用':'启用',m.username)}</span></div>`).join('')}
   <div class="lab-footer">${back}</div>`)
}
async function memberAction(action,b){
 if(action==='self'){showAccounts(labAccount,true);return}
 if(action==='password'){
   if(window.LabSync&&!LabSync.snapshot().ready)throw Error('请先完成同步。');
   const password=q('#member-new').value;
   if(!q('#member-old').value)throw Error('请输入当前密码。');
   if(!password.trim()||[...password].length<6)throw Error('新密码至少需要 6 个字符。');
   if(password!==q('#member-repeat').value)throw Error('两次输入的密码不一致。');
   await api('accounts',{action,password,current:q('#member-old').value});
   notifyLoginChange();location.replace('/');return
 }
 if(action==='copy'){
   await navigator.clipboard.writeText(q('.lab-credential').textContent);
   tell('密码已复制，请通过私密渠道交给该成员。');return
 }
 const username=action==='create'?q('#member-name').value.trim():b.dataset.name;
 const confirm={reset:'重置密码',disable:'停用账号',enable:'重新启用'};
 if(confirm[action]){
   shell(`<b>${confirm[action]} · ${safe(username)}</b><p class="lab-hint">${action==='enable'?'成员可继续用原密码登录。':'成员会退出登录，日历链接和推送授权将被撤销，实验数据继续保留。'}</p>
     <div class="between">${a('accounts','取消')}<button class="btn primary" data-lab="member-do-${action}" data-name="${safe(username)}">确认${confirm[action]}</button></div>`);return
 }
 const data=await api('accounts',{action:action.replace(/^do-/,''),username});
 if(!data.generated)return open('accounts');
 shell(`<div class="lab-card">用户名 · <b>${safe(data.username)}</b><code class="lab-credential">${safe(data.generated)}</code>${a('member-copy','复制密码')}</div>
 <p class="lab-hint">此密码仅展示一次。请通过私密渠道交给该成员，提醒对方登录后修改密码。</p>
 ${a('accounts','已保存，返回成员管理','btn primary lab-wide')}`)
}
async function saveCal(action){
 const opts={action,version:calendar.version};
 if(action==='enable'||action==='save')opts.experiment=q('#lab-experiment').value||null;
 if(action==='enable'||action==='save')for(const f of q('#lab-sources').querySelectorAll('input'))opts[f.name]=f.checked;
 calendar=await api('calendar',opts);
 view='cal';showCalendar();
 tell({enable:'已生成只读链接。请在系统日历完成订阅。',save:'已更新，现有订阅无需重新添加。',rotate:'已更换链接，请重新订阅。',disable:'已撤销旧链接。'}[action]);
 d.scrollTop=0
}
function appKey(value){
 const b=value.replace(/-/g,'+').replace(/_/g,'/');return Uint8Array.from(atob(b+'='.repeat((4-b.length%4)%4)),c=>c.charCodeAt(0))
}
async function changePush(key){
 if(key==='test'){
   await api('push',{action:'test',endpoint:sub.endpoint});
   tell('推送服务已接受测试，请确认本机实际收到。');return
 }
 const next=pushChannels();
 next[key]=!next[key];
 if(!next.steps&&!next.timers){
   info=await api('push',{action:'unsubscribe',endpoint:sub.endpoint});
   await sub.unsubscribe().catch(()=>{});sub=null
 }else if(info.subscribed){
   info=await api('push',{action:'channels',endpoint:sub.endpoint,...next})
 }else{
   if(Notification.permission!=='granted'&&await Notification.requestPermission()!=='granted'){
     if(Notification.permission==='denied')return showPush();
     throw Error('尚未允许通知，本机提醒未开启。')
   }
   // A browser subscription without a matching device may belong to another account.
   if(sub){await sub.unsubscribe();sub=null}
   sub=await swiper.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:appKey(info.publicKey)});
   info=await api('push',{action:'subscribe',subscription:sub.toJSON(),...next})
 }
 showPush();
 const active=pushChannels();
 if(active.steps!==next.steps||active.timers!==next.timers)throw Error('设置未生效，请重新打开本机推送。');
 // showPush replaces both switches. Only the acknowledged change should move.
 const changed=q(`.lab-channel[data-lab="${key}"]`);
 if(changed&&matchMedia('screen and (prefers-reduced-motion:no-preference) and (forced-colors:none)').matches){
  changed.dataset.toggled='';
  const clear=()=>{delete changed.dataset.toggled};
  changed.addEventListener('animationend',clear,{once:true});
  changed.addEventListener('animationcancel',clear,{once:true})
 }
}
d.addEventListener('cancel',e=>{if(busy)e.preventDefault()});
d.addEventListener('close',()=>{job++;d.replaceChildren();backup=null;calendar=null});
d.addEventListener('change',async e=>{
 const f=e.target.files?.[0];if(!f||e.target.id!=='lab-file')return;
 const marker=job;backup=null;q('#lab-preview').textContent='';
 try{
  if(f.size>34*1024*1024)throw Error('文件超过导入上限。');
  const v=JSON.parse(await f.text());if(marker!==job)return;
  const title={guide:'批次、日志与样品',draft:'实验流程',trial:'试运行进度',templates:'模板库'};
  if(!v||Array.isArray(v)||Object.keys(v).some(k=>!Object.hasOwn(title,k)))throw Error('请使用同步中心导出的完整 JSON 副本。');
  const items=Object.keys(v).filter(k=>v[k]!=null);
  if(!items.length)throw Error('文件内没有可导入的数据。');
  if(v.draft)Schedule.calc(v.draft);if(v.trial)Schedule.calc(v.trial.doc);if(v.templates)v.templates.forEach(x=>Schedule.calc(x));
  const snap=LabSync.snapshot();
  if(!snap.ready)throw Error('请等待同步完成后重新选择文件。');
  backup={scope:snap.scope,versions:snap.versions,docs:v};
  q('#lab-preview').innerHTML=`<div class="lab-card"><b>即将替换以下数据</b><p>${items.map(k=>title[k]).join('、')}</p></div>${a('import','确认导入并刷新','btn primary lab-wide')}`;
  tell('')
 }catch(x){if(marker===job)tell(x.message,true)}
});
document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-lab]');if(!b||busy)return;
 const key=b.dataset.lab;
 if(b.classList.contains('brand'))selection='';
 if(b.dataset.id!=null)selection=b.dataset.id;
 if(labels[key])return open(key);
 if(key==='close'){d.close();return}
 if(key==='single'){const r=chosen();if(r&&!r.paused&&when(r)>now())exportICS(r);else tell('此计时已结束或暂停。',true);return}
 const push=['steps','timers','test'].includes(key);
 waiting(true);
 try{
   if(key.startsWith('member-'))return await memberAction(key.slice(7),b);
   if(key==='address'||key==='copy'){
     const val=key==='address'?location.origin+'/':calendar.url;
     try{await navigator.clipboard.writeText(val);tell('已复制，请妥善保管。')}
     catch{
       let z=q('#lab-url');
       if(z)z.closest('details').open=true;else{z=document.createElement('input');z.value=val;z.readOnly=true;q('.lab-body').append(z)}
       z.focus();z.select();tell('请手动复制选中的地址。')
     }
   }else if(key==='native'&&installPrompt){await installPrompt.prompt();installPrompt=null;install()}
   else if(['enable','save','confirm-rotate','confirm-disable'].includes(key))await saveCal(key.replace('confirm-',''));
   else if(push)await changePush(key);
   else if(key==='import'&&backup){
     if(window.LabSync&&!LabSync.snapshot().ready)throw Error('请等待保存完成，再导入数据。');
     await api('import',backup);location.reload()
   }else if(key==='confirm-logout'){
     if(window.LabSync&&!LabSync.snapshot().ready)throw Error('请先完成同步再退出。');
     let endpoint;
     if(supported)try{
       const registration=await navigator.serviceWorker.getRegistration();
       endpoint=(await registration?.pushManager.getSubscription())?.endpoint;
     }catch{}
     await api('session',{endpoint},'logout');notifyLoginChange();location.replace('/')
   }
 }catch(e){
   if(push&&[404,410].includes(e.status)){info.subscribed=false;showPush()}
   tell(e.message||'操作未完成，请重试。',true)
 }finally{
   waiting(false);
   if(push&&d.open)(q(`[data-lab="${key}"]:enabled`)||q('.lab-tab.on'))?.focus()
 }
});
window.LabReminders=Object.freeze({open,launch,update});

function exportICS(r){
 const time=t=>new Date(t).toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'');
 const escape=s=>s.replace(/\\/g,'\\\\').replace(/\r\n?|\n/g,'\\n').replace(/[,;]/g,m=>'\\'+m);
 const enc=new TextEncoder();
 function fold(line){let out='',bytes=0;for(const c of line){const n=enc.encode(c).length;if(bytes+n>75){out+='\r\n ';bytes=1}out+=c;bytes+=n}return out}
 const end=Math.ceil(when(r)/1000)*1000;
 const body=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Lab Notes//Timer//ZH','CALSCALE:GREGORIAN','BEGIN:VEVENT',
 'UID:'+r.id+'@lab-timer','SEQUENCE:'+r.version,'DTSTAMP:'+time(now()),'DTSTART:'+time(end),'DTEND:'+time(end+60000),
 'SUMMARY:计时结束 · '+escape(r.label),'TRANSP:TRANSPARENT','BEGIN:VALARM','ACTION:DISPLAY','TRIGGER:PT0S',
 'DESCRIPTION:计时结束 · '+escape(r.label),'END:VALARM','END:VEVENT','END:VCALENDAR',''].map(fold).join('\r\n');
 const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([body],{type:'text/calendar;charset=utf-8'}));
 link.download='到期提醒-'+r.id.slice(0,6)+'.ics';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),60000)
}
})();
