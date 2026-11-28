import assert from 'node:assert/strict';
import {testSession} from './http-test-session.mjs';
const base=process.argv[2]||process.env.ITINERA_URL||'http://localhost:5174';
assert(['127.0.0.1','localhost','[::1]'].includes(new URL(base).hostname),'Run this integration check only against an isolated local preview.');
const checkHeaders=response=>{
 assert.equal(response.headers.get('x-content-type-options'),'nosniff');
 assert.equal(response.headers.get('x-frame-options'),'DENY');
 assert.equal(response.headers.get('referrer-policy'),'no-referrer');
 assert.match(response.headers.get('content-security-policy')||'',/frame-ancestors 'none'/);
};
for(const path of ['/api/trip','/api/route?points=invalid']){
 const response=await fetch(base+path);assert.equal(response.status,401);checkHeaders(response);assert.match(response.headers.get('cache-control')||'',/private.*no-store/);
}
const foreignLogin=await fetch(base+'/api/auth',{method:'POST',headers:{'Sec-Fetch-Site':'cross-site','Content-Type':'application/json'},body:'{}'});assert.equal(foreignLogin.status,403);
const bigLogin=await fetch(base+'/api/auth',{method:'POST',headers:{'Content-Type':'application/json'},body:'x'.repeat(1500)});assert.equal(bigLogin.status,400);
const anonymousRoute=await fetch(base+'/api/route',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});assert.equal(anonymousRoute.status,401);
const session=await testSession(base);
try{
 const csrf=await fetch(base+'/api/trip',{method:'PATCH',headers:{Cookie:session.cookie,'Sec-Fetch-Site':'cross-site','Content-Type':'application/json'},body:'{}'});assert.equal(csrf.status,403);
 const sameSite=await fetch(base+'/api/auth',{method:'DELETE',headers:{Cookie:session.cookie,'Sec-Fetch-Site':'same-site'}});assert.equal(sameSite.status,403);
 const current=await fetch(base+'/api/auth',{headers:{Cookie:session.cookie}});assert.equal((await current.json()).authenticated,true);checkHeaders(current);
 const route=await fetch(base+'/api/route?points=invalid',{headers:{Cookie:session.cookie}});assert.equal(route.status,400);assert.match(route.headers.get('cache-control')||'',/private.*no-store/);
 const routeHeaders={Cookie:session.cookie,'Content-Type':'application/json'};
 const foreignRoute=await fetch(base+'/api/route',{method:'POST',headers:{...routeHeaders,'Sec-Fetch-Site':'cross-site'},body:'{}'});assert.equal(foreignRoute.status,403);
 for(const body of ['not-json','null','[]','{"points":42}','{"points":"invalid"}']){
  const invalid=await fetch(base+'/api/route',{method:'POST',headers:routeHeaders,body});assert.equal(invalid.status,400);assert.match(invalid.headers.get('cache-control')||'',/private.*no-store/);
 }
 const bigRoute=await fetch(base+'/api/route',{method:'POST',headers:routeHeaders,body:'x'.repeat(2049)});assert.equal(bigRoute.status,413);
}finally{await session.revoke();}
console.log(JSON.stringify({anonymousEndpointsBlocked:true,safetyHeadersApplied:true,crossSiteWithoutOriginRejected:true,authBodyLimit:true,sameSiteLogoutRejected:true,correctLoginAndLogoutWork:true,routeResponsesNotPubliclyCached:true,postRoutesRequireAuthAndOrigin:true,postRouteBodyBoundedAndValidated:true,legacyRouteGetStillAvailable:true,tripDataWritesPerformed:false}));
