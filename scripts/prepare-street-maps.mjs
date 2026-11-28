import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const root = new URL('../public/street-maps/', import.meta.url);
// Regiões em data/street-map-regions.json: { "id": { "name": "Nome", "bbox": [sul, oeste, norte, leste] } }.
const regions = JSON.parse(await readFile(new URL('../data/street-map-regions.json', import.meta.url), 'utf8'));
const catalog = { version: new Date().toISOString().slice(0,10), attribution: '© OpenStreetMap contributors · ODbL 1.0', license: 'https://www.openstreetmap.org/copyright', regions: {} };
await mkdir(root, {recursive:true});
for(const [id, region] of Object.entries(regions)) {
  const file = new URL(id+'.json', root);
  let pack;
  try { pack = JSON.parse(await readFile(file,'utf8')); }
  catch {
    const query = `[out:json][timeout:60];(way[highway][highway!~"^(construction|proposed)$"](${region.bbox.join(',')});way[waterway](${region.bbox.join(',')});way[leisure=park](${region.bbox.join(',')});way[natural=water](${region.bbox.join(',')}););out body geom;`;
    let osm;
    for (let attempt=0;attempt<3;attempt++) {
      try {
        const response = await fetch(attempt===1?'https://overpass.kumi.systems/api/interpreter':'https://overpass-api.de/api/interpreter', {method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded','User-Agent':'Itinera/1.0 (+https://github.com/kaioleite8/itinera)'},body:new URLSearchParams({data:query}),signal:AbortSignal.timeout(90000)});
        if(!response.ok)throw Error(`${id}: Overpass ${response.status}`);
        osm=await response.json();break;
      } catch(error) { if(attempt===2)throw error;console.log(`${id}: nova tentativa após resposta indisponível`);await new Promise(resolve=>setTimeout(resolve,10000)); }
    }
    if(osm.remark)throw Error(`${id}: ${osm.remark}`);
    const ways = osm.elements.filter(w=>w.type==='way'&&w.geometry?.length>1).map(w=>({id:w.id,n:w.tags?.name||'',h:w.tags?.highway||'',a:w.tags?.access||'',f:w.tags?.foot||'',k:w.tags?.waterway||w.tags?.natural==='water'?'water':w.tags?.leisure==='park'?'park':'road',nodes:w.nodes,c:w.geometry.map(p=>[+p.lon.toFixed(6),+p.lat.toFixed(6)])}));
    if(ways.length<20)throw Error(`${id}: mapa incompleto`);
    pack={id,...region,version:catalog.version,source:'https://www.openstreetmap.org',license:'ODbL-1.0',attribution:catalog.attribution,osmTimestamp:osm.osm3s?.timestamp_osm_base,ways};
    await writeFile(file,JSON.stringify(pack));
  }
  const bytes=await readFile(file);
  catalog.regions[id]={name:region.name,bbox:region.bbox,url:`/street-maps/${id}.json`,sizeBytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),ways:pack.ways.length,updatedAt:pack.osmTimestamp};
  console.log(JSON.stringify({id,ways:pack.ways.length,sizeBytes:bytes.length}));
  await writeFile(new URL('catalog.json',root),JSON.stringify(catalog));
}
