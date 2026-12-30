'use strict';
// Cache only the anonymous shell. User documents never enter CacheStorage.
const cacheName='lab-public-v5.11.2',fallback='/offline.html';
const shell=[fallback,'/wiki.html','/wiki.css','/wiki.js','/wiki-overview.png','/wiki-record.png','/wiki-start.png','/appearance.css','/icon-192.png','/login.css','/apple-touch-icon.png','/field.css','/field-store.js','/field.js','/record-inputs.js','/data-model.js','/sample-inputs.css'];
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
self.addEventListener('push',e=>{
 let data={};try{data=e.data.json()}catch{}
 e.waitUntil(self.registration.showNotification('发酵手记',{
  body:data.body||'倒计时已到期。',icon:'/icon-192.png',tag:data.tag||'timer',lang:'zh-CN',requireInteraction:false
 }))
});
self.addEventListener('notificationclick',e=>{
 e.notification.close();
 e.waitUntil((async()=>{
   const all=await self.clients.matchAll({type:'window',includeUncontrolled:true});
   for(const tab of all){
    const url=new URL(tab.url);
    if(url.origin===self.location.origin&&['/','/dashboard.html','/archive.html','/editor','/editor.html','/index.html'].includes(url.pathname)){
      await tab.focus();tab.postMessage({type:'open-timers'});return
    }
   }
   return self.clients.openWindow('/?timers=1')
 })())
});
