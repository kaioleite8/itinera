import { buildGraph, findWalkingRoute } from './offline-routing.js';
import { buildMapGeometry, visibleMapLayers, streetAt, mapStyles } from './offline-map-geometry.js';
const CACHE='itinera-street-maps-v1', CATALOG='/street-maps/catalog.json';
let library, catalogMemory;
const packs=new Map(), graphs=new Map(), active=new WeakMap(), positions=new Map();
function remember(cache,id,value){cache.clear();cache.set(id,value);return value;}
function releaseMap(container){const map=active.get(container);active.delete(container);map?.remove();}
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const travelNames={transit:'transporte público',bus:'ônibus',train:'trem',tram:'tram',metro:'metrô',funicular:'funicular',taxi:'táxi',driving:'carro',flight:'voo'};
async function catalog(){
  if(catalogMemory)return catalogMemory;
  const cache=await caches.open(CACHE);
  let response;
  try{response=await fetch(CATALOG,{cache:'no-cache',signal:AbortSignal.timeout(15000)});if(!response.ok)throw Error();await cache.put(CATALOG,response.clone());}
  catch{response=await cache.match(CATALOG);}
  if(!response)throw Error('Conectem-se uma vez para conferir os mapas disponíveis.');
  const value=await response.json();
  if(!value.regions||!value.version)throw Error('A lista de mapas está indisponível.');
  catalogMemory=value;return value;
}
export async function listMaps(){const c=await catalog(),cache=await caches.open(CACHE);return Promise.all(Object.entries(c.regions).map(async([id,p])=>({...p,id,downloaded:!!await cache.match(p.url)})));}
export async function downloadMap(id){
  const c=await catalog(),region=c.regions[id];if(!region)throw Error('Mapa não encontrado.');
  const response=await fetch(region.url,{signal:AbortSignal.timeout(120000)});if(!response.ok)throw Error('Não foi possível baixar este mapa. Tentem novamente.');
  const bytes=await response.arrayBuffer();
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  if(hash!==region.sha256||bytes.byteLength!==region.sizeBytes)throw Error('O mapa veio incompleto. Tentem baixar novamente.');
  const value=JSON.parse(new TextDecoder().decode(bytes));if(value.id!==id||!value.ways?.length)throw Error('O mapa veio incompleto.');
  const cache=await caches.open(CACHE);await cache.put(region.url,new Response(bytes,{headers:{'Content-Type':'application/json','X-Itinera-Map-Version':c.version}}));
  packs.delete(id);graphs.delete(id);return region;
}
export async function removeMap(id){const c=await catalog();if(!c.regions[id])return;await(await caches.open(CACHE)).delete(c.regions[id].url);packs.delete(id);graphs.delete(id);}
async function savedPack(id){if(packs.has(id))return packs.get(id);const c=await catalog(),p=c.regions[id];if(!p)return null;const r=await(await caches.open(CACHE)).match(p.url);if(!r)return null;const value=await r.json();graphs.clear();return remember(packs,id,value);}
async function savedGraph(id){const pack=await savedPack(id);if(!pack)return null;let graph=graphs.get(id);if(!graph)graph=remember(graphs,id,buildGraph(pack));return{pack,graph};}
const WALK_SPEED=70; // metros por minuto, ritmo de passeio
const genericNames=new Set(['Rua sem nome','Escadas','Caminho a pé','Área de pedestres','Caminho','Via compartilhada','Via de acesso']);
const streetList=steps=>(steps||[]).filter(s=>s.name&&!genericNames.has(s.name)&&s.distance>=60).map(s=>s.name).filter((n,i,all)=>i===0||all[i-1]!==n).slice(0,12);
/** Caminhada pelas ruas baixadas, para o app principal quando falta internet. */
export async function routeBetween(id,from,to){
  const saved=await savedGraph(id);if(!saved)return null;
  const result=findWalkingRoute(saved.graph,from,to);if(!result)return null;
  return{coords:result.coords,distance:result.distance,duration:Math.round(result.distance/WALK_SPEED*60),streets:streetList(result.steps)};
}
// Trajetos que o app salvou com internet (Transitous): mesmas chaves de lib/walk-routes.ts e lib/transit-plan.ts.
const legKey=(a,b)=>a.lat.toFixed(5)+','+a.lng.toFixed(5)+';'+b.lat.toFixed(5)+','+b.lng.toFixed(5);
function savedWalk(a,b){try{const v=JSON.parse(localStorage.getItem('itinera-walk-v2:'+legKey(a,b))||'null');return Array.isArray(v?.coords)&&v.coords.length>1&&typeof v.distance==='number'?v:null;}catch{return null;}}
function savedTransit(a,b){try{const prefix='itinera-transit-v1:'+legKey(a,b)+'@';for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(!k?.startsWith(prefix))continue;const v=JSON.parse(localStorage.getItem(k)||'null');if(Array.isArray(v?.steps)&&v.steps.length)return v;}}catch{}return null;}
const hhmm=(iso,zone)=>{const d=new Date(iso);return Number.isFinite(d.getTime())?d.toLocaleTimeString('pt-BR',{timeZone:zone,hour:'2-digit',minute:'2-digit'}):'';};
const modeNames={BUS:'Ônibus',TRAM:'Bonde',SUBWAY:'Metrô',METRO:'Metrô',RAIL:'Trem',REGIONAL_RAIL:'Trem regional',REGIONAL_FAST_RAIL:'Trem regional',SUBURBAN:'Trem suburbano',COACH:'Ônibus rodoviário',FERRY:'Barco',FUNICULAR:'Funicular',CABLE_CAR:'Bondinho',AERIAL_LIFT:'Teleférico'};
function transitHtml(plan,zone){
  steps=plan.steps.map(s=>s.walk?`A pé ${esc(s.minutes)} min até ${esc(s.to)}`:`<b>${esc(s.line||modeNames[s.mode]||'Linha')}</b> ${esc(modeNames[s.mode]||'Transporte')}: ${esc(s.from)} → ${esc(s.to)}${s.headsign?`, sentido ${esc(s.headsign)}`:''}, sai ${esc(hhmm(s.start,zone))}`);
  return `<small class="offline-transit">${esc(plan.minutes)} min de transporte público${plan.reference?' (horário de referência, conferir no dia)':''}: ${steps.join(' · ')}. Horários: Transitous.</small>`;
}
function leaflet(){
  if(window.L)return Promise.resolve(window.L);
  if(library)return library;
  library=new Promise((resolve,reject)=>{
    if(!document.querySelector('link[data-offline-leaflet]')){const l=document.createElement('link');l.rel='stylesheet';l.href='/vendor/leaflet/leaflet.css';l.dataset.offlineLeaflet='1';document.head.append(l);}
    const s=document.createElement('script');s.src='/vendor/leaflet/leaflet.js';s.onload=()=>resolve(window.L);s.onerror=()=>{library=null;reject(Error('Preparem novamente o app offline para carregar a biblioteca do mapa.'));};document.head.append(s);
  });return library;
}
function styles(){if(document.querySelector('link[data-offline-map-style]'))return;const l=document.createElement('link');l.rel='stylesheet';l.href='/offline-map.css';l.dataset.offlineMapStyle='1';document.head.append(l);}
const valid=p=>p&&Number.isFinite(p.lat)&&Number.isFinite(p.lng);
const inside=(p,b)=>p.lat>=b[0]&&p.lat<=b[2]&&p.lng>=b[1]&&p.lng<=b[3];
const emoji=p=>p.category==='hotel'?'⌂':p.category==='station'?'↔':p.category==='restaurant'?'♨':p.category==='museum'?'▣':'●';
export async function renderOfflineMap({container,state,day,scenario}){
  if(!container||!day||!container.isConnected)return;
  releaseMap(container);styles();
  const token={};container._itineraRender=token;
  container.innerHTML='<p class="hint" role="status">Conferindo mapa salvo…</p>';
  try{
    const c=await catalog(),region=c.regions[day.city];
    if(!region){container.innerHTML='<p>Não há um mapa de ruas para esta etapa. Os endereços continuam no roteiro.</p>';return;}
    const pack=await savedPack(day.city);if(container._itineraRender!==token)return;
    container.innerHTML=`<div class="offline-map-heading"><div><h2>Mapa de ${esc(region.name)}</h2><p class="hint">${pack?'Ruas salvas neste aparelho · aproximem e arrastem livremente.':`Área do roteiro · ${(region.sizeBytes/1048576).toLocaleString('pt-BR',{maximumFractionDigits:1})} MB para baixar.`}</p></div><button data-map-download>${pack?'Atualizar mapa':'Baixar mapa da cidade'}</button></div><div data-map-message role="status"></div>${pack?'<div class="offline-map-canvas" tabindex="0" aria-label="Mapa interativo salvo da cidade"></div><div class="offline-map-controls"><button data-map-fit>Ver paradas do dia</button><button data-map-location>Minha posição</button><button data-map-route>Traçar caminhada</button></div><div data-map-details></div><p class="hint">© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a> · ODbL 1.0 · mapa salvo em '+esc(c.version)+'. Cobre a área baixada; não inclui trânsito nem horários ao vivo.</p>':'<p>Depois do download, este mapa abre sem internet. O aeroporto de Fiumicino fica fora do recorte de Roma.</p>'}`;
    const message=container.querySelector('[data-map-message]');
    container.querySelector('[data-map-download]').onclick=async event=>{const button=event.currentTarget;button.disabled=true;message.textContent='Baixando mapa… mantenham esta tela aberta.';try{await downloadMap(day.city);await renderOfflineMap({container,state,day,scenario});}catch(error){message.textContent=error.message;button.disabled=false;}};
    if(!pack)return;
    const L=await leaflet();if(!container.isConnected||container._itineraRender!==token)return;
    const canvas=container.querySelector('.offline-map-canvas');
    const map=L.map(canvas,{preferCanvas:true,scrollWheelZoom:true,zoomControl:true,attributionControl:false,minZoom:11,maxZoom:20});active.set(container,map);
    map.setMaxBounds([[pack.bbox[0]-.008,pack.bbox[1]-.008],[pack.bbox[2]+.008,pack.bbox[3]+.008]]);
    L.control.scale({imperial:false}).addTo(map);
    const renderer=L.canvas({padding:.15});
    const geometry=buildMapGeometry(pack),baseLayer=L.layerGroup().addTo(map);let drawing=0,streetTooltip=null;
    const redraw=()=>{drawing=0;if(container._itineraRender!==token)return;const b=map.getBounds().pad(.15);baseLayer.clearLayers();for(const group of visibleMapLayers(geometry,[b.getSouth(),b.getWest(),b.getNorth(),b.getEast()])){const options={...mapStyles[group.style],renderer,interactive:false,smoothFactor:1};(group.polygon?L.polygon(group.coordinates,options):L.polyline(group.coordinates,options)).addTo(baseLayer);}};
    const scheduleDraw=()=>{if(!drawing)drawing=requestAnimationFrame(redraw);};
    map.on('moveend zoomend',scheduleDraw);
    map.on('click',event=>{if(streetTooltip){streetTooltip.remove();streetTooltip=null;}const edge=map.containerPointToLatLng([event.containerPoint.x+12,event.containerPoint.y]);const distance=Math.min(80,Math.max(6,map.distance(event.latlng,edge)));const street=streetAt(geometry,[event.latlng.lat,event.latlng.lng],distance);if(street)streetTooltip=L.tooltip({direction:'top'}).setLatLng(event.latlng).setContent(esc(street.name)).addTo(map);});
    map.on('unload',()=>{if(drawing)cancelAnimationFrame(drawing);});
    let number=0;
    const points=day.stops.map((stop,index)=>({stop,index,number:stop.placeId?++number:0,p:state.places[stop.placeId]})).filter(x=>valid(x.p)&&inside(x.p,pack.bbox));
    const hotel=state.places[state.cities[day.city]?.hotelId], bounds=[];
    const details=container.querySelector('[data-map-details]');
    const addPoint=(p,text,label,stop)=>{bounds.push([p.lat,p.lng]);const marker=L.marker([p.lat,p.lng],{icon:L.divIcon({className:'offline-place-marker',html:`<span>${esc(text)}</span>`,iconSize:[34,34],iconAnchor:[17,17]}),title:label,keyboard:true}).addTo(map);marker.on('click',()=>{details.innerHTML=`<article><small>${esc(label)}</small><h3>${esc(p.name)}</h3><p>${esc(p.address)}</p>${stop?`<p>${esc(stop.time||'Horário livre')} · ${esc(stop.duration)} min de visita${stop.travelMin?` · trajeto previsto ${esc(stop.travelMin)} min`:''}</p>`:''}</article>`;});};
    if(valid(hotel)&&inside(hotel,pack.bbox))addPoint(hotel,'⌂','Hospedagem');
    points.forEach(x=>addPoint(x.p,String(x.number),`Parada ${x.number} · ${emoji(x.p)}`,x.stop));
    const fit=()=>bounds.length?map.fitBounds(bounds,{padding:[35,35],maxZoom:16}):map.fitBounds([[pack.bbox[0],pack.bbox[1]],[pack.bbox[2],pack.bbox[3]]]);
    const context=day.id, remembered=positions.get(context);if(remembered)map.setView(remembered.center,remembered.zoom);else fit();
    if(drawing)cancelAnimationFrame(drawing);redraw();
    map.on('moveend',()=>positions.set(context,{center:map.getCenter(),zoom:map.getZoom()}));
    container.querySelector('[data-map-fit]').onclick=fit;
    container.querySelector('[data-map-location]').onclick=()=>{if(!navigator.geolocation){message.textContent='Localização indisponível neste aparelho.';return;}message.textContent='Buscando posição do aparelho…';navigator.geolocation.getCurrentPosition(pos=>{if(container._itineraRender!==token||!container.isConnected)return;const p={lat:pos.coords.latitude,lng:pos.coords.longitude};if(!inside(p,pack.bbox)){message.textContent='A posição atual fica fora da área baixada.';return;}L.circleMarker([p.lat,p.lng],{color:'#317eaa',radius:8,weight:3,fillOpacity:.8}).addTo(map).bindTooltip('Vocês estão aqui');map.setView([p.lat,p.lng],17);message.textContent=`Localização do aparelho · precisão aproximada ${Math.round(pos.coords.accuracy)} m.`;},()=>{if(container._itineraRender===token)message.textContent='Não foi possível obter a posição. Os pontos da viagem continuam disponíveis.';},{enableHighAccuracy:true,timeout:15000,maximumAge:60000});};
    const routeLayer=L.layerGroup().addTo(map);
    container.querySelector('[data-map-route]').onclick=async event=>{
      const button=event.currentTarget;button.disabled=true;message.textContent='Calculando caminhos com as ruas salvas…';
      await new Promise(resolve=>setTimeout(resolve,30));
      try{
        if(container._itineraRender!==token||!container.isConnected)return;
        routeLayer.clearLayers();let graph=graphs.get(day.city);if(!graph){graph=remember(graphs,day.city,buildGraph(pack));}
        const route=valid(hotel)&&inside(hotel,pack.bbox)?[{p:hotel,index:-1,number:0},...points]:points;const legs=[],walkingCoords=[];
        for(let i=1;i<route.length;i++){
          const a=route[i-1],b=route[i];if(a.p.id===b.p.id)continue;
          const zone=state.settings?.timeZone||Intl.DateTimeFormat().resolvedOptions().timeZone,title=`${a.index<0?'Hospedagem':`Parada ${a.number}`} → ${b.number}`,plan=savedTransit(a.p,b.p);
          if(b.stop?.travelMode&&b.stop.travelMode!=='walking'){
            const lines=plan?.steps?.filter(s=>Array.isArray(s.coords)&&s.coords.length>1)||[];
            if(lines.length)for(const s of lines)L.polyline(s.coords,s.walk?{color:'#2d6689',weight:5,opacity:.9}:{color:s.color||'#2f6fd6',weight:6,opacity:.95}).addTo(routeLayer);
            else L.polyline([[a.p.lat,a.p.lng],[b.p.lat,b.p.lng]],{color:'#ac875f',dashArray:'8 7',weight:3}).addTo(routeLayer);
            for(const s of lines)walkingCoords.push(...s.coords);
            legs.push(`<li><strong>${title}</strong>: ${esc(travelNames[b.stop.travelMode]||b.stop.travelMode)} do roteiro.${plan?transitHtml(plan,zone):'<small>Linhas não salvas: com internet, toquem em "Ver linhas" no mapa do app para guardar.</small>'}</li>`);continue;}
          // Preferência: caminhada salva com internet (Transitous); senão, calcula nas ruas baixadas.
          const online=savedWalk(a.p,b.p),local=online?null:findWalkingRoute(graph,[a.p.lat,a.p.lng],[b.p.lat,b.p.lng]);
          const result=online?{coords:online.coords,distance:online.distance,minutes:Math.max(1,Math.round(online.duration/60)),streets:Array.isArray(online.streets)?online.streets:[]}:local?{coords:local.coords,distance:local.distance,minutes:Math.max(1,Math.round(local.distance/WALK_SPEED)),streets:streetList(local.steps)}:null;
          if(!result){legs.push(`<li>Até a parada ${b.number}: não foi encontrado um caminho conectado na área salva. Confiram o endereço.</li>`);continue;}
          L.polyline(result.coords,{color:'#2d6689',weight:6,opacity:.95}).addTo(routeLayer);
          walkingCoords.push(...result.coords);
          legs.push(`<li><strong>${title}</strong>: ${(result.distance/1000).toLocaleString('pt-BR',{maximumFractionDigits:2})} km · cerca de ${result.minutes} min a pé${online?'':' (estimado com as ruas salvas)'}.${result.streets.length?`<small>Pelas ruas: ${result.streets.map(esc).join(' → ')}</small>`:''}${plan&&result.minutes>25?transitHtml(plan,zone):''}</li>`);
        }
        if(walkingCoords.length>1)map.fitBounds(L.latLngBounds(walkingCoords),{padding:[28,28],maxZoom:17});
        message.textContent='Caminhos estimados com dados salvos; confiram acessos e placas locais.';details.innerHTML=`<article><h3>Caminhada entre as paradas</h3><ol class="offline-route-legs">${legs.join('')||'<li>Adicionem ao menos duas paradas com marcador nesta cidade.</li>'}</ol><p class="hint">Linha azul: caminho a pé. Linhas coloridas: ônibus, bonde ou metrô salvos com internet. Tracejado: transporte sem linhas salvas. Tempos não incluem visita nem espera.</p></article>`;
      }catch(error){message.textContent=error.message||'Não foi possível calcular a caminhada.';}finally{button.disabled=false;}
    };
    const observer=new ResizeObserver(()=>map.invalidateSize({pan:false}));observer.observe(canvas);map.on('unload',()=>observer.disconnect());
    return()=>{container._itineraRender=null;releaseMap(container);};
  }catch(error){if(container._itineraRender===token){releaseMap(container);container.innerHTML=`<p role="status">${esc(error.message)}</p>`;}}
}
if(typeof window!=='undefined')window.ItineraOfflineMap={render:renderOfflineMap,list:listMaps,download:downloadMap,remove:removeMap,route:routeBetween};
