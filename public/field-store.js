'use strict';
// The unlock phrase and the non-extractable key live only in this tab.
// Each write compares the previous revision inside one IndexedDB transaction.
const FieldStore=(()=>{
 const encoder=new TextEncoder(),encode=x=>encoder.encode(x);
 const random=n=>crypto.getRandomValues(new Uint8Array(n));
 const limit=48*1024*1024;
 async function keyFor(phrase,salt){
  const material=await crypto.subtle.importKey('raw',encode(phrase),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',iterations:600000,salt},material,
   {name:'AES-GCM',length:256},false,['encrypt','decrypt'])
 }
 async function seal(key,slot,salt,state,revision){
  const iv=random(12),data=encode(JSON.stringify(state));
  if(data.length>limit)throw Error('离线空间已达 48 MiB，请先同步或移除已同步的副本。');
  const bytes=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encode(slot+':'+revision)},key,data);
  return {iv,salt,bytes,revision}
 }
 async function unseal(key,slot,row){
  const data=await crypto.subtle.decrypt({name:'AES-GCM',iv:row.iv,additionalData:encode(slot+':'+row.revision)},key,row.bytes);
  return JSON.parse(new TextDecoder().decode(data))
 }
 function connect(){
  return new Promise((resolve,reject)=>{
   const req=indexedDB.open('lab-field-v1',1);
   req.onupgradeneeded=()=>req.result.createObjectStore('copies');
   req.onblocked=req.onerror=()=>reject(Error('无法使用设备存储，请检查浏览器权限。'));
   req.onsuccess=()=>resolve(req.result);
  })
 }
 async function access(slot,revision,next){
  const db=await connect();
  try{
   return await new Promise((resolve,reject)=>{
    const tx=db.transaction('copies',revision===undefined?'readonly':'readwrite');
    const store=tx.objectStore('copies'),req=store.get(slot);
    req.onsuccess=()=>{
     if(revision===undefined)return;
     if((req.result?.revision??null)!==revision){
      reject(Error('此设备的其他页面已更新离线副本，请复制未保存内容并重新解锁。'));tx.abort();return
     }
     if(next)store.put(next,slot);else store.delete(slot);
    };
    tx.oncomplete=()=>resolve(req.result);
    tx.onabort=()=>reject(Error('未能保存到设备，请检查可用空间。'));
   })
  }finally{db.close()}
 }
 async function open(user,phrase,scope,create=false){
  if(!crypto.subtle||!globalThis.indexedDB)throw Error('需要 HTTPS 与可用的浏览器存储。');
  const slot=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encode('field:'+user))),x=>x.toString(16).padStart(2,'0')).join('');
  const row=await access(slot);
  if(create&&row)throw Error('此账号已有离线副本，请切换到解锁。');
  if(!create&&!row)throw Error('此设备没有该账号的离线副本，请联网后先启用。');
  if(create&&(!scope||phrase.length<10))throw Error('请联网登录并设置至少 10 个字符的独立口令。');
  const salt=row?.salt||random(16),key=await keyFor(phrase,salt);
  let revision=row?.revision??null,state;
  if(row){
   try{state=await unseal(key,slot,row)}catch{throw Error('口令错误或本机副本无法读取。')}
   if(state.user!==user||scope&&state.scope!==scope)throw Error('工作区已变更。请在独立离线页解锁旧副本，先导出待同步内容。')
  }else state={user,scope,packs:[],jobs:[]};
  const vault={
   get state(){return state},
   async assertCurrent(){
    if((await access(slot))?.revision!==revision)throw Error('离线副本在其他页面已更新，请重新解锁后同步。')
   },
   async save(next){
    const rev=crypto.randomUUID(),value=await seal(key,slot,salt,next,rev);
    await access(slot,revision,value);
    revision=rev;state=next;
   },
   async clear(){
    if(state.jobs.length)throw Error('还有待同步内容，暂不能清除。');
    await access(slot,revision,null);state=null;
   }
  };
  if(!row)await vault.save(state);
  return vault
 }
 return {open,keyFor,seal,unseal}
})();
if(typeof window==='undefined')globalThis.FieldStore=FieldStore;
