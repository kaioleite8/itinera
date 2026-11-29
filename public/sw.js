// Bump this version whenever the public shell changes. The preceding version
// remains active until every file of the new shell has been downloaded.
const CACHE='itinera-offline-shell-v2';
// Street packs are downloaded explicitly by offline-map.js into a separate
// cache. Installing the shell never bulk-downloads maps or private trip data.
const ASSETS=['/device-lock.js','/stay-details.js','/fonts/itinera-fonts.css','/fonts/redhat-text-regular.woff2','/fonts/redhat-text-medium.woff2','/fonts/redhat-text-semibold.woff2','/fonts/redhat-text-bold.woff2','/fonts/redhat-display-semibold.woff2','/fonts/redhat-display-bold.woff2','/offline.html','/offline.css','/offline-view.js','/offline-store.js','/offline-sync.js','/offline-expense.js','/offline-routing.js','/offline-map.js','/offline-map-geometry.js','/offline-map.css','/map-world.json','/vendor/leaflet/leaflet.js','/vendor/leaflet/leaflet.css','/manifest.webmanifest','/brand/itinera-mark.svg','/brand/app-icon-192.png','/brand/app-icon-512.png','/brand/app-icon-maskable-512.png','/brand/apple-touch-icon.png'];
function publicResponse(response,path){
  if(response.status!==200||response.type==='opaque'||response.type==='opaqueredirect')throw Error('Offline asset unavailable');
  if(response.url){const final=new URL(response.url),allowed=path==='/offline.html'?['/offline.html','/offline']:[path];if(final.origin!==self.location.origin||!allowed.includes(final.pathname))throw Error('Unexpected offline asset redirect');}
  const headers=new Headers(response.headers);
  const mime=headers.get('Content-Type')||'';
  if(path.endsWith('.html')&&!/text\/html/i.test(mime)||path.endsWith('.js')&&!/(java|ecma)script/i.test(mime)||path.endsWith('.css')&&!/text\/css/i.test(mime)||path.endsWith('.png')&&!/image\/png/i.test(mime)||(path.endsWith('.webmanifest')||path.endsWith('.json'))&&!/json/i.test(mime))throw Error('Unexpected offline asset content');
  if(path.endsWith('.woff2')&&!/^(font\/woff2|application\/(?:font-woff2|octet-stream))(?:;|$)/i.test(mime))throw Error('Unexpected font content');
  // Static Assets redirects /offline.html to /offline. A cached response that
  // followed a redirect cannot satisfy a manual-redirect navigation request.
  // Reconstructing it resets the internal URL list and redirected flag.
  headers.delete('Content-Encoding');headers.delete('Content-Length');
  return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
}
async function prepareShell(){
  const staging=CACHE+'-installing',alreadyPresent=(await caches.keys()).includes(CACHE);
  await caches.delete(staging);
  try{
    const temporary=await caches.open(staging);
    for(const path of ASSETS){const response=await fetch(new Request(new URL(path,self.location.origin),{cache:'reload',redirect:'follow'}));await temporary.put(path,publicResponse(response,path));}
    const complete=await caches.open(CACHE);
    for(const path of ASSETS){const response=await temporary.match(path);if(!response)throw Error('Offline shell incomplete');await complete.put(path,response);}
  }catch(error){if(!alreadyPresent)await caches.delete(CACHE);throw error;}
  finally{await caches.delete(staging);}
}
async function shell(){const cache=await caches.open(CACHE),response=await cache.match('/offline.html');return response?publicResponse(response,'/offline.html'):null;}
function unavailable(){return new Response('Abram o app com internet para preparar a cópia offline.',{status:503,headers:{'Content-Type':'text/plain;charset=utf-8'}});}
self.addEventListener('install',event=>event.waitUntil(prepareShell().then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('itinera-offline-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url);
  if(event.request.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/api/'))return;
  if(event.request.mode==='navigate'){
    if(url.pathname==='/offline'||url.pathname==='/offline.html'){
      event.respondWith((async()=>{const saved=await shell();if(saved)return saved;try{return publicResponse(await fetch(new Request(new URL('/offline.html',self.location.origin),{redirect:'follow'})),'/offline.html');}catch{return unavailable();}})());return;
    }
    event.respondWith((async()=>{const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),5000);try{const response=await fetch(event.request,{signal:controller.signal});if(response.status>=500)throw Error('Unavailable');return response;}catch{return await shell()||unavailable();}finally{clearTimeout(timer);}})());return;
  }
  if(ASSETS.includes(url.pathname))event.respondWith(caches.open(CACHE).then(cache=>cache.match(url.pathname)).then(hit=>hit||fetch(event.request)));
});
