const form=document.getElementById('access'),message=document.getElementById('feedback'),btn=form.querySelector('button');
form.onsubmit=async e=>{
 e.preventDefault();if(btn.disabled)return;
 btn.disabled=true;message.textContent='';
 try{
   const r=await fetch('/api/session',{method:'POST',headers:{'Content-Type':'application/json','X-Lab-Action':'login'},body:JSON.stringify({username:form.elements.username.value,password:form.elements.password.value})});
   if(!r.ok){message.textContent=(await r.json()).error;return}
   try{localStorage.setItem('lab-auth-event',crypto.randomUUID())}catch{}
   form.reset();if(location.pathname==='/login.html')location.replace('/');else location.reload()
 }catch{message.textContent='暂时无法连接服务器，请重试。'}finally{btn.disabled=false}
};
