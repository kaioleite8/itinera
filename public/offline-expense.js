import { itemParts } from './offline-store.js';
const round = v => Math.round((v + Number.EPSILON) * 100) / 100;

// Kept in parity with lib/expense-entry.ts by verify-offline-expense.mjs.
export function prepareOfflineExpense(state, scenario, input) {
  if (!input.targetId) throw Error('Escolham se o gasto substitui uma previsão ou é uma despesa nova.');
  const old = input.targetId === 'new' ? null : state.budget[input.targetId];
  if (input.targetId !== 'new' && !old) throw Error('Esta previsão não existe mais.');
  if (old && (old.paid || state.settings['payment_' + old.id])) throw Error('Este item já tem pagamento. Editem o registro existente no orçamento online.');
  if (old?.rule && old.rule !== 'food') throw Error('Este ingresso usa um passe ou regra especial. Editem pelo orçamento online.');
  if (old?.scenarioAmounts) throw Error('Esta previsão varia por cenário. Editem pelo orçamento online.');
  if (input.note.length > 3000) throw Error('Reduzam a observação para até 3.000 caracteres.');
  const amount = round(input.amount);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1e9) throw Error('Informem o total pago em euros.');
  if (!input.label.trim() || input.label.trim().length > 300) throw Error('Informem um nome de até 300 caracteres.');
  if (!Number.isFinite(input.share) || input.share < 0 || input.share > 1) throw Error('Confiram a divisão entre vocês.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || !Number.isFinite(new Date(input.date + 'T00:00:00Z').getTime()) || new Date(input.date + 'T00:00:00Z').toISOString().slice(0, 10) !== input.date) throw Error('Informem uma data válida.');
  const p1Paid = input.payer === 'p1' ? amount : input.payer === 'p2' ? 0 : round(input.p1Paid);
  if (!Number.isFinite(p1Paid) || p1Paid < 0 || p1Paid > amount) throw Error('O valor adiantado deve ficar entre zero e o total.');
  const id = old?.id || input.id, raw = old ? { ...old } : { id, enabled: true };
  delete raw.rule; delete raw.scenarioAmounts; delete raw.dateByScenario;
  const item = { ...raw, id, label: input.label.trim(), city: old?.city || input.city, category: old?.category || input.category, date: old?.date || input.date, amount, currency: 'EUR', quantity: 1, share: input.share, paid: true, enabled: true, note: input.note.trim(), actual: true };
  const payment = { p1: p1Paid, p2: round(amount - p1Paid), note: input.note.trim() };
  const changes = [
    { bucket: 'budget', key: id, baseValue: old || null, value: item },
    { bucket: 'settings', key: 'payment_' + id, baseValue: state.settings['payment_' + id] ?? null, value: JSON.stringify(payment) },
  ];
  const previous = old ? itemParts(old, state, scenario).total : 0;
  return { changes, item, payment, previous, delta: round(amount - (previous || 0)), p1: round(amount * input.share), p2: round(amount - round(amount * input.share)) };
}
