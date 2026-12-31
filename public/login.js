const form=document.getElementById('access'),message=document.getElementById('feedback'),btn=form.querySelector('button');
const activation=document.getElementById('activation'),codeLabel=document.getElementById('code-label');
// The login screen may be served in place on a protected route. Keep the
// last notification intent, never a redirect URL supplied by a push.
let openTimers=location.search==='?timers=1';
navigator.serviceWorker?.addEventListener('message',e=>{
 if(e.data?.type==='open-timers'){
  openTimers=true;
  message.textContent='登录后查看计时器。'
 }
 if(e.data?.type==='open-step'&&typeof e.data.token==='string'&&/^[0-9a-f]{32}$/.test(e.data.token)){
  openTimers=false;
  history.replaceState(null,'',(location.search==='?timers=1'?location.pathname:'')+'#step='+e.data.token);
  message.textContent='登录后查看步骤提醒。'
 }
});
form.onsubmit=async e=>{
 e.preventDefault();if(btn.disabled)return;
 btn.disabled=true;message.textContent='';
 try{
   const fields=form.elements;
   const body={username:fields.username.value,password:fields.password.value};
   if(!activation.hidden){
     body.newPassword=fields.newPassword.value;
     if([...body.newPassword].length<6){message.textContent='新密码至少需要 6 个字符。';return}
     if(body.newPassword!==fields.repeat.value){message.textContent='两次输入的密码不一致。';return}
     if(!codeLabel.hidden)body.setupCode=fields.setupCode.value.trim();
   }
   const r=await fetch('/api/session',{method:'POST',headers:{'Content-Type':'application/json','X-Lab-Action':'login'},body:JSON.stringify(body)});
   if(!r.ok){message.textContent=(await r.json()).error;return}
   const result=await r.json();
   if(result.mustChangePassword){
     activation.hidden=false;codeLabel.hidden=!result.requiresCode;
     btn.textContent='保存新密码';
     message.textContent='首次登录请先修改初始密码。';
     (result.requiresCode?fields.setupCode:fields.newPassword).focus();return
   }
   if(result.passwordChanged){
     form.reset();activation.hidden=true;btn.textContent='进入工作区';
     message.textContent='密码已更新，请使用新密码登录。';fields.password.focus();return
   }
   try{sessionStorage.removeItem('lab-project-view')}catch{}
   try{localStorage.setItem('lab-auth-event',crypto.randomUUID())}catch{}
   form.reset();
   if(openTimers)location.replace('/?timers=1');
   else if(location.pathname==='/login.html')location.replace('/'+(/^#step=[0-9a-f]{32}$/.test(location.hash)?location.hash:''));
   else location.reload()
 }catch{message.textContent='暂时无法连接服务器，请重试。'}finally{btn.disabled=false}
};
