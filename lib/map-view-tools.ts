import type{Day,Place,Stop,TripState}from'./trip-types';
import{dayPointLabels}from'./map-tools';
import{type IconKey,type MapType,MAP_TYPES,stopIconKey,iconGroup}from'./trip-icon-keys';

export type{MapType};
export{MAP_TYPES};
export type MapFilter={mode:'day';dayId:string}|{mode:'city';city:string}|{mode:'trip'};
export type Occurrence={day:Day;stop:Stop};
export type MapItem={key:string;place:Place;icon:IconKey;type:MapType;city:string;number:string;occurrences:Occurrence[];located:boolean};
export const mapTypeMeta=(t:MapType)=>MAP_TYPES.find(x=>x.id===t)!;
export const isLocated=(p?:Place|null)=>!!p&&Number.isFinite(p.lat)&&Number.isFinite(p.lng)&&Math.abs(p.lat!)<=90&&Math.abs(p.lng!)<=180;

/** Onde cada lugar aparece no roteiro, em ordem de data e horário. */
export function occurrencesByPlace(days:Day[]){
 const out:Record<string,Occurrence[]>={};
 for(const day of days)for(const stop of day.stops||[]){if(!stop.placeId)continue;(out[stop.placeId]||=[]).push({day,stop});}
 return out;
}

/** Lugares que entram no mapa para o filtro escolhido, sem aplicar o filtro de tipo. */
export function mapItems(state:TripState,days:Day[],filter:MapFilter):{items:MapItem[];route:string[]}{
 const occ=occurrencesByPlace(days);
 const item=(p:Place,stop?:Stop,number=''):MapItem=>{const icon=stopIconKey(stop||occ[p.id]?.[0]?.stop,p);return{key:p.id,place:p,icon,type:iconGroup(icon),city:p.city,number,occurrences:occ[p.id]||[],located:isLocated(p)};};
 if(filter.mode==='day'){
  const day=days.find(d=>d.id===filter.dayId);if(!day)return{items:[],route:[]};
  const labels=dayPointLabels(day.stops),seen=new Set<string>(),items:MapItem[]=[],route:string[]=[];
  for(const s of day.stops){const p=state.places[s.placeId];if(!p)continue;route.push(p.id);if(seen.has(p.id))continue;seen.add(p.id);items.push(item(p,s,labels[p.id]||''));}
  const hotel=state.places[state.cities[day.city]?.hotelId||''];
  if(hotel&&!seen.has(hotel.id))items.unshift(item(hotel));
  return{items,route};
 }
 const items=Object.values(state.places).filter(p=>filter.mode==='trip'?p.city!=='general':p.city===filter.city).map(p=>item(p));
 const order=(i:MapItem)=>{const o=i.occurrences[0];return o?o.day.date+' '+(o.stop.time||''):'9999 '+i.place.name;};
 items.sort((a,b)=>a.type==='stay'&&b.type!=='stay'?-1:b.type==='stay'&&a.type!=='stay'?1:order(a).localeCompare(order(b)));
 return{items,route:[]};
}

export const shortDate=(iso:string)=>iso.slice(8,10)+'/'+iso.slice(5,7);
export function todayIso(now=new Date()){const p=(n:number)=>String(n).padStart(2,'0');return now.getFullYear()+'-'+p(now.getMonth()+1)+'-'+p(now.getDate());}
/** "Como chegar" no Google Maps a partir de onde a pessoa estiver. */
export function directionsTo(p:Place){const dest=isLocated(p)?p.lat+','+p.lng:p.address;return'https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(dest)+'&travelmode=walking';}

/** Agrupa pinos que ficariam a menos de `radius` pixels um do outro. */
export function clusterPoints<T extends{x:number;y:number}>(points:T[],radius:number){
 const groups:{x:number;y:number;members:T[]}[]=[];
 for(const p of points){const g=groups.find(g=>Math.hypot(g.x-p.x,g.y-p.y)<radius);if(g){g.members.push(p);g.x=(g.x*(g.members.length-1)+p.x)/g.members.length;g.y=(g.y*(g.members.length-1)+p.y)/g.members.length;}else groups.push({x:p.x,y:p.y,members:[p]});}
 return groups;
}
