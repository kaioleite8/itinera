import{authenticated,denied}from'../../../lib/trip-auth';
import{sameOriginMutation,readBoundedText}from'../../../lib/request-security';
const cache=new Map<string,{expires:number;data:unknown}>();
let queue:Promise<unknown>=Promise.resolve(),lastRequest=0;
const provider='https://routing.openstreetmap.de/routed-foot/route/v1/driving/';
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
export async function GET(request:Request){
 if(!await authenticated(request))return denied();
 // Older installed clients still use GET. New clients send points in a POST
 // body so the app's request URLs and technical access logs omit coordinates.
 return routeResponse(new URL(request.url).searchParams.get('points')||'');
}
export async function POST(request:Request){
 if(!await authenticated(request))return denied();
 if(!sameOriginMutation(request))return json({error:'Origem inválida.'},403);
 const body=await readBoundedText(request,2048);
 if(body===null)return json({error:'O percurso enviado é muito grande.'},413);
 let payload:unknown;try{payload=JSON.parse(body);}catch{return json({error:'Envie os pontos do percurso em JSON.'},400);}
 if(!payload||typeof payload!=='object'||Array.isArray(payload)||!('points'in payload)||typeof payload.points!=='string')return json({error:'Escolha entre 2 e 15 pontos válidos.'},400);
 return routeResponse(payload.points);
}
async function routeResponse(raw:string){
 if(raw.length>1500||!/^-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?(?:;-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?){1,14}$/.test(raw))return json({error:'Escolha entre 2 e 15 pontos válidos.'},400);
 const points=raw.split(';').map(p=>p.split(',').map(Number));
 if(points.some(([lng,lat])=>!Number.isFinite(lng)||!Number.isFinite(lat)||lng< -10||lng>20||lat<35||lat>48))return json({error:'Selecione pontos das cidades deste roteiro.'},400);
 const cached=cache.get(raw);if(cached&&cached.expires>Date.now())return json(cached.data);
 try{
 const operation=queue.catch(()=>{}).then(async()=>{
  const pause=1000-(Date.now()-lastRequest);if(pause>0)await new Promise(r=>setTimeout(r,pause));lastRequest=Date.now();
  // The endpoint's routed-foot server uses a walking graph; "driving" is the OSRM URL profile identifier, not car routing.
  const response=await fetch(provider+raw+'?overview=full&geometries=geojson&steps=false',{headers:{'User-Agent':'Itinera/1.0 (+https://github.com/kaioleite8/itinera)','Accept':'application/json'},signal:AbortSignal.timeout(8000)});
  if(!response.ok)throw Error('Provider unavailable');const payload:any=await response.json(),route=payload.routes?.[0];
  if(payload.code!=='Ok'||!route?.geometry?.coordinates?.length)throw Error('No walking route');
  const data={coordinates:route.geometry.coordinates,distanceMeters:route.distance,durationSeconds:route.duration,legs:route.legs.map((leg:any)=>({distanceMeters:leg.distance,durationSeconds:leg.duration})),mode:'walking',source:'https://routing.openstreetmap.de/about.html',attribution:'OpenStreetMap / FOSSGIS · rota a pé'};
  if(cache.size>150)cache.clear();cache.set(raw,{expires:Date.now()+600000,data});return data;
 });queue=operation;return json(await operation);
 }catch{return json({error:'O serviço de caminhada está indisponível agora. Tente novamente ou consulte o Google Maps por endereço.'},503);}
}
