import type{Place,Stop}from'./trip-types';

// Um só jeito de escolher o ícone de uma parada, lugar ou gasto.
// Roteiro, Mapa e Gastos usam estas chaves com os mesmos desenhos (app/trip-icons.tsx).
export type IconKey='stay'|'luggage'|'flight'|'train'|'food'|'walk'|'museum'|'ticket'|'insurance'|'reserve'|'shopping'|'other';
export type MapType='sights'|'food'|'stay'|'transport'|'luggage';

const MONUMENT=['museum','church','church_museum','church_viewpoint','church_square','church_monument','archaeological','sight','monument','outdoor'];
const WALK=['walk','park','square','viewpoint','neighborhood','area'];
const FOOD_TITLE=/^(almo[cç]o|jantar|caf[eé]|lanche|tapas|aperitivo|gelato|sorvete|pizza)\b/i;
export const isLuggageStop=(s?:Stop,p?:Place)=>/^(guardar|buscar) as malas/i.test((s?.title||'').trim())||p?.category==='luggage';

export function stopIconKey(s?:Stop,p?:Place):IconKey{
 const c=p?.category||'';
 if(isLuggageStop(s,p))return'luggage';
 if(c==='hotel')return'stay';
 if(c==='airport'||s?.travelMode==='flight'&&(s?.kind==='transfer'||c==='station'))return'flight';
 if(s?.kind==='transfer'||c==='station'||c==='route_start')return'train';
 if(['food','food_market','restaurant'].includes(c)||FOOD_TITLE.test((s?.title||'').trim()))return'food';
 if(MONUMENT.includes(c))return'museum';
 if(s?.kind==='walk'||WALK.includes(c))return'walk';
 return'ticket';
}

export const budgetIconKey=(category?:string):IconKey=>(({lodging:'stay',food:'food',tickets:'ticket',transport:'train',flight:'flight',insurance:'insurance',reserve:'reserve',shopping:'shopping'} as Record<string,IconKey>)[category||''])||'other';

/** Grupo usado nos filtros do mapa. */
export function iconGroup(k:IconKey):MapType{
 if(k==='stay')return'stay';
 if(k==='luggage')return'luggage';
 if(k==='flight'||k==='train')return'transport';
 if(k==='food')return'food';
 return'sights';
}
export const MAP_TYPES:{id:MapType;label:string;icon:IconKey}[]=[
 {id:'sights',label:'Passeios',icon:'museum'},
 {id:'food',label:'Comida',icon:'food'},
 {id:'stay',label:'Hospedagem',icon:'stay'},
 {id:'transport',label:'Transporte',icon:'train'},
 {id:'luggage',label:'Guarda-malas',icon:'luggage'}
];
