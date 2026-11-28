import assert from'node:assert/strict';
import{dayPointLabels,locatedPlaces,walkingMapLinks,placeKind}from'../lib/map-tools.ts';
const p=i=>({id:'p'+i,name:'Lugar '+i,address:'Rua Augusta '+i+', Lisboa, Portugal',city:'lisbon',lat:38.71+i/1000,lng:-9.137,category:'museum'});
const points=Array.from({length:13},(_,i)=>p(i));
const links=walkingMapLinks(points);assert.equal(links.length,3);let expected=0;
for(const link of links){const u=new URL(link.url);assert.equal(u.searchParams.get('origin'),points[expected].address);assert.equal(u.searchParams.get('travelmode'),'walking');const waypoints=(u.searchParams.get('waypoints')||'').split('|').filter(Boolean);assert.ok(waypoints.length<=3);expected+=waypoints.length+1;assert.equal(u.searchParams.get('destination'),points[expected].address);assert.ok(link.url.length<=2048);}
assert.equal(expected,12);assert.deepEqual(walkingMapLinks([]),[]);assert.deepEqual(walkingMapLinks([p(1)]),[]);
assert.deepEqual(dayPointLabels([{placeId:'a'},{placeId:''},{placeId:'b'},{placeId:'a'}]),{a:'1/3',b:'2'});
assert.equal(locatedPlaces([p(1),p(1),{...p(2),lat:null},{...p(3),lng:Infinity}]).length,1);assert.equal(placeKind('unknown'),'attraction');
console.log(JSON.stringify({mobileWaypointLimit:true,connectedRouteParts:true,urlLengthChecked:true,repeatedStopNumbers:true,missingPinsExcluded:true}));
