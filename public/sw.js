'use strict';
// Cache only the anonymous shell. User documents never enter CacheStorage.
const cacheName='lab-public-v6.1.1',fallback='/offline.html';
const guideImages=['overview','record','start','analysis','mobile','calendar','workflow','ics'].map(topic=>'/wiki-'+topic+'.png');
const shell=[fallback,'/wiki.html','/wiki.css','/wiki.js',...guideImages,
 '/appearance.css','/favicon.svg','/icon-192.png','/login.css','/apple-touch-icon.png','/field.css','/field-store.js','/field.js','/record-inputs.js','/data-model.js','/sample-inputs.css'];
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const cache=await caches.open(cacheName);await cache.addAll(shell);
 await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 for(const key of await caches.keys())if(key.startsWith('lab-public-')&&key!==cacheName)await caches.delete(key);
 await self.clients.claim()
})()));
async function networkFirst(request,offline){
 try{
  const response=await fetch(request);
  if(response.status<500)return response;
  return await caches.match(offline)||response
 }catch(error){
  const copy=await caches.match(offline);
  if(copy)return copy;
  throw error
 }
}
self.addEventListener('fetch',e=>{
 const url=new URL(e.request.url);
 if(url.origin!==self.location.origin||e.request.method!=='GET')return;
 if(e.request.mode==='navigate'&&['/','/field.html','/dashboard.html','/archive.html','/index.html','/editor','/editor.html'].includes(url.pathname)){
  e.respondWith(networkFirst(e.request,fallback));return
 }
 if(shell.includes(url.pathname))e.respondWith(networkFirst(e.request,url.pathname));
});
const stepToken=value=>typeof value==='string'&&/^[0-9a-f]{32}$/.test(value)?value:'';
self.addEventListener('push',e=>{
 let data={};try{data=e.data.json()||{}}catch{}
 const step=data.type==='step';
 e.waitUntil(self.registration.showNotification('知格',{
  body:data.body||(step?'实验步骤提醒。':'倒计时已到期。'),icon:'/icon-192.png',tag:data.tag||(step?'step':'timer'),lang:'zh-CN',requireInteraction:false,
  ...(step?{data:{type:'step',token:stepToken(data.token)}}:{})
 }))
});
self.addEventListener('notificationclick',e=>{
 e.notification.close();
 e.waitUntil((async()=>{
   const all=await self.clients.matchAll({type:'window',includeUncontrolled:true});
   if(e.notification.data?.type==='step'){
    const token=stepToken(e.notification.data.token);
    // Never navigate an editor away from its work, or trust a push-supplied URL.
    for(const tab of all){
     const url=new URL(tab.url);
     if(url.origin!==self.location.origin||!['/','/dashboard.html','/login.html'].includes(url.pathname))continue;
     try{
      await tab.focus();tab.postMessage({type:'open-step',token});return
     }catch{/* The window closed while the notification was being handled. */}
    }
    return self.clients.openWindow('/#step='+token)
   }
   for(const tab of all){
    const url=new URL(tab.url);
    if(url.origin!==self.location.origin||!['/','/dashboard.html','/archive.html','/editor','/editor.html','/index.html'].includes(url.pathname))continue;
    try{
     await tab.focus();tab.postMessage({type:'open-timers'});return
    }catch{/* A suspended tab can disappear between matchAll and focus. */}
   }
   return self.clients.openWindow('/?timers=1')
 })())
});
