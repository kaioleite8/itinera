import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { seed } from '../lib/seed-data.ts';
import { buildGraph, findWalkingRoute, walkingDistance } from '../public/offline-routing.js';
import { buildMapGeometry, visibleMapLayers, streetAt } from '../public/offline-map-geometry.js';

const base = new URL('../public/street-maps/', import.meta.url);
const catalog = JSON.parse(readFileSync(new URL('catalog.json', base), 'utf8'));
assert.deepEqual(Object.keys(catalog.regions).sort(), ['lisbon','porto']);
const targets = { lisbon:'lis_castelo', porto:'opo_clerigos' };
const report = [];
function route(graph, from, to, minimum, maximum, label) {
  const found = findWalkingRoute(graph, from, to);
  assert(found, `No connected walking path: ${label}`);
  assert(found.distance >= minimum && found.distance <= maximum, `Implausible distance ${found.distance}: ${label}`);
  assert(found.snap.startMetres <= 100 && found.snap.endMetres <= 100, `Imprecise road access: ${label}`);
  const pathDistance = found.coords.slice(1).reduce((sum, point, index) => sum + walkingDistance(found.coords[index], point), 0);
  assert(Math.abs(pathDistance - found.distance) < .01, `Distance must follow the actual geometry: ${label}`);
  assert(found.steps.every(step => typeof step.name === 'string' && Number.isFinite(step.distance)), `Invalid directions: ${label}`);
  return found;
}
for (const [id, entry] of Object.entries(catalog.regions)) {
  const bytes = readFileSync(new URL(`${id}.json`, base));
  assert.equal(bytes.length, entry.sizeBytes, `Invalid size: ${id}`);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), entry.sha256, `Invalid SHA-256: ${id}`);
  assert(bytes.length < 25 * 1048576, `Static asset exceeds the hosting limit: ${id}`);
  const pack = JSON.parse(bytes);
  assert.equal(pack.id, id); assert.equal(pack.version, catalog.version); assert.equal(pack.license, 'ODbL-1.0');
  assert.deepEqual(pack.bbox, entry.bbox); assert.equal(pack.ways.length, entry.ways);
  for (const way of pack.ways) {
    assert.equal(way.c.length, way.nodes.length, `Missing topology: ${id}/${way.id}`);
    assert(way.c.every(point => point.length === 2 && point.every(Number.isFinite)), `Invalid coordinates: ${id}/${way.id}`);
  }
  const before = performance.now(), graph = buildGraph(pack), graphMs = Math.round(performance.now() - before);
  assert(graph.nodeCount > 1000 && graph.wayCount > 500, `Empty walking network: ${id}`);
  const hotel = seed.places[seed.cities[id].hotelId];
  let destination = seed.places[targets[id]];
  const main = route(graph, hotel, destination, 100, 5500, `${id}: hotel to city point`);
  if (id === 'lisbon') {
    route(graph, seed.places.lis_jeronimos, seed.places.lis_belem, 500, 2500, 'Lisboa: Jerónimos to Belém');
    const airport = seed.places.lis_airport;
    assert(airport.lat > pack.bbox[2], 'Airport must stay outside the example area');
    assert.equal(findWalkingRoute(graph, hotel, airport), null, 'Never invent a route outside the downloaded area');
  }
  if (id === 'porto') route(graph, seed.places.opo_ribeira, seed.places.opo_bolhao, 600, 2500, 'Porto: Ribeira to Bolhão');
  const geometry = buildMapGeometry(pack), layers = visibleMapLayers(geometry, pack.bbox);
  assert(layers.length <= 6, `Canvas should not create one Leaflet layer per way: ${id}`);
  assert.equal(layers.reduce((total, layer) => total + layer.ways, 0), geometry.features.length, `Grouping omitted visible roads: ${id}`);
  assert.equal(visibleMapLayers(geometry, [0,0,1,1]).length, 0, 'Outside the pack no geometry is rendered');
  const closeView = visibleMapLayers(geometry, [hotel.lat-.003,hotel.lng-.003,hotel.lat+.003,hotel.lng+.003]);
  assert(closeView.reduce((total, layer) => total + layer.ways, 0) < geometry.features.length, `Zoomed map must stop drawing roads outside the viewport: ${id}`);
  const street = pack.ways.find(way => way.k === 'road' && way.n && way.c.length > 1 && way.c[0][1] >= pack.bbox[0] && way.c[0][1] <= pack.bbox[2] && way.c[0][0] >= pack.bbox[1] && way.c[0][0] <= pack.bbox[3]);
  assert(streetAt(geometry, [street.c[0][1], street.c[0][0]], 10)?.name, `Street labels must remain interactive: ${id}`);
  report.push({ city:id, sizeBytes:bytes.length, ways:pack.ways.length, walkingNodes:graph.nodeCount, baseCanvasLayers:layers.length, hotelWalkMetres:Math.round(main.distance), graphBuildMs:graphMs });
}
console.log(JSON.stringify({ catalogAndHashes:true, realWalkingNetworks:true, sampleRoutesConnected:true, outsideCoverageReturnsNull:true, renderingGroupedAndViewportFiltered:true, interactiveStreetLabels:true, regions:report }));
