// Trajetos reais a pé entre as paradas, pelo Transitous (https://transitous.org), com o mesmo código
// do Itinera (github.com/kaioleite8/itinera). Sem internet, usa as ruas dos mapas baixados
// (public/offline-routing.js). O link do Google Maps continua como alternativa.
// Regras do serviço: ver lib/transit-plan.ts (fila de 1 pedido por vez, resultado guardado no aparelho).
import type{Day,Place,Stop,TripState}from'./trip-types';
import{directionsUrl}from'./trip-utils';
import{fetchWalkRoute,type WalkRoute}from'./transit-plan';
import{offlineMapClient}from'./offline-map-client';
export type{WalkRoute};

export type LegKind='walk'|'transit'|'other';
export type Leg={key:string;from:Place;to:Place;stop:Stop;kind:LegKind;mode:string;straightKm:number;googleUrl:string;transitUrl:string};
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
const pt=(p:{lat:number|null;lng:number|null})=>p.lat!.toFixed(5)+','+p.lng!.toFixed(5);
const where=(p:Place)=>located(p)?p.lat+','+p.lng:p.address||p.name;

/** Trechos entre paradas seguidas do dia (lugares com localização, sem repetir o mesmo lugar). */
export function dayLegs(state:TripState,day:Day):Leg[]{
 const out:Leg[]=[];let prev:Place|undefined;
 for(const s of day.stops||[]){
  const p=state.places[s.placeId];if(!located(p))continue;
  if(prev&&prev.id!==p!.id&&pt(prev)!==pt(p!)){
   const mode=s.travelMode||'walking',km=straightKm(prev,p!);
   const kind:LegKind=TRANSIT_MODES.includes(mode)?'transit':OTHER_MODES.includes(mode)?'other':km>MAX_WALK_KM?'transit':'walk';
   out.push({key:legKey(prev,p!),from:prev,to:p!,stop:s,kind,mode,straightKm:km,googleUrl:directionsUrl(where(prev),where(p!),kind==='walk'?'walking':mode==='flight'?'flight':kind==='other'?mode:'transit'),transitUrl:directionsUrl(where(prev),where(p!),'transit')});
  }
  prev=p!;
 }
 return out;
}

const CACHE_PREFIX='itinera-walk-v2:';
const memory=new Map<string,WalkRoute>();
const validRoute=(v:any):v is WalkRoute=>Array.isArray(v?.coords)&&v.coords.length>1&&typeof v.distance==='number'&&typeof v.duration==='number';
/** Chave de um trecho: os dois pontos com 5 casas (≈1 m). A mesma do mapa offline. */
export const legKey=(a:Place,b:Place)=>pt(a)+';'+pt(b);
export function cachedWalk(key:string):WalkRoute|null{
 const m=memory.get(key);if(m)return m;
 try{const raw=localStorage.getItem(CACHE_PREFIX+key);if(!raw)return null;const v=JSON.parse(raw);if(validRoute(v)){v.streets=Array.isArray(v.streets)?v.streets:[];memory.set(key,v);return v;}}catch{/* sem armazenamento */}
 return null;
}
/** Guarda uma caminhada do Transitous (as do mapa offline ficam só na memória, para serem trocadas depois). */
export function storeWalk(key:string,v:WalkRoute){memory.set(key,v);if(v.source==='offline')return;try{localStorage.setItem(CACHE_PREFIX+key,JSON.stringify(v));}catch{/* cheio ou bloqueado: fica só nesta abertura */}}
/** Quantos trechos já têm caminhada guardada no aparelho. */
export const hasSavedWalk=(key:string)=>{const c=cachedWalk(key);return!!c&&c.source!=='offline';};

// As caminhadas antigas (OSRM, chave v1) não são mais usadas: libera o espaço uma vez.
if(typeof window!=='undefined')try{for(let i=localStorage.length-1;i>=0;i--){const k=localStorage.key(i);if(k?.startsWith('itinera-walk-v1:'))localStorage.removeItem(k);}}catch{/* sem armazenamento */}

const pending=new Map<string,Promise<WalkRoute>>();
const localDay=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};

/** Caminhada pelas ruas salvas no aparelho (mapas offline da cidade). null se o mapa não foi baixado. */
export async function offlineWalk(city:string,from:Place,to:Place):Promise<WalkRoute|null>{
 try{
  const client=await offlineMapClient();if(typeof client.route!=='function')return null;
  const r:any=await client.route(city,[from.lat,from.lng],[to.lat,to.lng]);
  if(!validRoute(r))return null;
  return{coords:r.coords,distance:Math.round(r.distance),duration:Math.round(r.duration),streets:Array.isArray(r.streets)?r.streets:[],source:'offline'};
 }catch{return null;}
}

/**
 * Caminhada de um trecho: guardada → Transitous (com internet) → ruas baixadas (sem internet ou se o serviço falhar).
 * `city` escolhe o mapa offline; sem ele, usa a cidade do destino.
 */
export function fetchWalk(leg:{key:string;from:Place;to:Place},o:{online?:boolean;city?:string;signal?:AbortSignal}={}):Promise<WalkRoute>{
 const hit=cachedWalk(leg.key);if(hit&&(hit.source!=='offline'||!o.online))return Promise.resolve(hit);
 const running=pending.get(leg.key);if(running)return running;
 const job=(async()=>{
  if(o.online!==false){
   try{const r=await fetchWalkRoute({from:leg.from,to:leg.to,today:localDay(),signal:o.signal});if(r){storeWalk(leg.key,r);return r;}}
   catch(e){if(o.signal?.aborted)throw e;}
  }
  if(o.signal?.aborted)throw Error('cancelado');
  const off=await offlineWalk(o.city||leg.to.city||leg.from.city,leg.from,leg.to);
  if(off){storeWalk(leg.key,off);return off;}
  throw Error('Sem trajeto');
 })();
 const tracked=job.finally(()=>pending.delete(leg.key));pending.set(leg.key,tracked);
 return tracked;
}

export type MultiWalk={coordinates:[number,number][];distanceMeters:number;durationSeconds:number;legs:{distanceMeters:number;durationSeconds:number;streets:string[];source:'online'|'offline'}[];offline:boolean;attribution:string};
export const WALK_ATTRIBUTION='Caminhada: Transitous · mapa © OpenStreetMap';
export const OFFLINE_ATTRIBUTION='Ruas salvas no aparelho · © OpenStreetMap';

/** Caminhada passando por vários lugares, trecho a trecho (cada trecho fica guardado). Coordenadas em [lng,lat]. */
export async function walkThrough(places:Place[],o:{online?:boolean;city?:string;signal?:AbortSignal}={}):Promise<MultiWalk>{
 const coordinates:[number,number][]=[],legs:MultiWalk['legs']=[];let distance=0,duration=0,offline=false;
 for(let i=1;i<places.length;i++){
  const a=places[i-1],b=places[i];if(pt(a)===pt(b))continue;
  const r=await fetchWalk({key:legKey(a,b),from:a,to:b},o);
  const ll=r.coords.map(([lat,lng])=>[lng,lat] as [number,number]);coordinates.push(...(coordinates.length?ll.slice(1):ll));
  distance+=r.distance;duration+=r.duration;if(r.source==='offline')offline=true;
  legs.push({distanceMeters:r.distance,durationSeconds:r.duration,streets:r.streets||[],source:r.source==='offline'?'offline':'online'});
 }
 return{coordinates,distanceMeters:distance,durationSeconds:duration,legs,offline,attribution:offline?OFFLINE_ATTRIBUTION+' · '+WALK_ATTRIBUTION:WALK_ATTRIBUTION};
}

/** Todos os trechos a pé da viagem (sem repetir), para salvar antes de ficar sem internet. */
export function tripWalkLegs(state:TripState,days:Day[]):Leg[]{
 const seen=new Set<string>(),out:Leg[]=[];
 for(const d of days)for(const l of dayLegs(state,d))if(l.kind==='walk'&&!seen.has(l.key)){seen.add(l.key);out.push(l);}
 return out;
}

export const walkMinutes=(r:WalkRoute)=>Math.max(1,Math.round(r.duration/60));
export const kmText=(m:number)=>(m/1000).toLocaleString('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1})+' km';
export const modeLabel=(mode:string)=>({bus:'ônibus',tram:'tram',metro:'metrô',transit:'transporte público',train:'trem',flight:'avião',taxi:'táxi',funicular:'funicular'} as Record<string,string>)[mode]||mode;
