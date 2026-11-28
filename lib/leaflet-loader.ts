// Carrega o Leaflet que já está em public/vendor/leaflet (mesmos atributos usados por app/trip-map.tsx,
// então os dois mapas compartilham o mesmo arquivo carregado).
let loading:Promise<any>|null=null;
function styles(){
 return new Promise<void>((resolve,reject)=>{
  let link=document.querySelector<HTMLLinkElement>('link[data-trip-leaflet-css]');
  if(link?.sheet){resolve();return;}
  if(!link){link=document.createElement('link');link.rel='stylesheet';link.href='/vendor/leaflet/leaflet.css';link.dataset.tripLeafletCss='1';}
  link.addEventListener('load',()=>resolve(),{once:true});
  link.addEventListener('error',()=>{link!.remove();reject(Error('Map styles unavailable'));},{once:true});
  if(!link.isConnected)document.head.appendChild(link);
 });
}
function script(){
 return new Promise<any>((resolve,reject)=>{
  if((window as any).L){resolve((window as any).L);return;}
  let js=document.querySelector<HTMLScriptElement>('script[data-trip-leaflet]');
  if(!js){js=document.createElement('script');js.src='/vendor/leaflet/leaflet.js';js.integrity='sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=';js.crossOrigin='anonymous';js.dataset.tripLeaflet='1';document.head.appendChild(js);}
  js.addEventListener('load',()=>resolve((window as any).L),{once:true});
  js.addEventListener('error',()=>reject(Error('Map script unavailable')),{once:true});
 });
}
export function loadLeaflet(){
 if(!loading)loading=Promise.all([styles(),script()]).then(([,L])=>L).catch(e=>{loading=null;throw e;});
 return loading;
}
