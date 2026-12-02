const V="podcast-brno-v21";
const CORE=["./","index.html","config.js","manifest.webmanifest","icon.svg","logo-felix.png","logo-felix-biele.png"];
self.addEventListener("install",e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(CORE)));self.skipWaiting()});
self.addEventListener("activate",e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==V).map(x=>caches.delete(x)))));self.clients.claim()});
self.addEventListener("fetch",e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=="GET"||u.hostname.includes("supabase")) return;
  if(u.origin===location.origin){
    // sieť najprv (aby sa načítala nová verzia), offline z vyrovnávacej pamäte
    e.respondWith(fetch(e.request).then(r=>{const c=r.clone();caches.open(V).then(x=>x.put(e.request,c));return r}).catch(()=>caches.match(e.request,{ignoreSearch:true}).then(r=>r||caches.match("index.html"))));
  }else if(u.hostname.includes("fonts.g")||u.hostname==="unpkg.com"||u.hostname==="tile.openstreetmap.org"){
    e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request).then(n=>{const c=n.clone();caches.open(V).then(x=>x.put(e.request,c));return n})));
  }
});
