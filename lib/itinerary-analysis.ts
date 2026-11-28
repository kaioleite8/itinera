import type{Day,TripState}from'./trip-types';
import{itemParts,itemVisible,walking,round}from'./trip-utils';
export function dateExpenses(state:TripState,scenario:string,date:string){
 return Object.values(state.budget).flatMap((item:any)=>{
  if(!item.enabled||!itemVisible(item,scenario))return[];
  let factor=0,nightly=false;
  if(item.category==='lodging'&&item.date&&item.endDate&&date>=item.date&&date<item.endDate){const nights=(Date.parse(item.endDate)-Date.parse(item.date))/86400000;if(nights>0){factor=1/nights;nightly=true;}}
  else if((item.date||item.dateByScenario?.[scenario])===date)factor=1;
  if(!factor)return[];
  const p=itemParts(item,state,scenario),scale=(n:number|null)=>n===null?null:n*factor;
  return[{item,nightly,parts:{total:scale(p.total),p1:scale(p.p1),p2:scale(p.p2)}}];
 });
}
export const timeMinutes=(time:string)=>/^([01]\d|2[0-3]):[0-5]\d$/.test(time)?Number(time.slice(0,2))*60+Number(time.slice(3)):null;
export const durationText=(n:number)=>n<60?`${n} min`:`${Math.floor(n/60)}h${n%60?String(n%60).padStart(2,'0'):''}`;
export function analyzeDay(day:Day,state:TripState){
 const warnings:{stopId:string;from:string;to:string;minutes:number;estimated:boolean}[]=[];
 for(let i=1;i<day.stops.length;i++){
  const a=day.stops[i-1],b=day.stops[i],start=timeMinutes(a.time),next=timeMinutes(b.time),p=state.places[a.placeId],q=state.places[b.placeId];
  // City transfers and flights need their actual timetable; do not infer an overlap from a flight's airport window.
  if(start===null||next===null||b.travelMode==='flight'||!p||!q||p.city!==q.city)continue;
  const estimate=b.travelMin??(p.id===q.id?0:(!b.travelMode||b.travelMode==='walking'?walking(p,q)?.min:0))??0;
  const missing=start+(a.duration||0)+estimate-next;
  if(missing>0)warnings.push({stopId:b.id,from:a.title||p.name,to:b.title||q.name,minutes:missing,estimated:b.travelMin===undefined&&estimate>0});
 }
 const visits=day.stops.filter(s=>{const p=state.places[s.placeId];return p&&!['hotel','station','airport'].includes(p.category||'');});
 return{warnings,count:day.stops.length,done:day.stops.filter(s=>s.status==='done').length,visitMinutes:visits.reduce((n,s)=>n+(s.duration||0),0)};
}
export function sumDateExpenses(rows:ReturnType<typeof dateExpenses>){return rows.reduce((a,r)=>({total:a.total+(r.parts.total||0),p1:a.p1+(r.parts.p1||0),p2:a.p2+(r.parts.p2||0),unknown:a.unknown+(r.parts.total===null?1:0)}),{total:0,p1:0,p2:0,unknown:0});}
