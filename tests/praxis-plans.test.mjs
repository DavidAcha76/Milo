import test from 'node:test';
import assert from 'node:assert/strict';
import {
  attachProjectIncome,
  bookFrom,
  cashPlan,
  entryState,
  interpretProject,
  linkReceipt,
  recordTravelPayment,
  profilePreview,
  projectPreview,
  quoteImpact,
  reconcileOperation,
  replaceEntry,
  reserveOperation,
  saveTravel,
  validateParts,
  validateProfile,
} from '../shared/praxis-plans.mjs';

const inMovement = (id, amount, currency = 'USDC') => ({
  id,
  amount,
  currency,
  kind: 'in',
  status: 'success',
  date: '2026-11-28T12:00:00Z',
});
const outMovement = (id, amount, currency = 'USDC') => ({ id, amount, currency, kind: 'out', status: 'success' });
const project = (parts) => ({
  id: 'p',
  name: 'Estudio',
  currency: 'USDC',
  parts: validateParts(parts),
  allocations: [],
});
const date = new Date(2026, 10, 28, 12);
const makeBrl = (id) => ({ ...outMovement(id, '120', 'USDC'), pix: true, receipt: { brlAmount: '648' } });
const firstCash = () =>
  bookFrom({
    receivables: [{ id: 'receivable', label: 'Factura', currency: 'USDC', amount: '1200', due: '2026-12-01' }],
    commitments: [
      { id: 'rent', label: 'Alquiler', currency: 'USDC', amount: '400', due: '2026-12-01', priority: 3 },
      { id: 'pix', label: 'Proveedor', currency: 'BRL', amount: '648', due: '2026-12-01', priority: 2 },
    ],
    reserves: [
      { id: 'tax', label: 'Impuesto', currency: 'USDC', amount: '150' },
      { id: 'reserve', label: 'Colchón', currency: 'USDC', amount: '200' },
    ],
  });
const funds = (balance) => [{ currency: 'USDC', balance }];
const projectText =
  'Del anticipo devuelve 120 a Ana por el equipo, deja 180 para producción y del resto paga 60 % a Luz y 40 % a Leo';

test('acuerdo interpreta varios tipos y deja frases incompletas en revisión', () => {
  const parsed = interpretProject(projectText);
  assert.deepEqual(parsed.pending, []);
  const value = projectPreview(project(parsed.entries), inMovement('a', '600'));
  assert.deepEqual(
    value.parts.map(({ name, amount }) => [name, amount]),
    [
      ['Ana', '120'],
      ['Producción', '180'],
      ['Luz', '180'],
      ['Leo', '120'],
    ],
  );
  assert.equal(value.surplus, '0');
  const unknown = interpretProject(projectText.replace('40 % a Leo', 'para Leo como siempre'));
  assert.equal(projectPreview(project(unknown.entries), inMovement('a', '600')).reviewShares, true);
  assert.equal(unknown.pending.length, 1);
});

test('reintegro único se bloquea en los otros anticipos solo mientras tiene una operación activa', () => {
  let b = bookFrom({ projects: [project(interpretProject(projectText).entries)] });
  b = attachProjectIncome(b, 'p', inMovement('a', '600'));
  b = attachProjectIncome(b, 'p', inMovement('b', '600'));
  const refund = b.projects[0].allocations.at(0).parts[0];
  const ref = (sourceId) => ({
    ref: { type: 'project', projectId: 'p', sourceId, partId: refund.id },
    amount: '120',
    currency: 'USDC',
    label: 'Ana',
  });
  const quote = { id: 'q', kind: 'transfer', amount: '120', args: { currency: 'USDC' } };
  b = reserveOperation(b, ref('a'), quote);
  assert.throws(() => reserveOperation(b, ref('b'), { ...quote, id: 'q2' }), /otro abono/);
  b = reconcileOperation(b, { id: 'q', status: 'failed' });
  b = reserveOperation(b, ref('b'), { ...quote, id: 'q3' });
  b = reconcileOperation(b, outMovement('q3', '120'));
  assert.equal(b.projects[0].allocations[0].parts[0].status, 'paid');
  assert.throws(() => attachProjectIncome(b, 'p', inMovement('b', '600')), /ya se aplicó/);
});

test('conciliación parcial conserva el saldo real, la reserva y la moneda de cada compromiso', () => {
  let b = firstCash();
  b = linkReceipt(b, 'receivables', 'receivable', inMovement('a', '1000'));
  b = linkReceipt(b, 'receivables', 'receivable', inMovement('a', '1000'));
  assert.equal(entryState(b, b.receivables[0]).open, '200');
  assert.equal(b.settlements.length, 1);
  let available = cashPlan(b, funds('1000'), date).breakdown.find((row) => row.currency === 'USDC');
  assert.equal(available.free, '250');
  const context = { ref: { type: 'commitment', id: 'pix' }, amount: '648', currency: 'BRL', label: 'Proveedor' };
  const quote = { id: 'q', kind: 'pix', amount: '648', args: { amount: '648' } };
  b = reserveOperation(b, context, quote);
  b = reconcileOperation(b, { id: 'q', status: 'pending' });
  assert.equal(entryState(b, b.commitments[1]).open, '648');
  b = reconcileOperation(b, makeBrl('q'));
  assert.equal(entryState(b, b.commitments[1]).open, '0');
  assert.equal(cashPlan(b, funds('880'), date).breakdown.find((row) => row.currency === 'USDC').free, '130');
  b = replaceEntry(b, 'commitments', { ...b.commitments[0], amount: '480' });
  available = cashPlan(b, funds('880'), date).breakdown.find((row) => row.currency === 'USDC');
  assert.equal(available.free, '50');
});

test('un comprobante solo se concilia con un registro y se conserva la moneda', () => {
  let b = firstCash();
  const m = inMovement('one', '300');
  b = linkReceipt(b, 'receivables', 'receivable', m);
  b = replaceEntry(b, 'receivables', { ...b.receivables[0], id: 'second', label: 'Otro ingreso' });
  assert.throws(() => linkReceipt(b, 'receivables', 'second', m), /ya está vinculado/);
  assert.throws(() => linkReceipt(b, 'receivables', 'second', inMovement('two', '300', 'BRL')), /misma moneda/);
  assert.throws(() => replaceEntry(b, 'receivables', { ...b.receivables[0], currency: 'BRL' }), /moneda/);
});

test('un importe liquidado distinto queda en revisión y no cierra el compromiso', () => {
  let b = firstCash();
  b = reserveOperation(
    b,
    { ref: { type: 'commitment', id: 'rent' }, amount: '400', currency: 'USDC', label: 'Alquiler' },
    { id: 'q', kind: 'transfer', amount: '400', args: { currency: 'USDC' } },
  );
  b = reconcileOperation(b, outMovement('q', '398'));
  assert.equal(b.payments[0].status, 'review');
  assert.equal(entryState(b, b.commitments[0]).open, '400');
  const receipt = outMovement('q', '398');
  b = linkReceipt(b, 'commitments', 'rent', receipt);
  b = linkReceipt(b, 'commitments', 'rent', receipt);
  assert.equal(b.payments[0].status, 'paid');
  assert.equal(b.settlements.length, 1);
  assert.equal(entryState(b, b.commitments[0]).open, '2');
  const legacy = bookFrom({ ...b, payments: [{ ...b.payments[0], status: 'review' }] });
  assert.equal(legacy.payments[0].status, 'paid');
  b = reserveOperation(
    b,
    { ref: { type: 'commitment', id: 'rent' }, amount: '2', currency: 'USDC', label: 'Alquiler' },
    { id: 'q2', kind: 'transfer', amount: '2', args: { currency: 'USDC' } },
  );
  b = reconcileOperation(b, outMovement('q2', '2'));
  assert.equal(entryState(b, b.commitments[0]).state, 'closed');
});

test('reintegros del viaje aceptan parciales y registran una referencia solo una vez', () => {
  let b = saveTravel(bookFrom(), 'pix', { count: '3' }, ['150', '150', '150']);
  b = recordTravelPayment(b, 'pix', 1, '40', null);
  b = recordTravelPayment(b, 'pix', 1, '110', inMovement('deposit', '20'));
  assert.equal(b.travel[0].payments[1].observed.amount, '20');
  assert.throws(() => recordTravelPayment(b, 'pix', 1, '0.01', null), /parte pendiente/);
  assert.throws(() => recordTravelPayment(b, 'pix', 2, '25', inMovement('deposit', '20')), /ya se vinculó/);
});

test('perfiles confirman parámetros y distribuyen según la fuente y el colchón observado', () => {
  const income = inMovement('inc', '100');
  const profile = validateProfile({ type: 'commissions', save: '30', invest: '20' });
  assert.deepEqual(
    profilePreview(profile, income, [], 'commission').parts.map((row) => row.amount),
    ['30', '20', '50'],
  );
  assert.deepEqual(
    profilePreview(profile, income, [], 'salary').parts.map((row) => row.amount),
    ['100'],
  );
  const reserve = [{ id: 'v', currency: 'USDC', balance: '30' }];
  const variable = validateProfile({ type: 'variable', target: '150', cushion: '100', invest: '20', vaultId: 'v' });
  assert.deepEqual(
    profilePreview(variable, income, reserve).parts.map((row) => row.amount),
    ['100', '30', '20'],
  );
  const shop = validateProfile({ type: 'shop', save: '40' });
  assert.deepEqual(
    profilePreview(shop, income, []).parts.map((row) => row.amount),
    ['40', '60'],
  );
  const business = validateProfile({ type: 'business', target: '50', invest: '25', vaultId: 'v' });
  assert.deepEqual(
    profilePreview(business, income, reserve).parts.map((row) => row.amount),
    ['20', '20', '60'],
  );
});

test('remesa usa débitos y saldos por activo para mostrar el margen previsto', () => {
  const impact = quoteImpact(funds('150'), [{ currency: 'USDC', amount: '50' }], { USDC: '80' });
  assert.deepEqual(impact, [{ currency: 'USDC', debit: '50', after: '100', protect: '80', gap: '0' }]);
  assert.equal(quoteImpact([], [{ currency: 'USDC', amount: '50' }], { USDC: '80' })[0].after, null);
});
