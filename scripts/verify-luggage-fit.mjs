// Confere a comparação de medidas das malas e o horário estimado na casa da Bruno.
// Uso: node --import tsx scripts/verify-luggage-fit.mjs
import assert from 'node:assert/strict';
import { fitDims, bagVerdict, mainBagCabinOk, minDuration, estimateHome, overflowText } from '../lib/luggage-fit.ts';

const red = [55, 35, 25];
assert.equal(fitDims(red, [55, 35, 25]).status, 'fits', '55×35×25 cabe em 55×35×25');
assert.equal(fitDims(red, [56, 40, 25]).status, 'fits', '55×35×25 cabe em 56×40×25');
const ryan = fitDims(red, [55, 40, 20]);
assert.equal(ryan.status, 'no', '55×35×25 não cabe em 55×40×20');
assert.equal(overflowText(ryan.over[0]), 'profundidade 25 > 20 (passa 5 cm)');
const ita = fitDims(red, [55, 40, 23]);
assert.equal(ita.status, 'no', '55×35×25 não cabe em 55×40×23');
assert.equal(ita.over[0].by, 2);
assert.equal(fitDims([50, 25, null], [55, 40, 20]).status, 'missing', 'medida nula: falta medir');
assert.equal(fitDims(red, [55, null, 20]).status, 'missing', 'limite nulo: falta medir');
// A orientação não importa: 25×55×35 é a mesma mala.
assert.equal(fitDims([25, 55, 35], [55, 35, 25]).status, 'fits');

const bag = { id: 'mala_vermelha', name: 'Mala vermelha', dims: red, weightKg: null };
const profile = { bags: [bag], airlines: [
  { id: 'aireuropa', name: 'Air Europa', personal: [40, 30, 15], cabin: [55, 35, 25], cabinKg: 10 },
  { id: 'ryanair', name: 'Ryanair', personal: [40, 30, 20], cabin: [55, 40, 20], cabinKg: 10 },
] };
assert.equal(bagVerdict(bag, profile.airlines[0]).kind, 'fits');
assert.equal(bagVerdict(bag, profile.airlines[1]).label, 'Não cabe');
assert.equal(bagVerdict({ ...bag, dims: [40, 30, 20] }, profile.airlines[1]).label, 'Só como item pessoal');
assert.equal(bagVerdict({ ...bag, weightKg: 12 }, profile.airlines[0]).detail, 'peso 12 > 10 kg');
assert.equal(mainBagCabinOk(profile, { airline: 'air europa', mainCabin: false }), true, 'calculado pela seção Malas, não pelo campo reserva');
assert.equal(mainBagCabinOk(profile, { airline: 'Ryanair', mainCabin: true }), false);
assert.equal(mainBagCabinOk(profile, { airline: 'Desconhecida', mainCabin: true }), true, 'companhia sem regras: usa mainCabin');

assert.equal(minDuration('3h05–3h55'), 185);
assert.equal(minDuration('~2h–2h30 no total'), 120);
assert.equal(minDuration('~1h45–2h'), 105);
assert.equal(minDuration('45 min'), 45);
assert.equal(minDuration(''), null);
assert.deepEqual(estimateHome('09:30', '3h05–3h55'), { time: '13:05', nextDay: false });
assert.deepEqual(estimateHome('22:00', '~2h'), { time: '00:30', nextDay: true });
assert.equal(estimateHome('9h', '2h'), null);

console.log(JSON.stringify({ ok: true }));
