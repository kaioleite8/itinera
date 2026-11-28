import{localMapBackground}from'./local-map-background';

// Fundo do mapa com detalhe de cidade (ruas com nome, prédios, parques, pontos conhecidos).
// Com internet: mapa padrão do OpenStreetMap (no tema escuro, as cores são invertidas por CSS: .fm-osm em trip.css).
// O OpenStreetMap exige saber de que site vem o pedido; mandamos só a origem (strict-origin), sem página nem filtros.
// Sem internet ou se esse mapa falhar: desenho próprio do app (public/street-maps), que funciona offline.
const TILES='https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTRIBUTION='© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>';

export function mapBase(L:any,map:any,onError:(message:string)=>void){
 let tiles:any=null,local:ReturnType<typeof localMapBackground>|null=null,errors=0,loaded=0,destroyed=false;
 const attribution=L.control.attribution({prefix:false,position:'bottomright'}).addTo(map);
 const useLocal=()=>{
  if(destroyed||local)return;
  if(tiles){map.removeLayer(tiles);tiles=null;}
  attribution.removeAttribution(ATTRIBUTION);
  local=localMapBackground(L,map,onError);
 };
 const useTiles=()=>{
  if(destroyed)return;
  errors=0;loaded=0;
  tiles=L.tileLayer(TILES,{maxZoom:19,referrerPolicy:'strict-origin',className:'fm-osm',keepBuffer:2});
  tiles.on('tileload',()=>{loaded++;});
  tiles.on('tileerror',()=>{errors++;if(errors>=6&&loaded===0)useLocal();});
  tiles.addTo(map);
  attribution.addAttribution(ATTRIBUTION);
 };
 if(navigator.onLine===false)useLocal();else useTiles();
 const offline=()=>useLocal();
 window.addEventListener('offline',offline);
 return{
  destroy(){destroyed=true;window.removeEventListener('offline',offline);local?.destroy();local=null;if(tiles){map.removeLayer(tiles);tiles=null;}},
  reload(){if(local)local.reload();else if(tiles)tiles.redraw();}
 };
}
