import {buildMapGeometry,visibleMapLayers,streetAt,mapStyles} from '../public/offline-map-geometry.js';

type Region={name:string;url:string;bbox:number[]};
type Catalog={regions:Record<string,Region>};
const CACHE='itinera-street-maps-v1';
let catalogPromise:Promise<Catalog>|null=null,worldPromise:Promise<any>|null=null;
const geometries=new Map<string,any>(),pending=new Map<string,Promise<any>>();
export const intersectsMapArea=(a:number[],b:number[])=>a[0]<=b[2]&&a[2]>=b[0]&&a[1]<=b[3]&&a[3]>=b[1];
async function cached(path:string){
 try{if(typeof caches!=='undefined')return await(await caches.open(CACHE)).match(path);}catch{}
 return undefined;
}
async function catalog():Promise<Catalog>{
 if(!catalogPromise)catalogPromise=(async()=>{
  const saved=await cached('/street-maps/catalog.json');
  const r=saved||await fetch('/street-maps/catalog.json',{signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw Error('Não foi possível abrir a lista de mapas.');
  const value=await r.json() as Catalog;
  if(!value?.regions||typeof value.regions!=='object')throw Error('Lista de mapas incompleta.');
  for(const[id,p]of Object.entries(value.regions))if(!/^[a-z_]+$/.test(id)||p.url!==`/street-maps/${id}.json`||!Array.isArray(p.bbox)||p.bbox.length!==4||!p.bbox.every(Number.isFinite))throw Error('Região de mapa inválida.');
  return value;
 })().catch(error=>{catalogPromise=null;throw error;});
 return catalogPromise;
}
async function world(){
 if(!worldPromise)worldPromise=fetch('/map-world.json',{signal:AbortSignal.timeout(15000)}).then(async r=>{if(!r.ok)throw Error();const value=await r.json() as {type:string;features:any[]};if(value.type!=='FeatureCollection'||!Array.isArray(value.features))throw Error();return value;}).catch(error=>{worldPromise=null;throw error;});
 return worldPromise;
}
export async function localMapGeometry(id:string,region:Region){
 if(geometries.has(id)){const value=geometries.get(id);geometries.delete(id);geometries.set(id,value);return value;}
 if(pending.has(id))return pending.get(id)!;
 const promise=(async()=>{
  const saved=await cached(region.url),r=saved||await fetch(region.url,{signal:AbortSignal.timeout(25000)});
  if(!r.ok)throw Error('Não foi possível carregar as ruas desta cidade.');
  const pack=await r.json() as {id:string;ways:any[];bbox:number[]};
  if(pack.id!==id||!Array.isArray(pack.ways)||!pack.ways.length||pack.ways.length>100000||!Array.isArray(pack.bbox)||pack.bbox.length!==4||!pack.bbox.every(Number.isFinite))throw Error('Mapa de ruas incompleto.');
  const geometry=buildMapGeometry(pack);geometries.set(id,geometry);
  while(geometries.size>2)geometries.delete(geometries.keys().next().value!);
  return geometry;
 })();
 pending.set(id,promise);
 try{return await promise;}finally{pending.delete(id);}
}

/** Draw same-origin vector data. No third-party tile server or paid map API. */
export function localMapBackground(L:any,map:any,onError:(message:string)=>void){
 const pane=map.createPane('itineraLocalBase');pane.style.zIndex='200';pane.style.pointerEvents='none';pane.dataset.itineraMapBase='1';
 const renderer=L.canvas({pane:'itineraLocalBase',padding:.15});
 const countries=L.layerGroup().addTo(map),streets=L.layerGroup().addTo(map),labels=L.layerGroup().addTo(map);
 let active=true,sequence=0,frame=0,current:any[]=[],tooltip:any=null;
 const bounds=()=>{const b=map.getBounds().pad(.12);return[b.getSouth(),b.getWest(),b.getNorth(),b.getEast()];};
 const draw=async()=>{
  frame=0;const turn=++sequence;if(!active)return;
  try{
   const c=await catalog();if(!active||turn!==sequence)return;
   const view=bounds(),zoom=map.getZoom();
   labels.clearLayers();if(zoom<13)for(const region of Object.values(c.regions).filter(p=>intersectsMapArea(p.bbox,view))){
    const name=document.createElement('span');name.textContent=region.name;
    L.circleMarker([(region.bbox[0]+region.bbox[2])/2,(region.bbox[1]+region.bbox[3])/2],{pane:'itineraLocalBase',radius:2,color:'#52748c',weight:1,interactive:false}).bindTooltip(name,{permanent:true,direction:'top',className:'place-map-tooltip'}).addTo(labels);
   }
   const regions=zoom>=11?Object.entries(c.regions).filter(([,p])=>intersectsMapArea(p.bbox,view)).slice(0,2):[];
   if(!regions.length){streets.clearLayers();current=[];return;}
   const loaded=await Promise.allSettled(regions.map(([id,p])=>localMapGeometry(id,p)));
   if(!active||turn!==sequence)return;
   streets.clearLayers();current=loaded.filter((r):r is PromiseFulfilledResult<any>=>r.status==='fulfilled').map(r=>r.value);
   for(const geometry of current)for(const group of visibleMapLayers(geometry,view)){
    const style=(mapStyles as Record<string,any>)[group.style];
    const options={...style,renderer,pane:'itineraLocalBase',interactive:false,smoothFactor:1};
    (group.polygon?L.polygon(group.coordinates,options):L.polyline(group.coordinates,options)).addTo(streets);
   }
   if(loaded.some(r=>r.status==='rejected'))onError('As ruas desta área não carregaram. Os marcadores e o Google Maps continuam disponíveis; tentem recarregar o mapa.');
   else onError('');
  }catch{if(active&&turn===sequence)onError('Não foi possível carregar as ruas. Os pontos e endereços continuam disponíveis.');}
 };
 const redraw=()=>{if(active&&!frame)frame=requestAnimationFrame(draw);};
 const showStreet=(event:any)=>{
  tooltip?.remove();tooltip=null;if(!current.length)return;
  const edge=map.containerPointToLatLng([event.containerPoint.x+12,event.containerPoint.y]);
  const distance=Math.min(80,Math.max(6,map.distance(event.latlng,edge)));
  const found=current.map(g=>streetAt(g,[event.latlng.lat,event.latlng.lng],distance)).filter((v):v is NonNullable<typeof v>=>v!==null).sort((a,b)=>a.distance-b.distance)[0];
  if(found){const text=document.createElement('span');text.textContent=found.name;tooltip=L.tooltip({direction:'top'}).setLatLng(event.latlng).setContent(text).addTo(map);}
 };
 const loadWorld=()=>world().then(value=>{if(!active||countries.getLayers().length)return;L.geoJSON(value,{renderer,pane:'itineraLocalBase',interactive:false,style:{color:'#c1c7c8',weight:1,fillColor:'#f4f1e9',fillOpacity:1}}).addTo(countries).bringToBack();}).catch(()=>{if(active)onError('O fundo de países não carregou. Aproximem uma cidade para consultar as ruas.');});
 loadWorld();
 map.attributionControl?.addAttribution('<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a> · ODbL · <a href="https://www.naturalearthdata.com/about/terms-of-use/">Natural Earth</a>');
 map.on('moveend zoomend',redraw);map.on('click',showStreet);redraw();
 return{
  reload(){loadWorld();redraw();},
  destroy(){active=false;sequence++;if(frame)cancelAnimationFrame(frame);map.off('moveend zoomend',redraw);map.off('click',showStreet);tooltip?.remove();countries.remove();streets.remove();labels.remove();},
 };
}
