// Transporte público pelo Transitous (https://transitous.org), projeto comunitário que usa o MOTIS.
// Regras de uso que este módulo segue:
// - linhas de transporte: só quando a pessoa toca em "Ver linhas" (nunca em lote);
// - caminhadas: pedido só a pé (sem busca de linhas, o mais leve do serviço), feito para o dia aberto no mapa
//   ou quando a pessoa pede, e guardado para sempre no aparelho (o caminho pelas ruas não muda com a data);
// - uma requisição por vez, com pelo menos 1,1 s entre elas, e no máximo DAILY_LIMIT (linhas) e
//   WALK_DAILY_LIMIT (caminhadas) por aparelho por dia;
// - resultado guardado no aparelho, para não repetir a mesma busca;
// - o pedido sai com o Referer do site (referrerPolicy "origin") e a tela mostra o crédito com link para as fontes.
import type{Place}from'./trip-types';

export const TRANSITOUS_SOURCES='https://transitous.org/sources/';
export const DAILY_LIMIT=40;
const API='https://api.transitous.org/api/v6/plan';
const CACHE_PREFIX='itinera-transit-v1:';
const COUNT_KEY='itinera-transit-count';
export const WALK_DAILY_LIMIT=150;
const WALK_COUNT_KEY='itinera-walk-count';

export type TransitStep={mode:string;walk:boolean;line:string;agency:string;headsign:string;from:string;to:string;start:string;end:string;minutes:number;coords:[number,number][];color:string};
export type TransitPlan={start:string;end:string;minutes:number;transfers:number;steps:TransitStep[];queryDate:string;reference:boolean};
export type TransitState={status:'idle'|'loading'|'done'|'empty'|'error'|'limit';plan?:TransitPlan;message?:string};

/** Cores bem distintas para cada linha do trajeto (a pé fica com a cor da cidade). */
export const LINE_COLORS=['#2f6fd6','#d1495b','#00916e','#8e44ad','#e07a10','#0f7c8c'];

/** Decodifica uma polyline do Google com a precisão informada pela resposta (o Transitous usa 6 hoje). */
export function decodePolyline(text:string,precision=5):[number,number][]{
 const factor=10**precision,out:[number,number][]=[];let i=0,lat=0,lng=0;
 while(i<text.length){
  for(const axis of[0,1]){let result=0,shift=0,b:number;do{b=text.charCodeAt(i++)-63;result|=(b&31)<<shift;shift+=5;}while(b>=32&&i<=text.length);const d=result&1?~(result>>1):result>>1;if(axis===0)lat+=d;else lng+=d;}
  out.push([Math.round(lat/factor*1e6)/1e6,Math.round(lng/factor*1e6)/1e6]);
 }
 return out;
}

const MODE_NAMES:Record<string,string>={BUS:'Ônibus',TRAM:'Bonde',SUBWAY:'Metrô',METRO:'Metrô',RAIL:'Trem',REGIONAL_RAIL:'Trem regional',REGIONAL_FAST_RAIL:'Trem regional',LONG_DISTANCE:'Trem de longa distância',HIGHSPEED_RAIL:'Trem rápido',NIGHT_RAIL:'Trem noturno',SUBURBAN:'Trem suburbano',COACH:'Ônibus rodoviário',FERRY:'Barco',CABLE_CAR:'Bondinho',FUNICULAR:'Funicular',AERIAL_LIFT:'Teleférico',AIRPLANE:'Avião',TRANSIT:'Transporte'};
export const transitModeName=(mode:string)=>MODE_NAMES[mode]||'Transporte';
const minutesBetween=(a:string,b:string)=>Math.max(1,Math.round((Date.parse(b)-Date.parse(a))/60000));
const stopName=(p:any,fallback:string)=>typeof p?.name==='string'&&p.name&&!['START','END'].includes(p.name)?p.name:fallback;

/** Converte a resposta do /api/v6/plan no primeiro itinerário que usa transporte (ou o primeiro de todos). */
export function parsePlan(json:any,from:Place,to:Place,queryDate:string,reference:boolean):TransitPlan|null{
 const list:any[]=Array.isArray(json?.itineraries)?json.itineraries:[];
 const it=list.find(x=>x?.legs?.some((l:any)=>l.mode!=='WALK'))||list[0];
 if(!it||!Array.isArray(it.legs)||!it.legs.length)return null;
 let color=0;
 const steps:TransitStep[]=it.legs.map((l:any)=>{
  const walk=l.mode==='WALK',g=l.legGeometry,coords=typeof g?.points==='string'?decodePolyline(g.points,Number(g.precision)||5):[];
  return{mode:String(l.mode||''),walk,line:String(l.routeShortName||l.displayName||l.routeLongName||''),agency:String(l.agencyName||''),headsign:String(l.headsign||''),
   from:stopName(l.from,from.name),to:stopName(l.to,to.name),start:String(l.startTime||''),end:String(l.endTime||''),
   minutes:Number.isFinite(l.duration)?Math.max(1,Math.round(l.duration/60)):minutesBetween(l.startTime,l.endTime),coords,color:walk?'':LINE_COLORS[color++%LINE_COLORS.length]};
 });
 return{start:String(it.startTime||''),end:String(it.endTime||''),minutes:Number.isFinite(it.duration)?Math.round(it.duration/60):minutesBetween(it.startTime,it.endTime),transfers:Number(it.transfers)||0,steps,queryDate,reference};
}

/** Horário local (AAAA-MM-DD + HH:MM) no fuso da viagem → instante em ISO (UTC). */
export function zonedIso(date:string,time:string,zone:string){
 const guess=Date.parse(date+'T'+time+':00Z');
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:zone,hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}).formatToParts(new Date(guess));
 const v=(t:string)=>Number(parts.find(p=>p.type===t)?.value);
 const shown=Date.UTC(v('year'),v('month')-1,v('day'),v('hour'),v('minute'));
 return new Date(guess-(shown-guess)).toISOString();
}

/**
 * Os horários publicados cobrem só as próximas semanas. Para uma data longe (ou já passada),
 * usa o mesmo dia da semana nos próximos 7 dias e avisa que é uma referência.
 */
export function queryDay(date:string,today:string):{date:string;reference:boolean}{
 const t=Date.parse(today+'T12:00:00Z'),d=Date.parse(date+'T12:00:00Z');
 if(!Number.isFinite(d))return{date:today,reference:true};
 const days=Math.round((d-t)/86400000);
 if(days>=0&&days<=45)return{date,reference:false};
 return weekdayReference(date,today);
}

/** O mesmo dia da semana de `date` nos próximos 7 dias depois de `today`. */
export function weekdayReference(date:string,today:string):{date:string;reference:boolean}{
 const target=new Date(Date.parse(date+'T12:00:00Z')).getUTCDay(),ref=new Date(Date.parse(today+'T12:00:00Z'));
 do ref.setUTCDate(ref.getUTCDate()+1);while(ref.getUTCDay()!==target);
 return{date:ref.toISOString().slice(0,10),reference:true};
}

/** Alguns horários publicados acabam antes de 45 dias: sem linha na data real, vale tentar a referência mais próxima. */
const hasLine=(p:TransitPlan|null)=>!!p?.steps.some(s=>!s.walk);

const cacheKey=(legKey:string,date:string,time:string,arriveBy:boolean)=>CACHE_PREFIX+legKey+'@'+date+'T'+time+(arriveBy?'a':'d');
const memory=new Map<string,TransitPlan|null>();
export function cachedTransit(legKey:string,date:string,time:string,arriveBy:boolean):TransitPlan|null|undefined{
 const k=cacheKey(legKey,date,time,arriveBy);if(memory.has(k))return memory.get(k);
 try{const raw=localStorage.getItem(k);if(raw===null)return undefined;const v=JSON.parse(raw);memory.set(k,v);return v;}catch{return undefined;}
}
function storeTransit(k:string,v:TransitPlan|null){memory.set(k,v);try{localStorage.setItem(k,JSON.stringify(v));}catch{/* armazenamento cheio ou bloqueado */}}

/** Conta as buscas do dia neste aparelho. Devolve false quando passou do limite. */
function takeQuota(today:string,key=COUNT_KEY,limit=DAILY_LIMIT){
 try{const raw=JSON.parse(localStorage.getItem(key)||'null');const count=raw?.day===today?Number(raw.count)||0:0;if(count>=limit)return false;localStorage.setItem(key,JSON.stringify({day:today,count:count+1}));return true;}
 catch{return true;}
}

let queue:Promise<unknown>=Promise.resolve(),last=0;
const wait=(ms:number)=>new Promise(r=>setTimeout(r,ms));

export class QuotaError extends Error{}

/** Uma chamada ao /plan, respeitando a fila e o intervalo mínimo (vale para linhas e caminhadas). */
async function callPlan(params:Record<string,string>,signal?:AbortSignal){
 const gap=1100-(Date.now()-last);if(gap>0)await wait(gap);last=Date.now();
 const res=await fetch(API+'?'+new URLSearchParams(params),{signal,referrerPolicy:'origin'});
 if(!res.ok)throw Error('HTTP '+res.status);
 return res.json();
}

/** Caminhada pelas ruas: linha em [lat,lng], metros, segundos e as ruas principais na ordem. */
export type WalkRoute={coords:[number,number][];distance:number;duration:number;streets:string[];source?:'online'|'offline'};

/** Ruas por onde a caminhada passa, sem repetir e sem trechos curtinhos (cruzamentos, praças de passagem). */
export function mainStreets(steps:{name?:string;streetName?:string;distance?:number}[],min=60,max=12):string[]{
 const parts:{name:string;distance:number}[]=[];
 for(const s of steps){const name=String(s.streetName??s.name??'').trim(),d=Number(s.distance)||0;if(!name||name==='Rua sem nome')continue;const lastPart=parts.at(-1);if(lastPart?.name===name)lastPart.distance+=d;else parts.push({name,distance:d});}
 // Junta o mesmo nome que volta depois de um trecho curto (ex.: a rua continua depois de uma praça).
 const out:string[]=[];for(const p of parts){if(p.distance<min)continue;if(out.at(-1)!==p.name)out.push(p.name);}
 return out.slice(0,max);
}

/** Converte a resposta só a pé (chave `direct`) em caminhada. */
export function parseWalk(json:any):WalkRoute|null{
 const it=(Array.isArray(json?.direct)?json.direct:[]).find((x:any)=>Array.isArray(x?.legs)&&x.legs.length&&x.legs.every((l:any)=>l.mode==='WALK'));
 if(!it)return null;
 const coords:[number,number][]=[];let distance=0;const steps:any[]=[];
 for(const l of it.legs){const g=l.legGeometry;if(typeof g?.points==='string'){const c=decodePolyline(g.points,Number(g.precision)||5);coords.push(...(coords.length?c.slice(1):c));}distance+=Number(l.distance)||0;if(Array.isArray(l.steps))steps.push(...l.steps);}
 if(coords.length<2)return null;
 return{coords,distance:Math.round(distance),duration:Math.round(Number(it.duration)||distance/1.25),streets:mainStreets(steps),source:'online'};
}

/** Busca só o caminho a pé (sem linhas de transporte). `today` é a data local, para o limite diário. */
export function fetchWalkRoute(o:{from:{lat:number|null;lng:number|null};to:{lat:number|null;lng:number|null};today:string;signal?:AbortSignal}):Promise<WalkRoute|null>{
 const job=queue.then(async()=>{
  if(o.signal?.aborted)throw Error('cancelado');
  if(!takeQuota(o.today,WALK_COUNT_KEY,WALK_DAILY_LIMIT))throw new QuotaError('limite');
  // transitModes vazio: o serviço calcula só a caminhada. maxDirectTime de 2 h cobre caminhadas longas.
  return parseWalk(await callPlan({fromPlace:o.from.lat+','+o.from.lng,toPlace:o.to.lat+','+o.to.lng,time:new Date().toISOString(),transitModes:'',directModes:'WALK',maxDirectTime:'7200'},o.signal));
 });
 queue=job.catch(()=>{});
 return job;
}

/**
 * Busca o trajeto de transporte público entre dois lugares.
 * `time` é o horário local da parada de destino (chegar até lá) ou da saída, conforme `arriveBy`.
 */
export function fetchTransit(o:{legKey:string;from:Place;to:Place;date:string;time:string;arriveBy:boolean;zone:string;today:string;signal?:AbortSignal;onWalk?:(w:WalkRoute)=>void}):Promise<TransitPlan|null>{
 const day=queryDay(o.date,o.today);
 const hit=cachedTransit(o.legKey,day.date,o.time,o.arriveBy);if(hit!==undefined)return Promise.resolve(hit);
 const job=queue.then(async()=>{
  if(o.signal?.aborted)throw Error('cancelado');
  const ask=async(d:{date:string;reference:boolean})=>{
   if(!takeQuota(o.today))throw new QuotaError('limite');
   const json=await callPlan({fromPlace:o.from.lat+','+o.from.lng,toPlace:o.to.lat+','+o.to.lng,time:zonedIso(d.date,o.time,o.zone),arriveBy:String(o.arriveBy),numItineraries:'3'},o.signal);
   // A mesma resposta traz a caminhada direta: aproveita para guardar e não pedir de novo.
   const walk=parseWalk(json);if(walk)o.onWalk?.(walk);
   return parsePlan(json,o.from,o.to,d.date,d.reference);
  };
  let plan=await ask(day);
  const ref=weekdayReference(o.date,o.today);
  if(!hasLine(plan)&&!day.reference&&ref.date!==day.date&&ref.date<day.date){
   if(o.signal?.aborted)throw Error('cancelado');
   const second=await ask(ref);if(hasLine(second))plan=second;
  }
  storeTransit(cacheKey(o.legKey,day.date,o.time,o.arriveBy),plan);return plan;
 });
 queue=job.catch(()=>{});
 return job;
}

/** Hora local (HH:MM) de um instante, no fuso da viagem. */
export const localTime=(iso:string,zone:string)=>{const d=new Date(iso);return Number.isFinite(d.getTime())?d.toLocaleTimeString('pt-BR',{timeZone:zone,hour:'2-digit',minute:'2-digit'}):'';};
