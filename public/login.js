const form=document.getElementById('access'),message=document.getElementById('feedback'),btn=form.querySelector('button');
const activation=document.getElementById('activation'),codeLabel=document.getElementById('code-label');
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
   try{localStorage.setItem('lab-auth-event',crypto.randomUUID())}catch{}
   form.reset();if(location.pathname==='/login.html')location.replace('/');else location.reload()
 }catch{message.textContent='暂时无法连接服务器，请重试。'}finally{btn.disabled=false}
};
