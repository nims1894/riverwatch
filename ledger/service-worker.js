/* Ledger: isolated scope, no storage of authenticated data or credentials. */
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url);
 if(req.method!=='GET'||url.origin!==self.location.origin||!url.pathname.startsWith(new URL(self.registration.scope).pathname))return;
 if(req.mode==='navigate')event.respondWith(fetch(req,{cache:'no-store'}).catch(()=>new Response('<!doctype html><html lang="ko"><meta name="viewport" content="width=device-width,initial-scale=1"><title>KORU Ledger</title><body style="font:16px system-ui;padding:24px"><h1>KORU Ledger</h1><p>인터넷에 연결한 후 다시 열어주세요.</p><p>Connect to the internet to access Ledger.</p></body></html>',{headers:{'Content-Type':'text/html; charset=UTF-8','Cache-Control':'no-store'}})));
});
