const cacheName='petik-offline-v18';
const assets=['./','./petik.js','./sections.js','./embedded.js','./lyrics.js','./transcribe.js','./contoh.wav','./harmony.js','./practice.js','./vocabulary.js','./timing.js','./collection.js','./backup.js','./manifest.webmanifest','./icon-192.png','./icon-512.png'];
self.addEventListener('install',event=>event.waitUntil(caches.open(cacheName).then(c=>c.addAll(assets)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(Promise.all(['petik-offline-v1','petik-offline-v2','petik-offline-v3','petik-offline-v4','petik-offline-v5','petik-offline-v6','petik-offline-v7','petik-offline-v8','petik-offline-v9','petik-offline-v10','petik-offline-v11','petik-offline-v12','petik-offline-v13','petik-offline-v14','petik-offline-v15','petik-offline-v16'].map(key=>caches.delete(key))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url);
 if(req.method!=='GET')return;
 if(url.hostname==='cdn.jsdelivr.net'){
   event.respondWith((async()=>{
     const cache=await caches.open('petik-speech-runtime-v1');
     const saved=await cache.match(req);if(saved)return saved;
     const response=await fetch(req);if(response.ok)await cache.put(req,response.clone());return response;
   })());return;
 }
 if(url.origin!==self.location.origin)return;
 const key=req.mode==='navigate'?'./':assets.find(a=>a!=='./'&&url.pathname===new URL(a,self.registration.scope).pathname);
 if(key)event.respondWith(caches.open(cacheName).then(async c=>(await c.match(key))||fetch(req)));
});
