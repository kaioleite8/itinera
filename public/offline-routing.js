// Routes follow downloaded OSM node IDs. Crossing geometry alone never joins
// roads, bridges or tunnels; missing map coverage returns null, not a straight line.
const RAD=Math.PI/180,EARTH=6371008.8,CELL=.005;
const forbiddenHighways=new Set(['motorway','motorway_link','trunk','trunk_link','construction','proposed','raceway']);
const footAllowed=new Set(['yes','designated','official','permissive']);
const labels={steps:'Escadas',footway:'Caminho a pé',pedestrian:'Área de pedestres',path:'Caminho',track:'Caminho',cycleway:'Via compartilhada',service:'Via de acesso'};
const finitePoint=(lat,lng)=>Number.isFinite(lat)&&Number.isFinite(lng)&&Math.abs(lat)<=90&&Math.abs(lng)<=180;
export function walkingDistance(a,b){const x=(b[0]-a[0])*RAD,y=(b[1]-a[1])*RAD,h=Math.sin(x/2)**2+Math.cos(a[0]*RAD)*Math.cos(b[0]*RAD)*Math.sin(y/2)**2;return 2*EARTH*Math.atan2(Math.sqrt(Math.min(1,h)),Math.sqrt(Math.max(0,1-h)));}
function point(value){const lat=Array.isArray(value)?value[0]:value?.lat,lng=Array.isArray(value)?value[1]:value?.lng;return finitePoint(lat,lng)?[lat,lng]:null;}
const cell=(lat,lng)=>Math.floor(lat/CELL)+':'+Math.floor(lng/CELL);
export function buildGraph(pack){const nodes=new Map(),grid=new Map();let wayCount=0;
  for(const way of Array.isArray(pack?.ways)?pack.ways:[]){if(!way)continue;const highway=String(way.h||'').trim().toLowerCase(),access=String(way.a||'').trim().toLowerCase(),foot=String(way.f||'').trim().toLowerCase();if(!highway||forbiddenHighways.has(highway)||['no','private','use_sidepath'].includes(foot)||(['no','private'].includes(access)&&!footAllowed.has(foot))||!Array.isArray(way.nodes)||!Array.isArray(way.c)||way.nodes.length!==way.c.length)continue;
    let previous=null,connected=false;const name=typeof way.n==='string'&&way.n.trim()?way.n.trim():labels[highway]||'Rua sem nome';
    for(let index=0;index<way.nodes.length;index++){const raw=way.nodes[index],coordinate=way.c[index],id=(typeof raw==='number'&&Number.isSafeInteger(raw)||typeof raw==='string'&&/^\d+$/.test(raw))?String(raw):null;if(!id||!Array.isArray(coordinate)||!finitePoint(coordinate[1],coordinate[0])){previous=null;continue;}const coords=[coordinate[1],coordinate[0]];let node=nodes.get(id);if(node&&walkingDistance(node.coords,coords)>3){previous=null;continue;}if(!node){node={id,coords,edges:[]};nodes.set(id,node);}if(previous&&previous.id!==node.id){const distance=walkingDistance(previous.coords,node.coords);for(const[from,to]of[[previous,node],[node,previous]]){const existing=from.edges.find(edge=>edge.to===to.id);if(!existing)from.edges.push({to:to.id,distance,name,wayId:way.id});else if(existing.name==='Rua sem nome'&&name!=='Rua sem nome')existing.name=name;}connected=true;}previous=node;}
    if(connected)wayCount++;
  }
  for(const node of nodes.values()){if(!node.edges.length)continue;const key=cell(...node.coords);if(!grid.has(key))grid.set(key,[]);grid.get(key).push(node.id);}
  return{nodes,grid,cellSize:CELL,wayCount,nodeCount:nodes.size};
}
function nearest(graph,coords,maximum){const latSpan=maximum/110000,lngSpan=maximum/(110000*Math.max(.01,Math.cos(coords[0]*RAD))),minLat=Math.floor((coords[0]-latSpan)/CELL),maxLat=Math.floor((coords[0]+latSpan)/CELL),minLng=Math.floor((coords[1]-lngSpan)/CELL),maxLng=Math.floor((coords[1]+lngSpan)/CELL);let best=null,bestDistance=maximum;
  for(let lat=minLat;lat<=maxLat;lat++)for(let lng=minLng;lng<=maxLng;lng++)for(const id of graph.grid.get(lat+':'+lng)||[]){const node=graph.nodes.get(id),distance=walkingDistance(coords,node.coords);if(distance<=bestDistance){best=node;bestDistance=distance;}}
  return best?{node:best,distance:bestDistance}:null;
}
class MinHeap{constructor(){this.values=[];}push(item){const values=this.values;let index=values.length;values.push(item);while(index){const parent=(index-1)>>1;if(values[parent].score<=item.score)break;values[index]=values[parent];index=parent;}values[index]=item;}pop(){const values=this.values,first=values[0],last=values.pop();if(values.length){let index=0;while(true){let child=index*2+1;if(child>=values.length)break;if(child+1<values.length&&values[child+1].score<values[child].score)child++;if(values[child].score>=last.score)break;values[index]=values[child];index=child;}values[index]=last;}return first;}get size(){return this.values.length;}}
export function findWalkingRoute(graph,startLatLng,endLatLng,options={}){const startPoint=point(startLatLng),endPoint=point(endLatLng);if(!startPoint||!endPoint||!(graph?.nodes instanceof Map)||!(graph.grid instanceof Map))return null;const maximum=Math.min(350,Math.max(0,options.maxSnap??350)),cap=Math.min(100000,Math.max(1,options.maxIterations??100000)),start=nearest(graph,startPoint,maximum),end=nearest(graph,endPoint,maximum);if(!start||!end)return null;
  const startId=start.node.id,endId=end.node.id,cost=new Map([[startId,0]]),previous=new Map(),heap=new MinHeap();heap.push({id:startId,cost:0,score:walkingDistance(start.node.coords,end.node.coords)});let iterations=0;
  while(heap.size&&iterations++<cap){const current=heap.pop();if(current.cost!==cost.get(current.id))continue;if(current.id===endId){const ids=[endId],edges=[];let id=endId;while(id!==startId){const back=previous.get(id);if(!back)return null;edges.push(back.edge);id=back.from;ids.push(id);}ids.reverse();edges.reverse();const steps=[];for(const edge of edges){const last=steps.at(-1);if(last?.name===edge.name)last.distance+=edge.distance;else steps.push({name:edge.name,distance:edge.distance});}return{coords:ids.map(id=>[...graph.nodes.get(id).coords]),distance:current.cost,steps,approximate:true,snap:{startMetres:start.distance,endMetres:end.distance}};}
    for(const edge of graph.nodes.get(current.id).edges){const nextCost=current.cost+edge.distance;if(nextCost>=(cost.get(edge.to)??Infinity))continue;cost.set(edge.to,nextCost);previous.set(edge.to,{from:current.id,edge});heap.push({id:edge.to,cost:nextCost,score:nextCost+walkingDistance(graph.nodes.get(edge.to).coords,end.node.coords)});}
  }
  return null;
}
