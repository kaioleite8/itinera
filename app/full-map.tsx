"use client";
import{useEffect,useRef,useState}from'react';
import{LocateFixed,Focus,BedDouble,Plus,Minus}from'lucide-react';
import{mapBase}from'../lib/map-base';
import{loadLeaflet}from'../lib/leaflet-loader';
import{type MapItem,mapTypeMeta,clusterPoints}from'../lib/map-view-tools';
import type{IconKey}from'../lib/trip-icon-keys';

export type PanRequest={key:string;n:number}|null;
export type LegPath={coords:[number,number][];kind:'walk'|'approx'|'transit'|'other'|'line';color?:string};
type Props={items:MapItem[];route:[number,number][];legs?:LegPath[];routeCity:string;numbered:boolean;selected:string;onSelect:(key:string,source:'pin'|'base')=>void;fitKey:string;panTo:PanRequest;base:MapItem|null;padBottom:number;padTop:number;iconHtml:(k:IconKey)=>string};

export default function FullMap({items,route,legs,routeCity,numbered,selected,onSelect,fitKey,panTo,base,padBottom,padTop,iconHtml}:Props){
 const el=useRef<HTMLDivElement>(null),map=useRef<any>(null),pins=useRef<any>(null),line=useRef<any>(null),me=useRef<any>(null),bg=useRef<ReturnType<typeof mapBase>|null>(null);
 const[ready,setReady]=useState(false),[error,setError]=useState(''),[note,setNote]=useState(''),[zoom,setZoom]=useState(6),[locating,setLocating]=useState(false);
 const cb=useRef(onSelect);cb.current=onSelect;
 const pad=useRef({padBottom,padTop});pad.current={padBottom,padTop};

 useEffect(()=>{
  let cancelled=false;
  loadLeaflet().then(L=>{
   if(cancelled||!el.current||map.current)return;
   const m=L.map(el.current,{preferCanvas:true,zoomControl:false,zoomAnimation:false,fadeAnimation:false,markerZoomAnimation:false,attributionControl:false}).setView([42.6,9.5],5);
   map.current=m;
   L.control.scale({imperial:false,position:'bottomleft'}).addTo(m);
   bg.current=mapBase(L,m,msg=>{if(!cancelled)setError(msg);});
   line.current=L.layerGroup().addTo(m);pins.current=L.layerGroup().addTo(m);
   m.on('zoomend',()=>setZoom(m.getZoom()));
   setZoom(m.getZoom());setReady(true);
  }).catch(()=>{if(!cancelled)setError('Não foi possível abrir o mapa. Os endereços continuam na lista de lugares.');});
  const obs=new ResizeObserver(()=>map.current?.invalidateSize({pan:false}));
  if(el.current)obs.observe(el.current);
  return()=>{cancelled=true;obs.disconnect();bg.current?.destroy();bg.current=null;if(map.current){map.current.stop();map.current.off();map.current.remove();}map.current=null;};
 },[]);

 function fit(){
  const m=map.current,L=(window as any).L;if(!m||!L)return;
  const pts=[...items.map(i=>[i.place.lat,i.place.lng]),...route];
  if(!pts.length)return;
  const opts={paddingTopLeft:[36,pad.current.padTop+24],paddingBottomRight:[64,pad.current.padBottom+24],maxZoom:16,animate:false};
  if(pts.length===1)m.setView(pts[0],15,{animate:false});else m.fitBounds(L.latLngBounds(pts),opts);
 }
 // Enquadra de novo quando o filtro muda (não a cada seleção, para não tirar o mapa do lugar que a pessoa escolheu).
 useEffect(()=>{if(ready)fit();},[ready,fitKey]);

 // Pinos, com agrupamento quando o zoom está longe.
 useEffect(()=>{
  const m=map.current,L=(window as any).L;if(!ready||!m||!L)return;
  pins.current.clearLayers();
  // Dia: números ficam soltos de perto e só se juntam com o mapa bem afastado. Cidade/viagem: junta os pinos que se encostariam.
  const radius=numbered?(zoom>=12?0:44):(zoom>=17?0:zoom>=13?32:44);
  const projected=items.map(i=>{const p=m.project([i.place.lat,i.place.lng],zoom);return{x:p.x,y:p.y,i};});
  const groups=radius?clusterPoints(projected,radius):projected.map(p=>({x:p.x,y:p.y,members:[p]}));
  for(const g of groups){
   if(g.members.length>1){
    const cities=g.members.map(p=>p.i.city),city=cities.sort((a,b)=>cities.filter(c=>c===b).length-cities.filter(c=>c===a).length)[0];
    const has=g.members.some(p=>p.i.key===selected);
    const html=`<span class="fm-cluster${has?' is-selected':''}" data-city="${city}"><b>${g.members.length}</b></span>`;
    const icon=L.divIcon({className:'fm-pin-wrap',html,iconSize:[38,38],iconAnchor:[19,19]});
    const latlng=m.unproject([g.x,g.y],zoom);
    const marker=L.marker(latlng,{icon,keyboard:true,title:g.members.length+' lugares próximos. Toquem para aproximar.'}).addTo(pins.current);
    marker.on('click',()=>{m.fitBounds(L.latLngBounds(g.members.map(p=>[p.i.place.lat,p.i.place.lng])),{paddingTopLeft:[40,pad.current.padTop+30],paddingBottomRight:[70,pad.current.padBottom+30],maxZoom:17});});
    continue;
   }
   const i=g.members[0].i,stay=i.type==='stay',isSel=i.key===selected,showNumber=numbered&&!!i.number;
   const inner=stay?iconHtml('stay')+(showNumber?`<em>${i.number}</em>`:''):showNumber?`<b>${i.number}</b>`:iconHtml(i.icon);
   const html=`<span class="fm-pin type-${i.type}${stay?' is-stay':''}${isSel?' is-selected':''}${showNumber&&!stay?' is-numbered':''}${showNumber&&i.number.length>2?' is-long':''}" data-city="${i.city}"><span class="fm-pin-body">${inner}</span></span>`;
   const size=stay?[46,54]:[38,46];
   const icon=L.divIcon({className:'fm-pin-wrap',html,iconSize:size,iconAnchor:[size[0]/2,size[1]-2]});
   const label=(showNumber?'Parada '+i.number+', ':'')+mapTypeMeta(i.type).label+': '+i.place.name;
   const marker=L.marker([i.place.lat,i.place.lng],{icon,keyboard:true,title:label,alt:i.place.name,riseOnHover:true,zIndexOffset:isSel?1000:stay?400:0}).addTo(pins.current);
   marker.on('click',()=>cb.current(i.key,'pin'));
  }
 },[ready,items,numbered,zoom,selected]);

 // Linha do trajeto do dia, na cor da cidade.
 useEffect(()=>{
  const L=(window as any).L;if(!ready||!L)return;
  line.current.clearLayers();
  const color=(el.current&&getComputedStyle(el.current).getPropertyValue('--city').trim())||'#2f5d50';
  // Trechos do dia: a pé pelas ruas (linha cheia), aproximado (tracejado), transporte (azul) e outros (cinza).
  if(legs?.length){
   for(const g of legs){if(g.coords.length<2)continue;
    const c=g.kind==='line'?(g.color||'#2f6fd6'):g.kind==='transit'?'#2f6fd6':g.kind==='other'?'#7a8691':color,solid=g.kind==='walk'||g.kind==='line';
    L.polyline(g.coords,{color:'#fff',weight:solid?9:8,opacity:.9,interactive:false}).addTo(line.current);
    L.polyline(g.coords,{color:c,weight:g.kind==='line'?6:g.kind==='walk'?5:3.5,dashArray:solid?undefined:g.kind==='transit'?'2,8':'8,7',lineCap:'round',opacity:1,interactive:false}).addTo(line.current);}
   return;
  }
  if(route.length<2)return;
  L.polyline(route,{color:'#fff',weight:8,opacity:.9,interactive:false}).addTo(line.current);
  L.polyline(route,{color,weight:3.5,dashArray:'8,7',opacity:1,interactive:false}).addTo(line.current);
 },[ready,route,routeCity,legs]);

 useEffect(()=>{
  const m=map.current;if(!ready||!m||!panTo)return;
  const i=items.find(x=>x.key===panTo.key)||(base?.key===panTo.key?base:null);if(!i)return;
  m.setView([i.place.lat,i.place.lng],Math.max(m.getZoom(),numbered?14:15),{animate:true});
 },[panTo]);

 function locate(){
  const m=map.current,L=(window as any).L;if(!m||!L)return;
  if(!('geolocation' in navigator)){setNote('Este navegador não informa a localização.');return;}
  setLocating(true);setNote('');
  navigator.geolocation.getCurrentPosition(pos=>{
   setLocating(false);
   const ll=[pos.coords.latitude,pos.coords.longitude];
   me.current?.remove();
   me.current=L.layerGroup([L.circle(ll,{radius:Math.min(pos.coords.accuracy,500),color:'#2f6fd6',weight:1,fillOpacity:.12,interactive:false}),L.circleMarker(ll,{radius:8,color:'#fff',weight:3,fillColor:'#2f6fd6',fillOpacity:1,interactive:false})]).addTo(m);
   m.setView(ll,Math.max(m.getZoom(),15),{animate:true});
  },()=>{setLocating(false);setNote('Não deu para achar onde vocês estão. Confiram se o navegador tem permissão de localização.');},{enableHighAccuracy:true,timeout:12000,maximumAge:60000});
 }

 return <div className="fm-map" data-city={routeCity||undefined}>
  <div ref={el} className="fm-canvas" aria-label="Mapa da viagem"/>
  {!ready&&!error&&<p className="fm-loading" role="status">Abrindo mapa…</p>}
  <div className="fm-controls" style={{top:padTop+12}}>
   <button aria-label="Aproximar" title="Aproximar" disabled={!ready} onClick={()=>map.current?.zoomIn()}><Plus size={18}/></button>
   <button aria-label="Afastar" title="Afastar" disabled={!ready} onClick={()=>map.current?.zoomOut()}><Minus size={18}/></button>
   <span className="fm-controls-gap"/>
   <button aria-label="Onde estou" title="Onde estou" disabled={!ready||locating} onClick={locate} className={locating?'is-busy':''}><LocateFixed size={18}/></button>
   <button aria-label="Centralizar no filtro" title="Centralizar no filtro" disabled={!ready||!items.length} onClick={fit}><Focus size={18}/></button>
   {base&&<button aria-label="Ver base da cidade" title="Ver base da cidade" disabled={!ready} onClick={()=>cb.current(base.key,'base')}><BedDouble size={18}/></button>}
  </div>
  {(error||note)&&<div className="fm-warning" role="status">{error||note}{!error&&<button className="text-button" onClick={()=>setNote('')}>Fechar</button>}{error&&ready&&<button className="text-button" onClick={()=>{setError('');bg.current?.reload();}}>Tentar de novo</button>}</div>}
 </div>;
}
