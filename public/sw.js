const CACHE="maxsave-public-v4",MEDIA="maxsave-public-media-v2";const PUBLIC=["/","/style.css","/app.js","/icon.svg","/icon-192.png","/icon-512.png","/apple-touch-icon.png","/manifest.json"];
self.addEventListener("install",e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(PUBLIC)).then(()=>self.skipWaiting())));
self.addEventListener("activate",e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith("maxsave-public-")&&k!==CACHE&&k!==MEDIA).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener("fetch",e=>{const u=new URL(e.request.url);if(e.request.method!=="GET"||u.origin!==location.origin||u.search)return;
if(/^\/media\/[a-f0-9-]{36}\.webp$/.test(u.pathname)){e.respondWith((async()=>{const c=await caches.open(MEDIA);const hit=await c.match(e.request);if(hit)return hit;const r=await fetch(e.request);if(r.ok&&r.headers.get("Content-Type")==="image/webp"){try{await c.put(e.request,r.clone());const keys=await c.keys();for(const k of keys.slice(0,Math.max(0,keys.length-150)))await c.delete(k);}catch{}}return r;})());return;}
if(!PUBLIC.includes(u.pathname))return;
const refresh=(async()=>{const c=await caches.open(CACHE);const r=await fetch(e.request);if(r.ok)try{await c.put(e.request,r.clone())}catch{}return r;})();
e.waitUntil(refresh.then(()=>{},()=>{}));e.respondWith((async()=>{const hit=await caches.match(e.request,{cacheName:CACHE});return hit||await refresh;})());
});
