import assert from 'node:assert/strict';
import {readTripResponse} from '../lib/trip-network.ts';
const good={revision:40,state:{days:{}}};
assert.deepEqual(await readTripResponse(async()=>Response.json(good)),good);
for(const [status,message] of [[401,/sessão terminou/],[503,/indisponível/]]){
 await assert.rejects(readTripResponse(async()=>new Response('unavailable',{status})),message);
}
await assert.rejects(readTripResponse(async()=>Response.json({revision:2})),/viagem completa/);
await assert.rejects(readTripResponse(async()=>{throw new TypeError('Failed to fetch');}),/Sem conexão/);
await assert.rejects(readTripResponse(async(_url,{signal})=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true})),5),/demorando/);
console.log('Passed: valid trip reads, expired sessions, server failures, malformed responses, offline network and bounded timeout. No mutation retries.');
