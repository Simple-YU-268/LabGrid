import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {generateVAPIDKeys} from 'web-push';
import {createLab} from '../server/main.mjs';

const origin='https://lab.example.org';
const password=randomUUID();
const draft=title=>({title,id:'test',revision:1,t0:'2026-01-01T09:00',nodes:[]});
const timer=()=>({action:'start',label:'Test',duration:60000,id:randomUUID()});
const device=()=>({action:'subscribe',subscription:{
  endpoint:'https://web.push.apple.com/'+randomUUID(),expirationTime:null,
  keys:{p256dh:generateVAPIDKeys().publicKey,auth:randomBytes(16).toString('base64url')}
}});
function fixture(t,config={}){
  const dir=mkdtempSync(join(tmpdir(),'lab-members-'));
  const deliveries=[];
  const options={filename:join(dir,'lab.sqlite'),password,origin,autoTick:false,
    send:async sub=>{deliveries.push(sub.endpoint)},...config};
  let lab=createLab(options);
  t.after(async()=>{if(lab.db.isOpen)await lab.close();rmSync(dir,{recursive:true,force:true})});
  const start=()=>{lab=createLab(options)};
  const raw=(user,path,body,action)=>lab.handle(new Request(new URL(path,origin),{
    method:body?'POST':'GET',headers:{origin,cookie:user?.cookie||'','X-Lab-Scope':user?.scope||'',
      ...(user?.run?{'X-Lab-Experiment':user.run}:{}),'X-Lab-Action':action||'','Content-Type':'application/json'},body:JSON.stringify(body)
  }),'loop');
  async function login(username='owner',secret=password,status=200){
    const r=await raw(null,'/api/session',{username,password:secret},'login');
    assert.equal(r.status,status);
    if(status===200)return {scope:(await r.json()).scope,cookie:r.headers.get('set-cookie').split(';')[0]};
  }
  async function api(user,path,body,status=200){
    const r=await raw(user,'/api/'+path,body,({workspace:'sync',timers:'timer'})[path.split('?')[0]]||path);
    assert.equal(r.status,status,path);
    return r.json();
  }
  async function enable(u){
    const prefs=await api(u,'calendar');
    return (await api(u,'calendar',{...prefs,action:'enable',showNames:true})).url;
  }
  return {dir,options,deliveries,get lab(){return lab},start,raw,login,api,enable};
}

export {fixture,password,timer,device,draft,origin};
