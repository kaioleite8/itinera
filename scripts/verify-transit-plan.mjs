// Confere a leitura da resposta do Transitous, o fuso e a data de referência. Não faz chamadas à rede.
// Uso: node --import tsx scripts/verify-transit-plan.mjs
import assert from 'node:assert/strict';
import { decodePolyline, parsePlan, zonedIso, queryDay, transitModeName, parseWalk, mainStreets, weekdayReference } from '../lib/transit-plan.ts';

// Exemplo clássico da documentação do formato (precisão 5).
assert.deepEqual(decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@', 5), [[38.5, -120.2], [40.7, -120.95], [43.252, -126.453]]);
// Mesma linha em precisão 6.
assert.deepEqual(decodePolyline('_izlhA~rlgdF_{geC~ywl@_kwzCn`{nI', 6), [[38.5, -120.2], [40.7, -120.95], [43.252, -126.453]]);

assert.equal(zonedIso('2027-05-12', '10:00', 'Europe/Lisbon'), '2027-05-12T09:00:00.000Z');
assert.equal(zonedIso('2027-01-12', '10:00', 'Europe/Lisbon'), '2027-01-12T10:00:00.000Z');
assert.equal(zonedIso('2027-05-12', '10:00', 'America/Sao_Paulo'), '2027-05-12T13:00:00.000Z');

assert.deepEqual(queryDay('2026-12-10', '2026-12-01'), { date: '2026-12-10', reference: false });
const far = queryDay('2027-05-12', '2026-12-01');
assert.equal(far.reference, true);
assert.equal(new Date(far.date + 'T12:00:00Z').getUTCDay(), new Date('2027-05-12T12:00:00Z').getUTCDay());
assert(far.date > '2026-12-01' && far.date <= '2026-12-08');

const from = { id: 'a', city: 'x', name: 'Praça', address: '', lat: 38.7075, lng: -9.1364 };
const to = { id: 'b', city: 'x', name: 'Torre', address: '', lat: 38.6916, lng: -9.216 };
const sample = { itineraries: [{ duration: 2880, startTime: '2026-12-02T10:03:00Z', endTime: '2026-12-02T10:51:00Z', transfers: 0, legs: [
  { mode: 'WALK', from: { name: 'START' }, to: { name: 'Pç. Comércio' }, duration: 120, startTime: '2026-12-02T10:03:00Z', endTime: '2026-12-02T10:05:00Z', legGeometry: { points: '_p~iF~ps|U_ulLnnqC', precision: 5 } },
  { mode: 'BUS', routeShortName: '15E', agencyName: 'Carris', headsign: 'Algés', from: { name: 'Pç. Comércio' }, to: { name: 'Lg. Princesa' }, duration: 2280, startTime: '2026-12-02T10:05:00Z', endTime: '2026-12-02T10:43:00Z', legGeometry: { points: '_izlhA~rlgdF_{geC~ywl@', precision: 6 } },
  { mode: 'WALK', from: { name: 'Lg. Princesa' }, to: { name: 'END' }, duration: 480, startTime: '2026-12-02T10:43:00Z', endTime: '2026-12-02T10:51:00Z', legGeometry: { points: '', precision: 6 } },
] }] };
const plan = parsePlan(sample, from, to, '2026-12-02', false);
assert.equal(plan.minutes, 48);
assert.equal(plan.steps.length, 3);
assert.equal(plan.steps[0].from, 'Praça');
assert.equal(plan.steps[2].to, 'Torre');
assert.equal(plan.steps[1].line, '15E');
assert.equal(plan.steps[1].agency, 'Carris');
assert.equal(plan.steps[1].minutes, 38);
assert.deepEqual(plan.steps[1].coords, [[38.5, -120.2], [40.7, -120.95]]);
assert.notEqual(plan.steps[1].color, '');
assert.equal(plan.steps[0].color, '');
assert.equal(parsePlan({ itineraries: [] }, from, to, '2026-12-02', false), null);
assert.equal(transitModeName('SUBWAY'), 'Metrô');

// Dia de referência: mesmo dia da semana logo depois de hoje.
assert.deepEqual(weekdayReference('2026-12-28', '2026-11-28'), { date: '2026-11-30', reference: true });

// Ruas principais: junta trechos da mesma rua, ignora sem nome e trechos curtos, não repete.
assert.deepEqual(mainStreets([
  { streetName: '', distance: 36 }, { streetName: "Borgo de' Greci", distance: 95 }, { streetName: 'Via dei Gondi', distance: 4 },
  { streetName: 'Via dei Calzaiuoli', distance: 40 }, { streetName: 'Via dei Calzaiuoli', distance: 30 }, { streetName: 'Piazza San Giovanni', distance: 20 },
  { streetName: 'Via dei Calzaiuoli', distance: 80 }, { name: 'Rua sem nome', distance: 300 }, { name: 'Via Faenza', distance: 120 },
]), ["Borgo de' Greci", 'Via dei Calzaiuoli', 'Via Faenza']);

// Resposta só a pé (chave direct), como o Transitous devolve com transitModes vazio.
const walkJson = { itineraries: [], direct: [{ duration: 781, legs: [{ mode: 'WALK', distance: 903, legGeometry: { points: '_p~iF~ps|U_ulLnnqC', precision: 5 }, steps: [{ streetName: 'Via Ghibellina', distance: 400 }, { streetName: 'Via Verdi', distance: 500 }] }] }] };
const walk = parseWalk(walkJson);
assert.equal(walk.distance, 903);
assert.equal(walk.duration, 781);
assert.equal(walk.coords.length, 2);
assert.deepEqual(walk.streets, ['Via Ghibellina', 'Via Verdi']);
assert.equal(walk.source, 'online');
assert.equal(parseWalk({ direct: [] }), null);
assert.equal(parseWalk({ direct: [{ legs: [{ mode: 'BUS' }] }] }), null);

console.log(JSON.stringify({ ok: true }));
