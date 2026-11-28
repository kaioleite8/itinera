import { runInNewContext } from 'node:vm';
import { readFileSync } from 'node:fs';
export function serviceWorkerHarness({ origin='https://test.local', fetch: fetcher, initial={}, failPut }={}) {
  const stores=new Map(Object.entries(initial).map(([name,entries])=>[name,new Map(Object.entries(entries).map(([path,response])=>[new URL(path,origin).href,response.clone()]))]));
  const handlers={},written=[],deleted=[];let skipWaiting=0,claimed=0;
  const caches={async keys(){return[...stores.keys()];},async delete(name){deleted.push(name);return stores.delete(name);},async open(name){if(!stores.has(name))stores.set(name,new Map());const values=stores.get(name);return{async put(path,response){const url=new URL(typeof path==='string'?path:path.url,origin).href;if(failPut?.(name,new URL(url).pathname))throw Error('Quota exceeded');values.set(url,response.clone());written.push({cache:name,path:new URL(url).pathname});},async match(path){return values.get(new URL(typeof path==='string'?path:path.url,origin).href)?.clone();}};}};
  class BrowserRequest extends Request { constructor(input,options){super(typeof input==='string'||input instanceof URL?new URL(String(input),origin):input,options);} }
  runInNewContext(readFileSync(new URL('../public/sw.js',import.meta.url),'utf8'),{Request:BrowserRequest,Response,Headers,URL,AbortController,setTimeout,clearTimeout,fetch:fetcher,caches,self:{location:{origin},addEventListener:(name,handler)=>handlers[name]=handler,skipWaiting:async()=>{skipWaiting++;},clients:{claim:async()=>{claimed++;}}}});
  const lifecycle=async name=>{let pending;handlers[name]({waitUntil:promise=>{pending=promise;}});return pending;};
  return{caches,stores,written,deleted,install:()=>lifecycle('install'),activate:()=>lifecycle('activate'),get skipped(){return skipWaiting;},get claimed(){return claimed;},respond(path,{mode='navigate',method='GET',redirect='manual'}={}){let result=null;handlers.fetch({request:{url:new URL(path,origin).href,mode,method,redirect},respondWith:promise=>{result=promise;}});return result;}};
}
export function mime(path){return path.endsWith('.html')||path==='/offline'?'text/html':path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':path.endsWith('.png')?'image/png':path.endsWith('.woff2')?'font/woff2':'application/manifest+json';}
