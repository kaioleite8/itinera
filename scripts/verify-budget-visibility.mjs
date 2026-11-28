// Confere que gastos não somem do orçamento e o saldo disponível.
// Uso: node --import tsx scripts/verify-budget-visibility.mjs
import assert from 'node:assert/strict';
import { itemVisible, isPreTripDate, itemParts, budgetTotals, categories, foodPerDay, registerTrip, people, cityNames, tripSpan } from '../lib/trip-utils.ts';
import { cashStatus, parseEuro } from '../lib/cash-available.ts';

const base = { enabled: true, currency: 'EUR', quantity: 1, share: 1, paid: false, city: 'general', category: 'other', label: 'x', note: '', rule: '', date: '' };
const chip = { ...base, id: 'chip', label: 'Chip de celular', amount: 10, date: '2027-04-30' };

// Um roteiro só: nada some pela data.
assert.equal(itemVisible(chip, 'main'), true);
assert.equal(itemVisible({ ...base, rule: 'food', date: '2027-05-01' }, 'main'), true);
assert.equal(itemVisible({ ...base }, 'main'), true);
// Dados antigos com `scenarios` de outro roteiro ficam de fora.
assert.equal(itemVisible({ ...base, scenarios: ['outro'] }, 'main'), false);
assert.equal(isPreTripDate('2027-04-30', 'main'), false);

const state = { budget: { chip }, settings: { exchangeRate: 6, foodPerDay: 30, budgetLimit: 2000, foodPerDay_porto: 25 }, days: {}, cities: {}, places: {} };
assert.equal(itemParts(chip, state, 'main').p1, 10);
assert.equal(budgetTotals(state, 'main').total, 10);
assert.equal(categories.shopping, 'Compras');
// Comida por cidade, com valor padrão.
assert.equal(foodPerDay(state, 'porto'), 25);
assert.equal(foodPerDay(state, 'lisbon'), 30);
assert.equal(itemParts({ ...base, id: 'f', amount: 0, rule: 'food', city: 'porto', quantity: 2, share: .5 }, state, 'main').total, 50);

// Nomes e cidades vêm dos dados.
registerTrip({ cities: { lisbon: { name: 'Lisboa' } }, settings: { travelers: JSON.stringify({ p1: 'Ana', p2: 'Bruno' }) } });
assert.equal(people.p1, 'Ana'); assert.equal(people.p2, 'Bruno'); assert.equal(cityNames.lisbon, 'Lisboa');
assert.deepEqual(tripSpan([{ date: '2027-05-10' }, { date: '2027-05-16' }]), { nights: 6, days: 7 });

// Saldo disponível: só gastos pagos depois do saldo informado.
const cash = JSON.stringify({ amount: 1822, currency: 'EUR', owner: 'p1', asOf: '2027-05-01T10:00:00.000Z', baselinePaidIds: ['old'], note: '' });
const s2 = {
  ...state,
  budget: {
    old: { ...base, id: 'old', amount: 500, paid: true },
    chip: { ...chip, paid: true, actual: true },
    shared: { ...base, id: 'shared', amount: 100, share: 0.5, paid: true },
    advanced: { ...base, id: 'advanced', amount: 60, share: 0.5, paid: true },
    planned: { ...base, id: 'planned', amount: 40 },
  },
  settings: { ...state.settings, cashAvailable: cash, payment_advanced: JSON.stringify({ p1: 60, p2: 0, note: '' }) },
};
const st = cashStatus(s2, 'main');
assert.equal(st.spent, 120);
assert.equal(st.available, 1702);
assert.equal(st.planned, 40);
assert.equal(st.leftover, 1662);
assert.equal(cashStatus({ ...s2, settings: { ...s2.settings, cashAvailable: '' } }, 'main'), null);

assert.equal(parseEuro('1822'), 1822);
assert.equal(parseEuro('1800,50'), 1800.5);
assert.equal(parseEuro('1.822,50'), 1822.5);
assert.equal(parseEuro('€ 2.535'), 2535);
assert.equal(parseEuro('abc'), null);

console.log(JSON.stringify({ ok: true }));
