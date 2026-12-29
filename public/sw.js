'use strict';
// Only an anonymous offline notice and icons enter CacheStorage.
const cacheName='lab-public-v5.5.1',fallback='/offline.html';
const shell=[fallback,'/icon-192.png','/login.css','/apple-touch-icon.png'];
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const cache=await caches.open(cacheName);await cache.addAll(shell);
 await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 for(const key of await caches.keys())if(key.startsWith('lab-public-')&&key!==cacheName)await caches.delete(key);
 await self.clients.claim()
})()));
self.addEventListener('fetch',e=>{
 const url=new URL(e.request.url);
 if(url.origin!==self.location.origin||e.request.method!=='GET')return;
 if(e.request.mode==='navigate'&&['/','/dashboard.html','/archive.html','/index.html','/editor','/editor.html'].includes(url.pathname)){
  e.respondWith(fetch(e.request).catch(()=>caches.match(fallback)));return
 }
 if(shell.includes(url.pathname))e.respondWith(fetch(e.request).catch(()=>caches.match(url.pathname)));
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
