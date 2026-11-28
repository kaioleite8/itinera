import assert from 'node:assert/strict';
import { prepareOfflineExpense } from '../public/offline-expense.js';
import { prepareExpenseEntry } from '../lib/expense-entry.ts';
import { seed } from '../lib/seed-data.ts';

const state = structuredClone(seed);
const base = { targetId: 'new', id: 'offline_test', label: 'Almoço', amount: 47.33, share: .4, payer: 'both', p1Paid: 30, city: 'porto', category: 'food', date: '2026-12-31', note: 'Pagamento durante o passeio.' };
for (const scenario of ['19', '22', '24']) {
  for (const payer of ['p1', 'p2', 'both']) {
    const input = { ...base, payer };
    assert.deepEqual(prepareOfflineExpense(state, scenario, input), prepareExpenseEntry(state, scenario, input));
  }
  const forecasts = Object.values(state.budget).filter(i => !i.paid && !state.settings['payment_' + i.id] && (!i.rule || i.rule === 'food') && !i.scenarioAmounts);
  for (const old of forecasts) {
    const input = { ...base, targetId: old.id };
    const local = prepareOfflineExpense(state, scenario, input);
    assert.deepEqual(local, prepareExpenseEntry(state, scenario, input));
    assert.equal(local.changes[0].key, old.id);
    assert.equal(local.changes[1].key, 'payment_' + old.id);
    assert.equal(local.item.quantity, 1);
    assert.equal(local.item.actual, true);
  }
}
for (const patch of [{ targetId: '' }, { targetId: 'missing' }, { amount: 0 }, { amount: NaN }, { share: 1.1 }, { p1Paid: 100 }, { date: '2027-02-31' }, { note: 'x'.repeat(3001) }]) {
  assert.throws(() => prepareOfflineExpense(state, '22', { ...base, ...patch }));
}
const old = Object.values(state.budget)[0];
for (const patch of [{ paid: true }, { scenarioAmounts: { '22': 5 } }, { rule: 'custom_rule' }]) {
  const changed = structuredClone(state); changed.budget[old.id] = { ...old, ...patch };
  assert.throws(() => prepareOfflineExpense(changed, '22', { ...base, targetId: old.id }));
}
console.log(JSON.stringify({ parityWithOnlineExpense: true, allScenarios: true, allPayers: true, replacesForecastWithoutDuplicate: true, atomicBudgetAndPayment: true, invalidValuesRejected: true }));
