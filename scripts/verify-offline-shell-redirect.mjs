import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { serviceWorkerHarness, mime } from './sw-test-harness.mjs';
const currentCache=readFileSync(new URL('../public/sw.js',import.meta.url),'utf8').match(/const CACHE='([^']+)'/)?.[1];
assert(currentCache);

// A real HTTP 307 is essential: a synthetic Response has redirected=false and
// cannot reproduce the flag that broke manual-redirect navigation responses.
let assetFailure=false,privateRedirect=false;
const server=createServer((request,response)=>{
  const path=new URL(request.url,'http://test').pathname;
  if(path==='/offline.html'){response.writeHead(307,{Location:privateRedirect?'/':'/offline'});response.end();return;}
  if(assetFailure&&path==='/offline-expense.js'){response.writeHead(503);response.end('failed');return;}
  if(path==='/'){response.writeHead(200,{'Content-Type':'text/html'});response.end('PRIVATE_TRIP_SENTINEL');return;}
  response.writeHead(200,{'Content-Type':mime(path)});response.end(path==='/offline'?'PUBLIC_OFFLINE_SHELL':'PUBLIC_ASSET:'+path);
});
server.listen(0,'127.0.0.1');await once(server,'listening');
const origin='http://127.0.0.1:'+server.address().port;
const initial={'itinera-offline-shell-v3':{'/offline.html':new Response('OLD_SHELL', {headers:{'Content-Type':'text/html'}})},'itinera-street-maps-v1':{'/street-maps/lisbon.json':new Response('SAVED_MAP')},'other-app':{'/own':new Response('OTHER')}};
let online=true,calls=0;
const network=async(input,options)=>{calls++;if(!online)throw Error('No connection');return fetch(input instanceof Request?input:input.url,options);};
try{
  const redirected=await fetch(origin+'/offline.html');assert(redirected.redirected);assert.equal(new URL(redirected.url).pathname,'/offline');await redirected.body.cancel();
  const sw=serviceWorkerHarness({origin,initial,fetch:network});
  await sw.install();assert.equal(sw.skipped,1);
  const cache=await sw.caches.open(currentCache),saved=await cache.match('/offline.html');
  assert.equal(saved.redirected,false);assert.equal(saved.url,'');assert.equal(await saved.text(),'PUBLIC_OFFLINE_SHELL');
  assert(!sw.stores.has(currentCache+'-installing'));
  await sw.activate();assert.equal(sw.claimed,1);assert(!sw.stores.has('itinera-offline-shell-v3'));assert(sw.stores.has('itinera-street-maps-v1'));assert(sw.stores.has('other-app'));
  const before=calls;
  for(const path of['/offline.html','/offline','/offline?scenario=22']){const response=await sw.respond(path);assert.equal(response.redirected,false);assert.equal(await response.text(),'PUBLIC_OFFLINE_SHELL');}
  assert.equal(calls,before,'explicit offline navigation must not contact the network');
  online=false;
  const fallback=await sw.respond('/?view=plan');assert.equal(fallback.redirected,false);assert.equal(await fallback.text(),'PUBLIC_OFFLINE_SHELL');
  const asset=await sw.respond('/offline-store.js?retry=1',{mode:'cors'});assert.equal(await asset.text(),'PUBLIC_ASSET:/offline-store.js');
  assert.equal(sw.respond('/api/trip',{mode:'cors'}),null);assert.equal(sw.respond('/anything',{method:'POST'}),null);assert.equal(sw.respond('https://other.test/file',{mode:'cors'}),null);
  online=true;const page=await sw.respond('/');assert.equal(await page.text(),'PRIVATE_TRIP_SENTINEL');assert(!sw.written.some(item=>item.path==='/'),'private HTML must never be stored');
  const writesBefore=sw.written.length;online=false;await(await sw.respond('/')).text();assert.equal(sw.written.length,writesBefore,'fallback must never cache a private navigation');

  online=true;assetFailure=true;const failed=serviceWorkerHarness({origin,initial,fetch:network});await assert.rejects(()=>failed.install());assert.equal(failed.skipped,0);assert(failed.stores.has('itinera-offline-shell-v3'));assert(failed.stores.has('itinera-street-maps-v1'));assert(!failed.stores.has(currentCache));assert(!failed.stores.has(currentCache+'-installing'));
  assetFailure=false;const quota=serviceWorkerHarness({origin,initial,fetch:network,failPut:(name,path)=>name===currentCache&&path==='/offline-map.js'});await assert.rejects(()=>quota.install(),/Quota/);assert.equal(quota.skipped,0);assert(quota.stores.has('itinera-offline-shell-v3'));assert(!quota.stores.has(currentCache));assert(!quota.stores.has(currentCache+'-installing'));
  privateRedirect=true;const bad=serviceWorkerHarness({origin,initial,fetch:network});await assert.rejects(()=>bad.install(),/redirect/);assert(!bad.written.some(item=>item.path==='/offline.html'),'a redirect to the authenticated app must not enter the public shell');
  console.log(JSON.stringify({actual307ResponseWasRedirected:true,cachedResponseRedirectFlagReset:true,offlineAliasesCacheFirst:true,privateNavigationNeverCached:true,networkFailureUsesPublicShell:true,failedInstallPreservesOldShellAndMaps:true,partialNewShellRollback:true,privateRedirectRejected:true}));
}finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
