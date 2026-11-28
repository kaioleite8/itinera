import {SCENARIOS,type TripState} from './trip-types';
export const money=(v:number,currency='EUR')=>new Intl.NumberFormat('pt-BR',{style:'currency',currency}).format(v);
export const round=(v:number)=>Math.round((v+Number.EPSILON)*100)/100;
export const dateLabel=(s:string,short=false)=>new Intl.DateTimeFormat('pt-BR',short?{day:'2-digit',month:'2-digit'}:{day:'numeric',month:'long',weekday:'long'}).format(new Date(s+'T12:00:00Z'));
/** Nomes das cidades: preenchido a partir de state.cities por registerTrip. */
export const cityNames:Record<string,string>={general:'Geral',arrival:'Chegada',transfer:'Entre cidades'};
/** Nomes dos viajantes (settings.travelers = {"p1":"Ana","p2":"Bruno"}). p1 é quem usa o app como principal. */
export const people:{p1:string;p2:string}={p1:'Pessoa 1',p2:'Pessoa 2'};
/** Fuso horário da viagem (settings.timeZone), usado para saber qual é o dia de hoje. */
let tripTimeZone='Europe/Lisbon';
/** Lê do estado os nomes das cidades, dos viajantes e o fuso. Chamado sempre que o estado muda. */
export function registerTrip(s:{cities:Record<string,{name:string}>;settings:Record<string,any>}){
 for(const[id,c]of Object.entries(s.cities||{}))if(c?.name)cityNames[id]=c.name;
 let t:any=s.settings?.travelers;if(typeof t==='string'){try{t=JSON.parse(t);}catch{t=null;}}
 if(t&&typeof t.p1==='string'&&t.p1.trim())people.p1=t.p1.trim();
 if(t&&typeof t.p2==='string'&&t.p2.trim())people.p2=t.p2.trim();
 const z=s.settings?.timeZone;if(typeof z==='string'&&z){try{new Intl.DateTimeFormat('en',{timeZone:z});tripTimeZone=z;}catch{/* fuso inválido: mantém o anterior */}}
}
export const categories:Record<string,string>={lodging:'Hospedagem',food:'Alimentação',tickets:'Ingressos',transport:'Transporte',flight:'Voos',insurance:'Seguro',reserve:'Reserva',shopping:'Compras',other:'Outros'};
export const safeUrl=(u:string)=>/^https?:\/\//i.test(u)?u:'#';
export const mapsUrl=(a:string)=>'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(a);
export const directionsUrl=(a:string,b:string,m='walking')=>m==='flight'?mapsUrl(b):'https://www.google.com/maps/dir/?api=1&origin='+encodeURIComponent(a)+'&destination='+encodeURIComponent(b)+'&travelmode='+(['train','bus','tram','metro','funicular','flight'].includes(m)?'transit':m==='taxi'?'driving':m);
export const daysFor=(s:TripState,c:string)=>Object.values(s.days).filter(d=>!d.scenario||d.scenario===c).sort((a,b)=>a.date.localeCompare(b.date));
/** Data de início do roteiro, quando definida (AAAA-MM-DD). */
export const scenarioArrival=(c:string)=>SCENARIOS.find(s=>s.id===c)?.arrival??'';
/** Gasto com data antes do início do roteiro (preparação). Sem data de início definida, nunca. */
export const isPreTripDate=(date:string|undefined,c:string)=>!!date&&date<scenarioArrival(c);
/**
 * O item entra no total?
 * - `scenarios` (dados antigos) limita a roteiros específicos.
 * - Pago ou já gasto (`paid`/`actual`) aparece sempre, qualquer que seja a data.
 * - Só os itens gerados pelo roteiro (com `rule` ou `scenarios`) somem pela data antes da chegada.
 *   Os criados à mão nunca somem pela data (ex.: e-chip comprado antes da viagem).
 */
export const itemVisible=(i:any,c:string)=>{
 if(i.scenarios&&!i.scenarios.includes(c))return false;
 if(i.actual||i.paid||!i.date)return true;
 if(!i.rule&&!i.scenarios)return true;
 return i.date>=scenarioArrival(c);
};
export function itemParts(i:any,s:TripState,c:string){
 if(!i.enabled||!itemVisible(i,c))return{total:0,p1:0,p2:0};
 let n=i.scenarioAmounts?i.scenarioAmounts[c]:i.amount;
 if(i.rule==='food')n=foodPerDay(s,i.city);
 if(n==null)return{total:null,p1:null,p2:null};
 const total=round(n*i.quantity*(i.currency==='BRL'?1/s.settings.exchangeRate:1)),p1=round(total*i.share);
 return{total,p1,p2:round(total-p1)};
}
/** Comida por dia: settings.foodPerDay_<cidade> quando existe, senão settings.foodPerDay. */
export function foodPerDay(s:TripState,city:string):number{const v=Number(s.settings['foodPerDay_'+city]);return Number.isFinite(v)&&s.settings['foodPerDay_'+city]!==''&&s.settings['foodPerDay_'+city]!=null?v:Number(s.settings.foodPerDay)||0;}
export function itemAmount(i:any,s:TripState,c:string){return itemParts(i,s,c).p1;}
export function budgetTotals(s:TripState,c:string){let total=0,paid=0,unknown=0,couple=0,p2=0,couplePaid=0,p2Paid=0;for(const i of Object.values(s.budget)){const p=itemParts(i,s,c);if(p.p1===null)unknown++;else{total+=p.p1;couple+=p.total!;p2+=p.p2!;if(i.paid){paid+=p.p1;couplePaid+=p.total!;p2Paid+=p.p2!;}}}const contribution=Math.min(total,s.settings.partnerContribution||0);total=round(Math.max(0,total-contribution));return{total,paid:round(paid),remaining:round(Math.max(0,total-paid)),margin:round(s.settings.budgetLimit-total),couple:round(couple),p2:round(p2+contribution),couplePaid:round(couplePaid),coupleRemaining:round(Math.max(0,couple-couplePaid)),p2Paid:round(p2Paid),unknown};}
export function stayLength(c:any,_scenario?:string,_state?:TripState){const a=c.arrival,nights=Math.round((Date.parse(c.departure)-Date.parse(a))/86400000);return{nights,days:nights+1};}
export function routeNumber(stops:any[],index:number){return stops[index]?.placeId?stops.slice(0,index+1).filter(s=>s.placeId).length:null;}
export function budgetForDate(s:TripState,c:string,date:string){let sum=0;for(const i of Object.values(s.budget) as any[]){const n=itemAmount(i,s,c);if(n==null)continue;if(i.category==='lodging'&&i.date&&i.endDate&&date>=i.date&&date<i.endDate)sum+=n/((Date.parse(i.endDate)-Date.parse(i.date))/86400000);else if((i.date||i.dateByScenario?.[c])===date)sum+=n;}return round(sum);}
export function walking(a:any,b:any){if(!a||!b||a.lat==null||b.lat==null)return null;const r=Math.PI/180,p=Math.sin((b.lat-a.lat)*r/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin((b.lng-a.lng)*r/2)**2,km=12742*Math.atan2(Math.sqrt(p),Math.sqrt(1-p));return km>6?null:{min:Math.max(3,Math.round(km*18)),max:Math.max(5,Math.round(km*25))};}
/** Data de hoje no fuso da viagem (AAAA-MM-DD). */
export const tripToday=(date=new Date())=>new Intl.DateTimeFormat('en-CA',{timeZone:tripTimeZone,year:'numeric',month:'2-digit',day:'2-digit'}).format(date);
/** Noites e dias do roteiro, do primeiro ao último dia. */
export function tripSpan(days:{date:string}[]){if(!days.length)return{nights:0,days:0};const a=days[0].date,b=days[days.length-1].date,n=Math.max(0,Math.round((Date.parse(b)-Date.parse(a))/86400000));return{nights:n,days:n+1};}
/** Nome da viagem mostrado no topo (settings.tripName). */
/** Fuso da viagem para relógios. */
export const tripZone=(s:{settings:Record<string,any>})=>{const z=s.settings?.timeZone;try{if(typeof z==='string'&&z){new Intl.DateTimeFormat('en',{timeZone:z});return z;}}catch{/* inválido */}return 'Europe/Lisbon';};
export const tripTitle=(s:{settings:Record<string,any>})=>typeof s.settings?.tripName==='string'&&s.settings.tripName.trim()?s.settings.tripName.trim():'Minha viagem';
/** Cidades na ordem da viagem (pela data de chegada). */
export function cityOrder(s:{cities:Record<string,{arrival?:string}>}){return Object.keys(s.cities).sort((a,b)=>String(s.cities[a].arrival||'9').localeCompare(String(s.cities[b].arrival||'9')));}
const CITY_PALETTE:[string,string][]=[['#1f5fc4','#7fb0ff'],['#b9500f','#ff9a5c'],['#6b3fc0','#b99cff'],['#b3237a','#f27ac0'],['#2e8540','#7ed68e'],['#0b7f86','#4fd1c5'],['#c41d34','#ff6b7d'],['#8a6236','#d9a56f']];
const HEX=/^#[0-9a-f]{6}$/i;
/** CSS com a cor de cada cidade (city.color, senão a paleta pela ordem da viagem), no tema claro e no escuro. */
export function cityColorCss(s:{cities:Record<string,any>}){return cityOrder(s).map((id,i)=>{const c=s.cities[id],p=CITY_PALETTE[i%CITY_PALETTE.length],light=HEX.test(c?.color||'')?c.color:p[0],dark=HEX.test(c?.colorDark||'')?c.colorDark:HEX.test(c?.color||'')?c.color:p[1],sel=JSON.stringify(id);return `.trip-app [data-city=${sel}]{--city:${light}}[data-theme=dark] .trip-app [data-city=${sel}]{--city:${dark}}`;}).join('');}
