import type{Place,Stop}from'./trip-types';
export const placeKinds:Record<string,{label:string;path:string}>={
 hotel:{label:'Hospedagem',path:'M3 21v-9m18 9v-9M3 16h18M5 12V5h14v7M7 9h3m4 0h3M7 21v-5m10 5v-5'},
 station:{label:'Estação / aeroporto',path:'M6 15V5a3 3 0 0 1 3-3h6a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3Zm0-7h12M9 21l2-3m4 3-2-3M9 14h.01M15 14h.01'},
 museum:{label:'Museu',path:'m3 9 9-6 9 6H3Zm2 3v6m7-6v6m7-6v6M3 21h18'},
 restaurant:{label:'Comer / beber',path:'M4 3v5a3 3 0 0 0 6 0V3M7 3v18M18 3c-3 3-3 7 0 8h2V3h-2Zm2 8v10'},
 walk:{label:'Passeio / praça',path:'M12 3v2M5.6 5.6 7 7M3 12h2m14 0h2m-4-5 1.4-1.4M5 21h14M3 17h18M8 13a4 4 0 1 1 8 0'},
 attraction:{label:'Atração',path:'M12 21s8-6 8-12a8 8 0 0 0-16 0c0 6 8 12 8 12ZM9 9a3 3 0 1 0 6 0 3 3 0 0 0-6 0'}
};
export const placeKind=(category?:string)=>placeKinds[category||'']?category!:'attraction';
export function locatedPlaces(points:Place[]){return points.filter((p,i,a)=>Number.isFinite(p.lat)&&Number.isFinite(p.lng)&&p.lat!>=-90&&p.lat!<=90&&p.lng!>=-180&&p.lng!<=180&&a.findIndex(q=>q.id===p.id)===i);}
export function dayPointLabels(stops:Stop[]){const labels:Record<string,string>={};let n=0;for(const s of stops){if(!s.placeId)continue;n++;labels[s.placeId]=labels[s.placeId]?labels[s.placeId]+'/'+n:String(n);}return labels;}
// Google Maps mobile browsers support up to three intermediate waypoints. Split longer days without skipping the connecting stop.
export function walkingMapLinks(points:Place[]){const links:{url:string;label:string}[]=[];let start=0;while(start<points.length-1){let end=Math.min(start+4,points.length-1),url='';while(end>start){const chunk=points.slice(start,end+1),params=new URLSearchParams({api:'1',origin:chunk[0].address,destination:chunk.at(-1)!.address,travelmode:'walking'});if(chunk.length>2)params.set('waypoints',chunk.slice(1,-1).map(p=>p.address).join('|'));url='https://www.google.com/maps/dir/?'+params.toString();if(url.length<=2048)break;end--;}if(end===start)break;links.push({url,label:`Parte ${links.length+1} · ${points[start].name} → ${points[end].name}`});start=end;}return links;}
