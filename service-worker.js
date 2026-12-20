// Secure RiverWatch: online authentication and authenticated data are never cached.
self.addEventListener("install",()=>self.skipWaiting());
self.addEventListener("activate",event=>{
  event.waitUntil((async()=>{
    const names=await caches.keys();
    await Promise.all(names.filter(name=>name.startsWith("riverwatch-")).map(name=>caches.delete(name)));
    await self.clients.claim();
  })());
});
self.addEventListener("fetch",event=>{
  const request=event.request;
  if(request.method!=="GET")return;
  const url=new URL(request.url);
  if(url.origin!==self.location.origin)return;
  // No stale navigation or executable scripts from the former public-data application.
  if(request.mode==="navigate"||request.destination==="script"||url.pathname.endsWith(".js")){
    event.respondWith(fetch(request,{cache:"no-store"}));
  }
});
