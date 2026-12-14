const CACHE="dsget-shell-v7";
const FILES=["./","./index.html","./style.css","./app.js","./manifest.webmanifest","./icon.svg","./synology-download-station.png"];
self.addEventListener("install",e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting())));
self.addEventListener("activate",e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener("fetch",e=>{
 const u=new URL(e.request.url);
 if(u.origin!==location.origin||e.request.method!=="GET")return;
 if(u.pathname.endsWith("/api.php")){e.respondWith(fetch(e.request,{cache:"no-store"}));return}
 e.respondWith(fetch(e.request,{cache:"no-store"}).then(r=>{
   if(r.ok){const copy=r.clone();caches.open(CACHE).then(c=>c.put(e.request,copy))}
   return r;
 }).catch(()=>caches.match(e.request).then(hit=>hit||caches.match("./index.html"))));
});