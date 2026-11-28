import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {sameOriginMutation,readBoundedText} from '../lib/request-security.ts';
import {RESERVE_LOGIN_ATTEMPT,LOGIN_WINDOW,reserveLoginAttempt} from '../lib/login-throttle.ts';
import {secureResponse,BROWSER_SECURITY_HEADERS} from '../worker/response-security.ts';

const app=process.env.ITINERA_URL||'http://localhost:5174';
for(const headers of [{Origin:app},{'Sec-Fetch-Site':'same-origin'},{Referer:app+'/?view=plan'},{}, {'Sec-Fetch-Site':'none'}]){
 assert(sameOriginMutation(new Request(app+'/api/trip',{method:'PATCH',headers})),JSON.stringify(headers));
}
for(const headers of [{Origin:'https://other.invalid'},{Origin:'null'},{'Sec-Fetch-Site':'cross-site'},{'Sec-Fetch-Site':'same-site'},{Referer:'https://other.invalid/form'},{Referer:'not a URL'}]){
 assert(!sameOriginMutation(new Request(app+'/api/trip',{method:'PATCH',headers})),JSON.stringify(headers));
}
assert.equal(await readBoundedText(new Request(app,{method:'POST',body:'{"pin":"1234"}'}),1024),'{"pin":"1234"}');
assert.equal(await readBoundedText(new Request(app,{method:'POST',body:'short',headers:{'Content-Length':'2048'}}),1024),null);
let canceled=false;
const chunks=new ReadableStream({start(controller){controller.enqueue(new Uint8Array(600));controller.enqueue(new Uint8Array(600));},cancel(){canceled=true;}});
assert.equal(await readBoundedText(new Request(app,{method:'POST',body:chunks,duplex:'half'}),1024),null);
assert(canceled,'Oversized chunked bodies must be stopped before buffering the rest');

const db=new DatabaseSync(':memory:');
db.exec('CREATE TABLE trip_login_attempts (key TEXT PRIMARY KEY,failures INTEGER NOT NULL,window_start INTEGER NOT NULL)');
const now=1800000000000,statement=db.prepare(RESERVE_LOGIN_ATTEMPT);
const reserve=(key,time)=>statement.get(key,time,time-LOGIN_WINDOW,time-LOGIN_WINDOW,time-LOGIN_WINDOW);
for(let i=1;i<=5;i++)assert.equal(reserve('one-device',now).failures,i);
for(let i=0;i<20;i++)assert.equal(reserve('one-device',now+1),undefined,'Attempts beyond five must not pass the atomic SQL gate');
assert.equal(db.prepare('SELECT failures FROM trip_login_attempts WHERE key=?').get('one-device').failures,5);
assert.equal(reserve('another-device',now).failures,1);
assert.equal(reserve('one-device',now+LOGIN_WINDOW).failures,1,'The next window must reopen exactly at its boundary');
const binding={prepare(sql){const s=db.prepare(sql);return{bind(...args){return{async first(){return s.get(...args)||null;}};}};}};
for(let i=0;i<4;i++)await reserveLoginAttempt(binding,'one-device',now+LOGIN_WINDOW);
const blocked=await reserveLoginAttempt(binding,'one-device',now+LOGIN_WINDOW+1000);assert.equal(blocked.allowed,false);assert.equal(blocked.retryAfter,899);
db.close();

const headers={'Set-Cookie':'itinera_session=opaque; HttpOnly; Secure; SameSite=Lax','Content-Type':'application/json','Content-Length':'2','Cache-Control':'public, max-age=600'};
const secured=secureResponse(new Response('{}',{headers}),new Request(app+'/api/route?points=private'));
for(const[name,value]of Object.entries(BROWSER_SECURITY_HEADERS))assert.equal(secured.headers.get(name),value);
assert.equal(secured.headers.get('Set-Cookie'),headers['Set-Cookie']);assert.equal(secured.headers.get('Content-Length'),'2');assert.match(secured.headers.get('Cache-Control'),/private, no-store/);assert.equal(await secured.text(),'{}');
const range=secureResponse(new Response('bytes',{status:206,headers:{'Content-Range':'bytes 2-6/10','Content-Length':'5'}}),new Request(app+'/downloads/Itinera.AppImage'));
assert.equal(range.status,206);assert.equal(range.headers.get('Content-Range'),'bytes 2-6/10');assert.equal(await range.text(),'bytes');
assert(!secureResponse(new Response('ok'),new Request('http://localhost:5174/')).headers.has('Strict-Transport-Security'));
const staticHeaders=readFileSync(new URL('../public/_headers',import.meta.url),'utf8');
for(const[name,value]of Object.entries(BROWSER_SECURITY_HEADERS))assert(staticHeaders.includes(`${name}: ${value}`),`Static/Worker header mismatch: ${name}`);
const map=readFileSync(new URL('../app/trip-map.tsx',import.meta.url),'utf8');assert(!map.includes('unpkg.com'));assert(map.includes('/vendor/leaflet/leaflet.js')&&map.includes('/vendor/leaflet/leaflet.css'));
for(const file of ['day-route.tsx','city-routes.tsx']){
 const client=readFileSync(new URL('../app/'+file,import.meta.url),'utf8');assert(!client.includes('/api/route?points='),'Coordinates must not appear in new client request URLs');assert(client.includes("fetch('/api/route',{method:'POST'"));
}
console.log(JSON.stringify({sameOriginAndMissingOriginMetadataChecks:true,authenticationBodyBoundedWhileStreaming:true,atomicFiveAttemptLimit:true,windowBoundaryAndOtherDeviceIsolation:true,privateCoordinatesNeverPubliclyCached:true,cookiesAndRangeStreamingPreserved:true,staticAndDynamicSafetyHeadersMatch:true,mapLibraryServedLocally:true,newRouteClientsKeepCoordinatesOutOfRequestUrls:true}));
