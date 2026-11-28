// Trajetos reais a pé entre as paradas do dia, pelo OSRM do FOSSGIS (perfil foot).
// Regras do serviço: no máximo 1 requisição por segundo e resultado guardado (não recalcular a cada abertura).
// Transporte público: a política do Transitous só permite projetos de código aberto publicado; o Itinera é
// privado, então os trechos de ônibus, tram ou metrô e os longos a pé abrem o Google Maps.
import type{Day,Place,Stop,TripState}from'./trip-types';
import{directionsUrl}from'./trip-utils';

export type LegKind='walk'|'transit'|'other';
export type Leg={key:string;from:Place;to:Place;stop:Stop;kind:LegKind;mode:string;straightKm:number;googleUrl:string;transitUrl:string};
export type WalkRoute={coords:[number,number][];distance:number;duration:number};
export type LegState={status:'idle'|'loading'|'done'|'error';route?:WalkRoute};

export const TRANSIT_MODES=['bus','tram','metro','transit'];
const OTHER_MODES=['train','flight','taxi','funicular','car','driving'];
/** A partir daqui, vale olhar o transporte público. */
export const LONG_WALK_MIN=25;
/** Acima disso em linha reta, nem tenta a rota a pé. */
const MAX_WALK_KM=6;

export function straightKm(a:{lat:number|null;lng:number|null},b:{lat:number|null;lng:number|null}){
 const r=Math.PI/180,p=Math.sin((b.lat!-a.lat!)*r/2)**2+Math.cos(a.lat!*r)*Math.cos(b.lat!*r)*Math.sin((b.lng!-a.lng!)*r/2)**2;
 return 12742*Math.atan2(Math.sqrt(p),Math.sqrt(1-p));
}
const located=(p?:Place)=>!!p&&Number.isFinite(p.lat)&&Number.isFinite(p.lng);
const pt=(p:Place)=>p.lat!.toFixed(5)+','+p.lng!.toFixed(5);
const where=(p:Place)=>located(p)?p.lat+','+p.lng:p.address||p.name;

/** Trechos entre paradas seguidas do dia (lugares com localização, sem repetir o mesmo lugar). */
export function dayLegs(state:TripState,day:Day):Leg[]{
 const out:Leg[]=[];let prev:Place|undefined;
 for(const s of day.stops||[]){
  const p=state.places[s.placeId];if(!located(p))continue;
  if(prev&&prev.id!==p!.id&&pt(prev)!==pt(p!)){
   const mode=s.travelMode||'walking',km=straightKm(prev,p!);
   const kind:LegKind=TRANSIT_MODES.includes(mode)?'transit':OTHER_MODES.includes(mode)?'other':km>MAX_WALK_KM?'transit':'walk';
   out.push({key:pt(prev)+';'+pt(p!),from:prev,to:p!,stop:s,kind,mode,straightKm:km,googleUrl:directionsUrl(where(prev),where(p!),kind==='walk'?'walking':mode==='flight'?'flight':kind==='other'?mode:'transit'),transitUrl:directionsUrl(where(prev),where(p!),'transit')});
  }
  prev=p!;
 }
 return out;
}

const CACHE_PREFIX='itinera-walk-v1:';
const memory=new Map<string,WalkRoute>();
export function cachedWalk(key:string):WalkRoute|null{
 const m=memory.get(key);if(m)return m;
 try{const raw=localStorage.getItem(CACHE_PREFIX+key);if(!raw)return null;const v=JSON.parse(raw);if(Array.isArray(v?.coords)&&typeof v.distance==='number'&&typeof v.duration==='number'){memory.set(key,v);return v;}}catch{/* sem armazenamento */}
 return null;
}
function storeWalk(key:string,v:WalkRoute){memory.set(key,v);try{localStorage.setItem(CACHE_PREFIX+key,JSON.stringify(v));}catch{/* cheio ou bloqueado: fica só nesta abertura */}}

/** Fila global: uma requisição por vez, com pelo menos 1,1 s entre elas. */
let queue:Promise<unknown>=Promise.resolve(),last=0;
const pending=new Map<string,Promise<WalkRoute>>();
const wait=(ms:number)=>new Promise(r=>setTimeout(r,ms));

/** Converte a resposta do OSRM em trajeto (linha em [lat,lng], metros e segundos). */
export function parseOsrm(json:any):WalkRoute{
 const r=json?.routes?.[0];
 if(json?.code!=='Ok'||!r||!Array.isArray(r.geometry?.coordinates))throw Error('Sem trajeto');
 const coords=r.geometry.coordinates.map((c:number[])=>[Math.round(c[1]*1e5)/1e5,Math.round(c[0]*1e5)/1e5] as [number,number]);
 return{coords,distance:Math.round(r.distance),duration:Math.round(r.duration)};
}

export function fetchWalk(leg:Leg,signal?:AbortSignal):Promise<WalkRoute>{
 const hit=cachedWalk(leg.key);if(hit)return Promise.resolve(hit);
 const running=pending.get(leg.key);if(running)return running;
 const job=queue.then(async()=>{
  const again=cachedWalk(leg.key);if(again)return again;
  if(signal?.aborted)throw Error('cancelado');
  const gap=1100-(Date.now()-last);if(gap>0)await wait(gap);
  last=Date.now();
  const url=`https://routing.openstreetmap.de/routed-foot/route/v1/foot/${leg.from.lng},${leg.from.lat};${leg.to.lng},${leg.to.lat}?overview=full&geometries=geojson`;
  // referrerPolicy "origin": o serviço vê de qual site vem o pedido (o app usa no-referrer no resto).
  const res=await fetch(url,{signal,referrerPolicy:'origin',cache:'force-cache'});
  if(!res.ok)throw Error('HTTP '+res.status);
  const route=parseOsrm(await res.json());storeWalk(leg.key,route);return route;
 });
 queue=job.catch(()=>{});
 const tracked=job.finally(()=>pending.delete(leg.key));pending.set(leg.key,tracked);
 return tracked;
}

export const walkMinutes=(r:WalkRoute)=>Math.max(1,Math.round(r.duration/60));
export const kmText=(m:number)=>(m/1000).toLocaleString('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1})+' km';
export const modeLabel=(mode:string)=>({bus:'ônibus',tram:'tram',metro:'metrô',transit:'transporte público',train:'trem',flight:'avião',taxi:'táxi',funicular:'funicular'} as Record<string,string>)[mode]||mode;
