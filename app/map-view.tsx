"use client";
import{useEffect,useMemo,useRef,useState}from'react';
import{Drawer}from'vaul';
import{List,Navigation,CalendarDays,Pencil,ExternalLink,MapPinOff,ChevronDown,X,Footprints,Bus,Loader2}from'lucide-react';
import type{Day,Place,TripState}from'../lib/trip-types';
import{cityNames,mapsUrl,cityOrder,tripZone,tripToday}from'../lib/trip-utils';
import{fetchTransit,cachedTransit,queryDay,transitModeName,localTime,TRANSITOUS_SOURCES,QuotaError,DAILY_LIMIT,type TransitState}from'../lib/transit-plan';
import{MAP_TYPES,type MapFilter,type MapItem,type MapType,mapItems,mapTypeMeta,shortDate,todayIso,directionsTo,isLocated}from'../lib/map-view-tools';
import FullMap,{type PanRequest,type LegPath}from'./full-map';
import{dayLegs,cachedWalk,fetchWalk,storeWalk,walkMinutes,kmText,modeLabel,LONG_WALK_MIN,type Leg,type LegState}from'../lib/walk-routes';
import{TRIP_ICONS,TripIcon}from'./trip-icons';
import type{IconKey}from'../lib/trip-icon-keys';

/** No computador, a rodinha do mouse rola a faixa de dias para o lado (sem isso, os dias seguintes ficavam escondidos). */
function wheelSideways(e:React.WheelEvent<HTMLDivElement>){const el=e.currentTarget;if(Math.abs(e.deltaY)<=Math.abs(e.deltaX)||el.scrollWidth<=el.clientWidth)return;el.scrollLeft+=e.deltaY;}

const weekday=(iso:string)=>new Date(iso+'T12:00:00').toLocaleDateString('pt-BR',{weekday:'short'}).replace('.','');

export default function MapView({state,days,dayId,initialFilter,initialSelected,online,onOpenDay,onEditPlace,onOpenList}:{state:TripState;days:Day[];dayId:string;initialFilter?:MapFilter|null;initialSelected?:string;online:boolean;onOpenDay:(dayId:string,placeId:string)=>void;onEditPlace:(p:Place)=>void;onOpenList:()=>void}){
 const[filter,setFilter]=useState<MapFilter>(initialFilter||{mode:'day',dayId:days.some(d=>d.id===dayId)?dayId:days[0]?.id||''});
 const[hidden,setHidden]=useState<MapType[]>([]),[selected,setSelected]=useState(initialSelected||''),[sheet,setSheet]=useState(!!initialSelected),[panTo,setPanTo]=useState<PanRequest>(initialSelected?{key:initialSelected,n:1}:null),[missingOpen,setMissingOpen]=useState(false);
 const[mobile,setMobile]=useState(false);
 const sprites=useRef<HTMLDivElement>(null),strip=useRef<HTMLDivElement>(null),stripLock=useRef(0),chips=useRef<HTMLDivElement>(null),root=useRef<HTMLDivElement>(null);
 useEffect(()=>{const q=matchMedia('(max-width:760px)');const on=()=>setMobile(q.matches);on();q.addEventListener('change',on);return()=>q.removeEventListener('change',on);},[]);

 const today=todayIso(),todayDay=days.find(d=>d.date===today);
 const cities=useMemo(()=>cityOrder(state),[state.cities]);
 const{items,route}=useMemo(()=>mapItems(state,days,filter),[state,days,filter]);
 const counts=useMemo(()=>{const c:Partial<Record<MapType,number>>={};for(const i of items)c[i.type]=(c[i.type]||0)+1;return c;},[items]);
 const visible=useMemo(()=>items.filter(i=>!hidden.includes(i.type)),[items,hidden]);
 const located=useMemo(()=>visible.filter(i=>i.located),[visible]),missing=visible.filter(i=>!i.located);
 const routeLL=useMemo(()=>{const out:[number,number][]=[];for(const id of route){const i=visible.find(x=>x.key===id);if(!i?.located)continue;const ll:[number,number]=[i.place.lat!,i.place.lng!],last=out.at(-1);if(!last||last[0]!==ll[0]||last[1]!==ll[1])out.push(ll);}return out;},[route,visible]);
 const day=filter.mode==='day'?days.find(d=>d.id===filter.dayId):undefined;
 const contextCity=filter.mode==='day'?day?.city||'':filter.mode==='city'?filter.city:'';
 const baseCity=contextCity||days.find(d=>d.id===dayId)?.city||'';
 const hotel=state.places[state.cities[baseCity]?.hotelId||''];
 const base:MapItem|null=hotel&&isLocated(hotel)?{key:hotel.id,place:hotel,icon:'stay',type:'stay',city:hotel.city,number:'',occurrences:[],located:true}:null;
 const fitKey=JSON.stringify(filter)+'|'+hidden.join(',');
 const chosen=visible.find(i=>i.key===selected)||(base?.key===selected?items.find(i=>i.key===selected)||base:null);

 // Deixa visível o chip do filtro ativo.
 useEffect(()=>{chips.current?.querySelector<HTMLElement>('.fm-chips [aria-pressed=true]')?.scrollIntoView({block:'nearest',inline:'center'});},[filter]);
 useEffect(()=>{setMissingOpen(false);stripLock.current=Date.now();if(strip.current)strip.current.scrollLeft=0;if(selected&&!visible.some(i=>i.key===selected))setSelected('');},[fitKey]);

 function scrollCard(key:string){
  const card=strip.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`);if(!card)return;
  stripLock.current=Date.now();card.scrollIntoView({behavior:'smooth',block:'nearest',inline:'center'});
 }
 function pick(key:string,source:'pin'|'base'|'card'){
  if(source==='base')setHidden(h=>h.filter(t=>t!=='stay'));
  setSelected(key);
  if(source!=='pin')setPanTo({key,n:Date.now()});
  if(source!=='card')scrollCard(key);
  if(source!=='base')setSheet(true);
 }
 // Deslizar os cartões centraliza o pino do cartão do meio.
 const scrollTimer=useRef<ReturnType<typeof setTimeout>|null>(null),touched=useRef(0);
 const touch=()=>{touched.current=Date.now();};
 function onStripScroll(){
  if(!mobile)return;
  if(scrollTimer.current)clearTimeout(scrollTimer.current);
  scrollTimer.current=setTimeout(()=>{
   if(Date.now()-stripLock.current<700||Date.now()-touched.current>2500||!strip.current)return;
   const box=strip.current.getBoundingClientRect(),mid=box.left+box.width/2;let best='',dist=Infinity;
   strip.current.querySelectorAll<HTMLElement>('[data-key]').forEach(c=>{const r=c.getBoundingClientRect(),d=Math.abs(r.left+r.width/2-mid);if(d<dist){dist=d;best=c.dataset.key!;}});
   if(best&&best!==selected){setSelected(best);setPanTo({key:best,n:Date.now()});}
  },140);
 }

 function setMode(mode:MapFilter['mode']){
  if(mode===filter.mode)return;
  if(mode==='day')setFilter({mode:'day',dayId:days.some(d=>d.id===dayId)?dayId:days[0]?.id||''});
  else if(mode==='city')setFilter({mode:'city',city:contextCity||days.find(d=>d.id===dayId)?.city||cities[0]});
  else setFilter({mode:'trip'});
 }
 // Caminhadas do dia: só com o mapa do dia aberto, um trecho por vez e guardadas no aparelho.
 // Com internet: Transitous. Sem internet (ou se falhar): ruas do mapa baixado da cidade.
 const legs=useMemo(()=>filter.mode==='day'&&day?dayLegs(state,day):[],[state,day,filter.mode]);
 const legsKey=legs.map(l=>l.key).join('|');
 const[legState,setLegState]=useState<Record<string,LegState>>({});
 useEffect(()=>{
  if(!legs.length){setLegState({});return;}
  const ctrl=new AbortController(),init:Record<string,LegState>={},todo:Leg[]=[];
  for(const l of legs)if(l.kind==='walk'){const c=cachedWalk(l.key);init[l.key]=c?{status:'done',route:c}:{status:'loading'};if(!c||(c.source==='offline'&&online))todo.push(l);}
  setLegState(init);
  (async()=>{for(const l of todo){
   try{const r=await fetchWalk(l,{online,city:day?.city,signal:ctrl.signal});if(ctrl.signal.aborted)return;setLegState(s=>({...s,[l.key]:{status:'done',route:r}}));}
   catch{if(ctrl.signal.aborted)return;setLegState(s=>s[l.key]?.route?s:{...s,[l.key]:{status:'error'}});}}})();
  return()=>ctrl.abort();
 },[legsKey,online]);
 // Transporte público (Transitous): só quando a pessoa pede, e guardado no aparelho.
 const[transit,setTransit]=useState<Record<string,TransitState>>({});
 const zone=tripZone(state);
 const transitWhen=(l:Leg)=>{const t=/^([01]\d|2[0-3]):[0-5]\d$/.test(l.stop.time||'')?l.stop.time:'';return{date:day?.date||tripToday(),time:t||'09:00',arriveBy:!!t};};
 useEffect(()=>{const init:Record<string,TransitState>={};for(const l of legs){const w=transitWhen(l),qd=queryDay(w.date,tripToday()).date,c=cachedTransit(l.key,qd,w.time,w.arriveBy);if(c)init[l.key]={status:'done',plan:c};else if(c===null)init[l.key]={status:'empty'};}setTransit(init);},[legsKey,day?.date]);
 async function askTransit(l:Leg){
  const w=transitWhen(l);setTransit(s=>({...s,[l.key]:{status:'loading'}}));
  const onWalk=(r:Parameters<typeof storeWalk>[1])=>{storeWalk(l.key,r);if(l.kind==='walk')setLegState(s=>({...s,[l.key]:{status:'done',route:r}}));};
  try{const plan=await fetchTransit({legKey:l.key,from:l.from,to:l.to,date:w.date,time:w.time,arriveBy:w.arriveBy,zone,today:tripToday(),onWalk});setTransit(s=>({...s,[l.key]:plan?{status:'done',plan}:{status:'empty'}}));}
  catch(e){setTransit(s=>({...s,[l.key]:e instanceof QuotaError?{status:'limit'}:{status:'error'}}));}
 }
 const legPaths=useMemo<LegPath[]>(()=>legs.flatMap((l):LegPath[]=>{const tr=transit[l.key];if(tr?.status==='done'&&tr.plan&&tr.plan.steps.some(x=>x.coords.length>1))return tr.plan.steps.filter(x=>x.coords.length>1).map(x=>x.walk?{coords:x.coords,kind:'walk' as const}:{coords:x.coords,kind:'line' as const,color:x.color});const st=legState[l.key];if(l.kind==='walk'&&st?.status==='done'&&st.route)return[{coords:st.route.coords,kind:'walk' as const}];return[{coords:[[l.from.lat!,l.from.lng!],[l.to.lat!,l.to.lng!]] as [number,number][],kind:l.kind==='walk'?'approx' as const:l.kind}];}),[legs,legState,transit]);
 const legLoading=legs.filter(l=>legState[l.key]?.status==='loading').length,legErrors=legs.filter(l=>legState[l.key]?.status==='error').length;
 const legInfo=(l:Leg):{text:string;long?:boolean;approx?:boolean;loading?:boolean;streets?:string[];saved?:boolean}=>{
  const st=legState[l.key];
  if(l.kind==='walk'){if(st?.status==='done'&&st.route){const min=walkMinutes(st.route);return{text:min+' min a pé · '+kmText(st.route.distance),long:min>LONG_WALK_MIN,streets:st.route.streets,saved:st.route.source==='offline'};}if(st?.status==='error')return{text:'Trajeto aproximado',approx:true};return{text:'Calculando…',loading:true};}
  if(l.kind==='transit')return{text:'De '+modeLabel(l.mode)};
  return{text:'De '+modeLabel(l.mode)};
 };
 const legsTo=(key:string)=>legs.filter(l=>l.to.id===key);
 const cardSub=(i:MapItem)=>{
  if(filter.mode==='day'&&day){const o=i.occurrences.filter(o=>o.day.id===day.id);if(o.length)return o.map(o=>o.stop.time).filter(Boolean).join(' e ')+(o[0].stop.title&&o[0].stop.title!==i.place.name?' · '+o[0].stop.title:'');return i.type==='stay'?'Hospedagem da noite':'';}
  const o=i.occurrences[0];if(!o)return i.type==='stay'?'Hospedagem':'Fora do roteiro';
  const more=new Set(i.occurrences.map(o=>o.day.date)).size-1;
  return shortDate(o.day.date)+(o.stop.time?' às '+o.stop.time:'')+(more>0?' (e mais '+more+(more>1?' dias':' dia')+')':'');
 };
 const badge=(i:MapItem)=>filter.mode==='day'&&i.number&&i.type!=='stay'?<b>{i.number}</b>:<TripIcon name={i.icon} size={17}/>;
 const iconHtml=(k:IconKey)=>sprites.current?.querySelector(`[data-icon="${k}"]`)?.innerHTML||'';
 const occ=chosen?[...chosen.occurrences].sort((a,b)=>(a.day.date+a.stop.time).localeCompare(b.day.date+b.stop.time)):[];
 const goTo=occ.find(o=>o.day.id===day?.id)||occ[0];

 return <div className="map-page" ref={root}>
  <div className="fm-sprites" ref={sprites} hidden>{(Object.keys(TRIP_ICONS) as IconKey[]).map(k=><span key={k} data-icon={k}><TripIcon name={k} size={k==='stay'?20:17} strokeWidth={2.1}/></span>)}</div>
  <div className="fm-filters" ref={chips}>
   <div className="fm-mode-row">
    <div className="fm-modes" role="group" aria-label="Mostrar no mapa">
     {([['day','Dia'],['city','Cidade'],['trip','Viagem toda']] as const).map(([m,l])=><button key={m} aria-pressed={filter.mode===m} onClick={()=>setMode(m)}>{l}</button>)}
    </div>
    <button className="fm-list-button" aria-label="Lista de lugares" onClick={onOpenList}><List size={15}/><span className="fm-long">Lista de lugares</span><span className="fm-short">Lista</span></button>
   </div>
   {filter.mode!=='trip'&&<div className="fm-chips" onWheel={wheelSideways} role="group" aria-label={filter.mode==='day'?'Escolher o dia':'Escolher a cidade'}>
    {filter.mode==='day'&&todayDay&&<button className="fm-chip is-today" data-city={todayDay.city} aria-pressed={false} onClick={()=>setFilter({mode:'day',dayId:todayDay.id})}>Hoje</button>}
    {filter.mode==='day'&&days.map(d=><button key={d.id} className="fm-chip" data-city={d.city} aria-pressed={filter.dayId===d.id} onClick={()=>setFilter({mode:'day',dayId:d.id})}><i/><span>{weekday(d.date)} {shortDate(d.date)}</span><small>{cityNames[d.city]||d.city}</small></button>)}
    {filter.mode==='city'&&cities.map(c=><button key={c} className="fm-chip" data-city={c} aria-pressed={filter.city===c} onClick={()=>setFilter({mode:'city',city:c})}><i/><span>{cityNames[c]||c}</span></button>)}
   </div>}
   <div className="fm-chips fm-types" onWheel={wheelSideways} role="group" aria-label="Tipos de lugar">
    {MAP_TYPES.filter(t=>counts[t.id]).map(t=><button key={t.id} className="fm-chip fm-type" aria-pressed={!hidden.includes(t.id)} onClick={()=>setHidden(h=>h.includes(t.id)?h.filter(x=>x!==t.id):[...h,t.id])}><TripIcon name={t.icon} size={15}/><span>{t.label}</span><small>{counts[t.id]}</small></button>)}
   </div>
  </div>

  <div className={"fm-stage"+(located.length?" has-strip":"")} data-city={contextCity||undefined}>
   <FullMap items={located} route={filter.mode==='day'?routeLL:[]} legs={filter.mode==='day'?legPaths:undefined} routeCity={contextCity} numbered={filter.mode==='day'} selected={selected} onSelect={(k,s)=>pick(k,s)} fitKey={fitKey} panTo={panTo} base={base} padTop={44} padBottom={mobile&&located.length?150:0} iconHtml={iconHtml}/>
   <div className="fm-legend" aria-live="polite">{filter.mode==='day'?(legLoading?<><Loader2 size={13} className="spin"/>Calculando trajetos… faltam {legLoading}</>:legErrors?<>{legErrors===1?'1 trecho':legErrors+' trechos'} em linha reta (sem trajeto pelas ruas)</>:<><b className="fm-legend-num">1</b>Ordem das paradas · linha cheia = a pé pelas ruas{legPaths.some(g=>g.kind==='line')?' · cores = linhas de transporte':legs.some(l=>l.kind==='transit')?' · azul = transporte':''}</>):<>Cor = cidade · ícone = tipo de lugar</>}</div>
   {missing.length>0&&<div className="fm-missing">
    <button aria-expanded={missingOpen} onClick={()=>setMissingOpen(v=>!v)}><MapPinOff size={15}/>{missing.length===1?'1 lugar sem localização':missing.length+' lugares sem localização'}<ChevronDown size={14}/></button>
    {missingOpen&&<ul>{missing.map(i=><li key={i.key}><strong>{i.place.name}</strong>{i.place.address&&<a href={mapsUrl(i.place.address)} target="_blank" rel="noopener noreferrer">Abrir no Google Maps<ExternalLink size={12}/></a>}</li>)}</ul>}
   </div>}
   {!located.length&&<p className="fm-empty">{items.length?'Nenhum lugar com esses tipos. Liguem um tipo acima.':'Nada marcado para este filtro.'}</p>}
   {located.length>0&&<div className="fm-strip" ref={strip} onScroll={onStripScroll} onPointerDown={touch} onTouchStart={touch} onWheel={touch} onKeyDown={touch} aria-label="Paradas do filtro">
    {located.map(i=><button key={i.key} data-key={i.key} data-city={i.city} className={'fm-card'+(i.key===selected?' is-selected':'')} onClick={()=>pick(i.key,'card')}>
     <span className={'fm-card-badge type-'+i.type}>{badge(i)}</span>
     <span className="fm-card-text"><strong>{i.place.name}</strong><small>{cardSub(i)||mapTypeMeta(i.type).label+' · '+(cityNames[i.city]||i.city)}</small>{(()=>{const l=legsTo(i.key)[0];if(!l)return null;const g=legInfo(l);return <small className={'fm-card-leg'+(g.approx?' approx':'')+(l.kind==='transit'?' transit':'')}>{l.kind==='transit'?<Bus size={12}/>:<Footprints size={12}/>}{l.kind==='transit'?'De '+modeLabel(l.mode):g.text}</small>;})()}</span>
    </button>)}
   </div>}
  </div>

  <Drawer.Root open={sheet&&!!chosen} onOpenChange={o=>{if(!o)setSheet(false);}} modal={false}>
   <Drawer.Portal container={root.current}>
    <Drawer.Content className="place-sheet" data-city={chosen?.city} aria-describedby={undefined}>
     <div className="sheet-handle" aria-hidden="true"/>
     {chosen&&<div className="place-sheet-body">
      <div className="place-sheet-head">
       <span className={'fm-card-badge type-'+chosen.type}>{badge(chosen)}</span>
       <div><small>{mapTypeMeta(chosen.type).label} · {cityNames[chosen.city]||chosen.city}</small><Drawer.Title>{chosen.place.name}</Drawer.Title></div>
       <button className="icon-button" aria-label="Fechar" onClick={()=>setSheet(false)}><X size={18}/></button>
      </div>
      {chosen.place.address&&<p className="place-sheet-address">{chosen.place.address}</p>}
      {occ.length>0?<ul className="place-sheet-stops">{occ.map(o=><li key={o.day.id+o.stop.id} className={o.day.id===day?.id?'is-current':''}>
       <span className="place-sheet-when">{weekday(o.day.date)} {shortDate(o.day.date)}{o.stop.time?' · '+o.stop.time:''}</span>
       {o.stop.title&&o.stop.title!==chosen.place.name&&<strong>{o.stop.title}</strong>}
       {o.stop.costNote&&<span className="place-sheet-cost">{o.stop.costNote}</span>}
       {o.stop.notes&&<p>{o.stop.notes}</p>}
      </li>)}</ul>:<p className="place-sheet-free">{chosen.type==='stay'?'Hospedagem da cidade.':'Ainda não está em nenhum dia do roteiro.'}</p>}
      {chosen.place.note&&<p className="place-sheet-note">{chosen.place.note}</p>}
      {legsTo(chosen.key).map(l=>{const g=legInfo(l);return <div key={l.key} className={'place-sheet-leg'+(l.kind==='transit'?' transit':'')+(g.approx?' approx':'')}>
       <span className="place-sheet-leg-icon">{g.loading?<Loader2 size={17} className="spin"/>:l.kind==='transit'?<Bus size={17}/>:<Footprints size={17}/>}</span>
       <div><small>Vindo de {l.from.name}</small><strong>{g.text}</strong>{g.streets&&g.streets.length>0&&<p className="place-sheet-streets">Pelas ruas: {g.streets.join(' → ')}</p>}{g.saved&&<p>Calculado sem internet, com as ruas do mapa baixado. O tempo é uma estimativa.</p>}{g.long&&<p>Caminhada longa: vale olhar o transporte público.</p>}{g.approx&&<p>{online?'Não deu para calcular pelas ruas agora. A linha no mapa é reta.':'Sem internet e sem o mapa desta cidade baixado: a linha no mapa é reta. Em Mais › Usar sem internet dá para baixar o mapa e salvar as caminhadas antes de sair.'}</p>}
        <span className="place-sheet-leg-links"><a href={l.googleUrl} target="_blank" rel="noopener noreferrer">Abrir no Google Maps<ExternalLink size={12}/></a>{l.kind==='walk'&&(g.long||g.approx)&&<a href={l.transitUrl} target="_blank" rel="noopener noreferrer">Transporte público<ExternalLink size={12}/></a>}</span>
        {(l.kind==='transit'||g.long||g.approx)&&<TransitBlock leg={l} st={transit[l.key]} online={online} zone={zone} onAsk={()=>askTransit(l)}/>}</div>
      </div>;})}
      <div className="place-sheet-actions">
       <a className="button green" href={directionsTo(chosen.place)} target="_blank" rel="noopener noreferrer"><Navigation size={16}/>Como chegar</a>
       {goTo&&<button className="button" onClick={()=>onOpenDay(goTo.day.id,chosen.place.id)}><CalendarDays size={16}/>Ver no roteiro</button>}
       <button className="button" disabled={!online} onClick={()=>{setSheet(false);onEditPlace(chosen.place);}}><Pencil size={15}/>Editar</button>
      </div>
     </div>}
    </Drawer.Content>
   </Drawer.Portal>
  </Drawer.Root>
 </div>;
}

/** Linhas de transporte público de um trecho, pelo Transitous, com o crédito exigido pelo serviço. */
function TransitBlock({leg,st,online,zone,onAsk}:{leg:Leg;st?:TransitState;online:boolean;zone:string;onAsk:()=>void}){
 const credit=<small className="transit-credit">Horários: <a href={TRANSITOUS_SOURCES} target="_blank" rel="noopener noreferrer">Transitous e fontes de dados</a> · mapa © OpenStreetMap</small>;
 if(!st||st.status==='idle')return <div className="transit-block"><button className="button transit-ask" disabled={!online} onClick={onAsk}><Bus size={15}/>Ver linhas de ônibus, metrô e trem</button>{!online&&<small>Precisa de internet.</small>}</div>;
 if(st.status==='loading')return <div className="transit-block" role="status"><Loader2 size={15} className="spin"/> Buscando linhas…</div>;
 if(st.status==='limit')return <div className="transit-block"><p>Limite de {DAILY_LIMIT} buscas por dia neste aparelho. Use o link do Google Maps acima.</p></div>;
 if(st.status==='error')return <div className="transit-block"><p>Não deu para buscar as linhas agora.</p><button className="text-button" disabled={!online} onClick={onAsk}>Tentar de novo</button></div>;
 if(st.status==='empty'||!st.plan)return <div className="transit-block"><p>Nenhuma linha encontrada para esse trecho e horário.</p>{credit}</div>;
 const p=st.plan;
 return <div className="transit-block" aria-label={'Transporte público até '+leg.to.name}>
  <strong className="transit-total">{p.minutes} min · saída {localTime(p.start,zone)} · chegada {localTime(p.end,zone)}{p.transfers?' · '+p.transfers+(p.transfers===1?' baldeação':' baldeações'):''}</strong>
  {p.reference&&<small className="transit-reference">Horários de referência de {p.queryDate.split('-').reverse().join('/')}, mesmo dia da semana. Confira de novo perto da viagem.</small>}
  <ol className="transit-steps">{p.steps.map((x,i)=><li key={i} className={x.walk?'walk':'line'} style={x.walk?undefined:{['--tline' as any]:x.color}}>
   {x.walk?<span><Footprints size={13}/> A pé {x.minutes} min até {x.to}</span>:<span><b className="transit-line">{x.line||transitModeName(x.mode)}</b> {transitModeName(x.mode)}{x.agency?' ('+x.agency+')':''} · {x.from} → {x.to} · {x.minutes} min{x.headsign?<small>Sentido {x.headsign} · sai {localTime(x.start,zone)}</small>:<small>Sai {localTime(x.start,zone)}</small>}</span>}
  </li>)}</ol>
  {credit}
 </div>;
}
