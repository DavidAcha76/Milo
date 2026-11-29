import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkOperation,
  decisionEntry,
  decisionSteps,
  decisionsFrom,
  decisionStatus,
  describeDecision,
  monthSpent,
  recordDecision,
  rulesFrom,
  SAFETY_STEPS,
  settleBalances,
  stepsHeadline,
  updateDecision,
} from '../shared/praxis-rules.mjs';

const usdc = (amount) => [{ currency: 'USDC', amount }];
const withLimits = (limits, operations) => rulesFrom({ limits, operations });
const jury = (amount) =>
  checkOperation({
    rules: withLimits({ USDC: { keep: '100' } }),
    kind: 'pix',
    debits: usdc(amount),
    balances: [{ currency: 'USDC', balance: '500' }],
    reserved: { USDC: '270' },
  });

test('rulesFrom normaliza importes', () => {
  const rules = rulesFrom({ limits: { usdc: { monthly: '300', perOperation: '200,5', keep: 'abc' } } });
  assert.deepEqual(rules.limits.USDC, { monthly: '300', perOperation: '200.5', keep: '' });
  assert.deepEqual(rules.operations, { pix: true, transfer: true, swap: true });
  assert.deepEqual(rulesFrom({ limits: { USDC: { keep: '-3' } } }).limits.USDC.keep, '');
});

test('sin reglas todo pasa', () => {
  const verdict = checkOperation({ rules: rulesFrom(), kind: 'pix', debits: usdc('999'), balances: [] });
  assert.equal(verdict.allowed, true);
  assert.deepEqual(verdict.reasons, []);
});

test('caso del jurado', () => {
  const blocked = jury('200');
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.reasons.length, 1);
  assert.equal(blocked.reasons[0].rule, 'keep');
  assert.equal(blocked.reasons[0].max, '130');
  assert.equal(
    blocked.reasons[0].message,
    'Te quedarían 30 USDC disponibles y tu mínimo es 100 USDC. Podés pagar hasta 130 USDC.',
  );
  assert.ok(blocked.checked.includes('operation'));
  assert.ok(blocked.checked.includes('keep:USDC'));
  assert.equal(jury('130').allowed, true);
});

test('tope por operación', () => {
  const verdict = checkOperation({
    rules: withLimits({ USDC: { perOperation: '200' } }),
    kind: 'transfer',
    debits: usdc('250'),
    balances: [],
  });
  assert.equal(verdict.reasons[0].rule, 'perOperation');
  assert.equal(verdict.reasons[0].max, '200');
  assert.equal(
    verdict.reasons[0].message,
    'El tope por operación es 200 USDC y esta operación debita 250 USDC. Podés pagar hasta 200 USDC.',
  );
});

test('presupuesto agotado', () => {
  const run = (amount) =>
    checkOperation({
      rules: withLimits({ USDC: { monthly: '300' } }),
      kind: 'pix',
      debits: usdc(amount),
      balances: [],
      spent: { USDC: '250' },
    });
  const blocked = run('80');
  assert.equal(blocked.reasons[0].rule, 'monthly');
  assert.equal(blocked.reasons[0].max, '50');
  assert.equal(
    blocked.reasons[0].message,
    'Te quedan 50 USDC del presupuesto del mes y esta operación debita 80 USDC. Podés pagar hasta 50 USDC.',
  );
  assert.equal(run('50').allowed, true);
});

test('operación deshabilitada', () => {
  const verdict = checkOperation({
    rules: withLimits({}, { swap: false }),
    kind: 'swap',
    debits: usdc('1'),
    balances: [],
  });
  assert.equal(verdict.allowed, false);
  assert.equal(verdict.reasons[0].rule, 'operation');
  assert.equal(verdict.reasons[0].message, 'Tus reglas no permiten conversiones.');
  assert.equal(verdict.reasons[0].max, null);
});

test('moneda sin regla', () => {
  const verdict = checkOperation({
    rules: withLimits({ USDC: { perOperation: '1', keep: '1' } }),
    kind: 'pix',
    debits: [{ currency: 'BRL', amount: '10000' }],
    balances: [],
  });
  assert.equal(verdict.allowed, true);
});

test('grafía de moneda', () => {
  const verdict = checkOperation({
    rules: withLimits({ usdc: { perOperation: '10' } }),
    kind: 'pix',
    debits: [{ currency: 'USDC', amount: '11' }],
    balances: [],
  });
  assert.equal(verdict.allowed, false);
  assert.ok(verdict.checked.includes('perOperation:USDC'));
});

test('saldo ilegible', () => {
  const verdict = checkOperation({
    rules: withLimits({ USDC: { keep: '100' } }),
    kind: 'pix',
    debits: usdc('10'),
    balances: [],
  });
  assert.equal(verdict.allowed, false);
  assert.equal(verdict.reasons[0].max, null);
  assert.equal(verdict.reasons[0].message, 'No pude leer tu saldo en USDC para comprobar tu mínimo.');
});

test('suma débitos de la misma moneda', () => {
  const verdict = checkOperation({
    rules: withLimits({ USDC: { perOperation: '100' } }),
    kind: 'transfer',
    debits: [
      { currency: 'USDC', amount: '60' },
      { currency: 'usdc', amount: '50' },
    ],
    balances: [],
  });
  assert.equal(verdict.allowed, false);
  assert.match(verdict.reasons[0].message, /debita 110 USDC/);
});

const entry = (id, status, amount, at, currency = 'USDC') => ({
  id,
  at,
  kind: 'pix',
  title: 'Ana',
  destination: 'ana@pix',
  debits: [{ currency, amount }],
  checked: ['operation'],
  reasons: [],
  status,
});
const pixQuote = (amount) => ({
  id: 'q1',
  kind: 'pix',
  title: 'Ana',
  args: { address: 'ana@pix' },
  debits: usdc(amount),
});

test('decisionEntry arma la entrada desde la cotización', () => {
  const made = decisionEntry(pixQuote('200'), jury('200'), 'blocked', new Date('2026-11-28T12:00:00Z'));
  assert.equal(made.id, 'q1');
  assert.equal(made.at, '2026-11-28T12:00:00.000Z');
  assert.equal(made.destination, 'ana@pix');
  assert.deepEqual(made.debits, [{ currency: 'USDC', amount: '200' }]);
  assert.deepEqual(made.reasons, [jury('200').reasons[0].message]);
  assert.equal(made.status, 'blocked');
});

test('recordDecision reemplaza por id', () => {
  const list = recordDecision(
    recordDecision([], entry('q1', 'blocked', '1', '2026-11-01')),
    entry('q1', 'requested', '2', '2026-11-02'),
  );
  assert.equal(list.length, 1);
  assert.equal(list[0].status, 'requested');
});

test('recordDecision recorta el historial sin perder solicitudes pendientes', () => {
  let list = [];
  const now = new Date(2026, 11, 1);
  list = recordDecision(list, entry('pending', 'requested', '1', '2026-10-01'), now);
  for (let i = 0; i < 205; i++) list = recordDecision(list, entry('q' + i, 'blocked', '1', '2026-11-01'), now);
  assert.equal(list.length, 200);
  assert.equal(list[0].id, 'q204');
  assert.equal(list.at(-1).id, 'pending');
});

test('updateDecision no toca bloqueadas', () => {
  const list = [entry('q1', 'blocked', '1', '2026-11-01')];
  assert.equal(updateDecision(list, 'q1', 'success'), list);
  assert.equal(updateDecision(list, 'nope', 'success'), list);
  const requested = [entry('q2', 'requested', '1', '2026-11-01')];
  assert.equal(updateDecision(requested, 'q2', 'awaiting_approval'), requested);
  assert.equal(updateDecision(requested, 'q2', 'success')[0].status, 'success');
});

test('decisionStatus mapea estados', () => {
  assert.equal(decisionStatus('success'), 'success');
  assert.equal(decisionStatus('rejected'), 'failed');
  assert.equal(decisionStatus('failed'), 'failed');
  assert.equal(decisionStatus('expired'), 'expired');
  assert.equal(decisionStatus('awaiting_approval'), 'requested');
});

test('monthSpent respeta el mes y el estado', () => {
  const list = [
    entry('a', 'requested', '100', new Date(2026, 10, 3).toISOString()),
    entry('b', 'success', '50', new Date(2026, 10, 20).toISOString()),
    entry('c', 'failed', '70', new Date(2026, 10, 21).toISOString()),
    entry('d', 'blocked', '40', new Date(2026, 10, 22).toISOString()),
    entry('e', 'success', '90', new Date(2026, 9, 31).toISOString()),
  ];
  assert.deepEqual(monthSpent(list, new Date(2026, 10, 28)), { USDC: '150' });
});

test('describeDecision bloqueada', () => {
  assert.equal(
    describeDecision(decisionEntry(pixQuote('200'), jury('200'), 'blocked')),
    'Praxis bloqueó el Pix a Ana por 200 USDC. Te quedarían 30 USDC disponibles y tu mínimo es 100 USDC. Podés pagar hasta 130 USDC.',
  );
});

test('describeDecision solicitada', () => {
  const requested = { ...entry('q1', 'requested', '130', '2026-11-28'), checked: ['operation', 'keep:USDC'] };
  assert.equal(
    describeDecision(requested),
    'Solicitaste aprobación en belo para el Pix a Ana por 130 USDC. Reglas comprobadas: operación habilitada, mínimo a conservar.',
  );
  assert.match(
    describeDecision(entry('q1', 'requested', '1', '2026-11-28')),
    /Reglas comprobadas: solo operación habilitada\.$/,
  );
  assert.equal(
    describeDecision({ ...entry('q1', 'failed', '1', '2026-11-28'), kind: 'transfer' }),
    'belo rechazó o no completó la transferencia a Ana por 1 USDC.',
  );
});

test('decisionsFrom descarta basura', () => {
  assert.deepEqual(decisionsFrom({}), []);
  assert.deepEqual(decisionsFrom([null, { id: 'a', status: 'nope' }]), []);
  assert.equal(decisionsFrom([entry('a', 'success', '1', '2026-11-01')]).length, 1);
});

test('decisionEntry nombra el destino real de transferencias y conversiones', () => {
  const verdict = { checked: ['operation'], reasons: [] };
  const transfer = (title) =>
    decisionEntry(
      {
        id: 't1',
        kind: 'transfer',
        title,
        args: { address: 'ana.estudio', addressType: 'BELOTAG' },
        debits: usdc('10'),
      },
      verdict,
      'success',
    );
  assert.equal(transfer('BELOTAG').title, 'ana.estudio');
  assert.equal(transfer('Ana Estudio · BELOTAG').title, 'Ana Estudio');
  const swap = decisionEntry(
    {
      id: 's1',
      kind: 'swap',
      title: 'Conversión ARGt a USDT',
      args: { pairCode: 'USDT/ARGt' },
      debits: [{ currency: 'ARGt', amount: '1000' }],
    },
    verdict,
    'success',
  );
  assert.equal(describeDecision(swap), 'belo completó la conversión USDT/ARGt por 1000 ARGt.');
});

test('recordDecision no descarta gasto del mes al recortar', () => {
  const now = new Date();
  let list = [entry('kept', 'success', '300', now.toISOString())];
  for (let i = 0; i < 205; i++) list = recordDecision(list, entry('b' + i, 'blocked', '1', now.toISOString()));
  assert.equal(list.length, 200);
  assert.ok(list.some((item) => item.id === 'kept'));
  assert.deepEqual(monthSpent(list, now), { USDC: '300' });
});

test('débitos ilegibles con límites bloquean', () => {
  const rules = withLimits({ USDC: { perOperation: '5' } });
  const empty = checkOperation({ rules, kind: 'pix', debits: [], balances: [] });
  assert.equal(empty.allowed, false);
  assert.equal(empty.reasons[0].rule, 'debit');
  const noCurrency = checkOperation({ rules, kind: 'pix', debits: [{ asset: 'USDC', amount: '50' }], balances: [] });
  assert.equal(noCurrency.allowed, false);
  assert.equal(checkOperation({ rules: rulesFrom(), kind: 'pix', debits: [], balances: [] }).allowed, true);
});

test('checkOperation explica qué reglas permitieron la operación y el saldo que queda', () => {
  const verdict = checkOperation({
    rules: withLimits({ USDC: { monthly: '300', perOperation: '200', keep: '100' } }),
    kind: 'pix',
    debits: usdc('130'),
    balances: [{ currency: 'USDC', balance: '500' }],
    spent: { USDC: '50' },
  });
  assert.equal(verdict.allowed, true);
  assert.deepEqual(verdict.allowedBy, [
    'operación habilitada',
    'tope por operación de 200 USDC',
    'presupuesto del mes (te quedan 120 USDC)',
    'mínimo a conservar de 100 USDC',
  ]);
  assert.deepEqual(verdict.left, [{ currency: 'USDC', amount: '370' }]);
  const free = checkOperation({
    rules: rulesFrom(),
    kind: 'swap',
    debits: [{ currency: 'ARGt', amount: '1000' }],
    balances: [],
  });
  assert.deepEqual(free.allowedBy, ['operación habilitada']);
  assert.deepEqual(free.left, []);
});

test('describeDecision explica pago, motivo, reglas y saldo', () => {
  const verdict = checkOperation({
    rules: withLimits({ USDC: { keep: '100' } }),
    kind: 'pix',
    debits: usdc('26'),
    balances: [{ currency: 'USDC', balance: '500' }],
  });
  const quote = { ...pixQuote('26'), amount: '130', purpose: 'pago asociado a Alquiler' };
  assert.equal(
    describeDecision(decisionEntry(quote, verdict, 'success')),
    'belo completó el Pix a Ana por 130 BRL (se debitan 26 USDC). Motivo: pago asociado a Alquiler. ' +
      'Lo permitieron tus reglas: operación habilitada, mínimo a conservar de 100 USDC. Saldo estimado después: 474 USDC.',
  );
  const transfer = decisionEntry(
    {
      id: 't1',
      kind: 'transfer',
      title: 'Ana · BELOTAG',
      amount: '10',
      args: { address: 'ana', addressType: 'BELOTAG', currency: 'USDC' },
      debits: usdc('10'),
    },
    checkOperation({ rules: rulesFrom(), kind: 'transfer', debits: usdc('10'), balances: [] }),
    'requested',
  );
  assert.equal(
    describeDecision(transfer),
    'Solicitaste aprobación en belo para la transferencia a Ana por 10 USDC. ' +
      'Lo permitieron tus reglas: operación habilitada. No tenés límites para esta moneda.',
  );
  const swap = decisionEntry(
    {
      id: 's1',
      kind: 'swap',
      amount: '1.2',
      args: { pairCode: 'USDT/ARGt' },
      debits: [{ currency: 'ARGt', amount: '1000' }],
    },
    { checked: ['operation'], reasons: [] },
    'success',
  );
  assert.equal(describeDecision(swap), 'belo completó la conversión de 1000 ARGt a 1.2 USDT.');
  assert.equal(
    describeDecision({ ...decisionEntry(quote, verdict, 'failed') }),
    'belo rechazó o no completó el Pix a Ana por 130 BRL (se debitan 26 USDC).',
  );
});

test('settleBalances guarda el saldo real y la frase deja de ser estimada', () => {
  const verdict = checkOperation({
    rules: rulesFrom(),
    kind: 'pix',
    debits: usdc('26'),
    balances: [{ currency: 'USDC', balance: '500' }],
  });
  const list = [decisionEntry({ ...pixQuote('26'), amount: '130' }, verdict, 'success')];
  assert.match(describeDecision(list[0]), /Saldo estimado después: 474 USDC\.$/);
  const settled = settleBalances(list, 'q1', [
    { currency: 'USDC', balance: '471.25' },
    { currency: 'ARS', balance: '9' },
  ]);
  assert.deepEqual(settled[0].left, [{ currency: 'USDC', amount: '471.25' }]);
  assert.match(describeDecision(settled[0]), /Saldo después: 471.25 USDC\.$/);
  assert.equal(settleBalances(list, 'otro', []), list);
});

const logged = (status, extra = {}) => ({
  id: 'q1',
  at: '2026-11-29T12:00:00.000Z',
  kind: 'pix',
  title: 'Ana',
  destination: '',
  debits: usdc('200'),
  checked: ['operation'],
  reasons: [],
  status,
  ...extra,
});
const states = (steps) => steps.map((step) => step.state);
// Saved before allowedBy, left and leftSettled existed, and before checked always held 'operation'.
const old = {
  id: 'q0',
  at: '2026-10-01T00:00:00.000Z',
  kind: 'transfer',
  title: 'Ana',
  debits: [],
  checked: [],
  reasons: [],
};

test('SAFETY_STEPS tiene los cinco pasos en orden', () => {
  assert.deepEqual(
    SAFETY_STEPS.map((step) => step.id),
    ['catalog', 'quote', 'rules', 'approval', 'result'],
  );
  for (const step of SAFETY_STEPS) {
    assert.ok(step.title && step.guarantee && step.stops, step.id);
  }
});

test('recorrido de una operación bloqueada', () => {
  const steps = decisionSteps(logged('blocked', { reasons: ['Te quedan 100 USDC del presupuesto del mes.'] }));
  assert.deepEqual(states(steps), ['passed', 'passed', 'stopped', 'pending', 'pending']);
  assert.equal(stepsHeadline(steps), 'Detenida en el paso 3 · Tus reglas');
});

test('recorrido de una aprobación solicitada', () => {
  const steps = decisionSteps(logged('requested', { allowedBy: ['operación habilitada'] }));
  assert.deepEqual(states(steps), ['passed', 'passed', 'passed', 'waiting', 'pending']);
  assert.equal(stepsHeadline(steps), 'Esperando en el paso 4 · Tu aprobación en belo');
});

test('rechazada y vencida se detienen en la aprobación', () => {
  const failed = decisionSteps(logged('failed'));
  const expired = decisionSteps(logged('expired'));
  assert.deepEqual(states(failed), ['passed', 'passed', 'passed', 'stopped', 'pending']);
  assert.deepEqual(states(expired), ['passed', 'passed', 'passed', 'stopped', 'pending']);
  assert.equal(stepsHeadline(expired), 'Detenida en el paso 4 · Tu aprobación en belo');
});

test('completada con saldo leído', () => {
  const steps = decisionSteps(logged('success', { leftSettled: true, left: [{ currency: 'USDC', amount: '300' }] }));
  assert.deepEqual(states(steps), ['passed', 'passed', 'passed', 'passed', 'passed']);
  assert.equal(stepsHeadline(steps), 'Pasó los 5 pasos');
});

test('decisión vieja sin campos opcionales', () => {
  assert.deepEqual(states(decisionSteps({ ...old, status: 'success' })), [
    'passed',
    'passed',
    'passed',
    'passed',
    'passed',
  ]);
  assert.equal(
    stepsHeadline(decisionSteps({ ...old, status: 'requested' })),
    'Esperando en el paso 4 · Tu aprobación en belo',
  );
});

test('estado desconocido no rompe', () => {
  const steps = decisionSteps(logged('raro'));
  assert.deepEqual(states(steps), ['pending', 'pending', 'pending', 'pending', 'pending']);
  assert.equal(stepsHeadline(steps), 'Sin recorrido registrado');
});

test('los pasos no prometen más de lo que Praxis comprueba', () => {
  const step = (id) => SAFETY_STEPS.find((item) => item.id === id);
  assert.doesNotMatch(step('quote').guarantee, /comisiones|destinatario/);
  assert.match(step('quote').guarantee, /débita|debita/);
  assert.match(step('result').guarantee, /cuando la confirma/);
  assert.match(step('result').guarantee, /llega a tus reglas/);
});

const details = (steps) => steps.map((step) => step.detail);
const waitingText = 'La solicitud espera tu aprobación en belo. El dinero no se mueve hasta que la apruebes.';

test('detalle de una bloqueada', () => {
  const steps = decisionSteps(logged('blocked', { reasons: ['Te quedan 100 USDC del presupuesto del mes.'] }));
  assert.equal(steps[2].detail, 'Te quedan 100 USDC del presupuesto del mes.');
  assert.equal(steps[0].detail, SAFETY_STEPS[0].guarantee);
  assert.equal(steps[1].detail, SAFETY_STEPS[1].guarantee);
  assert.ok(steps[3].detail.startsWith('No llegó a este paso.'));
});

test('bloqueada sin razones usa lo que frena el paso', () => {
  assert.equal(decisionSteps(logged('blocked'))[2].detail, SAFETY_STEPS[2].stops);
});

test('detalle de una aprobación solicitada', () => {
  const steps = decisionSteps(logged('requested', { allowedBy: ['operación habilitada'] }));
  assert.equal(steps[2].detail, 'Lo permitieron tus reglas: operación habilitada. No tenés límites para esta moneda.');
  assert.equal(steps[3].detail, waitingText);
});

test('detalle de rechazada y vencida', () => {
  assert.equal(decisionSteps(logged('failed'))[3].detail, 'belo rechazó o no completó la operación.');
  assert.equal(decisionSteps(logged('expired'))[3].detail, 'La aprobación venció en belo.');
});

test('decisión vieja completada no afirma reglas', () => {
  assert.equal(decisionSteps({ ...old, status: 'success' })[2].detail, SAFETY_STEPS[2].guarantee);
});

test('decisión vieja pendiente no afirma reglas', () => {
  const requested = { ...old, status: 'requested' };
  assert.equal(decisionSteps(requested)[2].detail, SAFETY_STEPS[2].guarantee);
  assert.doesNotMatch(describeDecision(requested), /Reglas comprobadas/);
});

test('rechazada y vencida muestran las reglas que la permitieron', () => {
  const allowed = 'Lo permitieron tus reglas: operación habilitada. No tenés límites para esta moneda.';
  assert.equal(decisionSteps(logged('failed', { allowedBy: ['operación habilitada'] }))[2].detail, allowed);
  assert.equal(decisionSteps(logged('expired', { allowedBy: ['operación habilitada'] }))[2].detail, allowed);
});

test('estado desconocido tiene detalle', () => {
  for (const detail of details(decisionSteps(logged('raro')))) {
    assert.ok(detail.startsWith('No llegó a este paso.'), detail);
  }
});

test('describeDecision sin reglas', () => {
  const blocked = decisionEntry(pixQuote('200'), jury('200'), 'blocked');
  assert.equal(describeDecision(blocked, undefined, { rules: false }), 'Praxis bloqueó el Pix a Ana por 200 USDC.');
  const requested = { ...entry('q1', 'requested', '130', '2026-11-28'), checked: ['operation', 'keep:USDC'] };
  assert.equal(
    describeDecision(requested, undefined, { rules: false }),
    'Solicitaste aprobación en belo para el Pix a Ana por 130 USDC.',
  );
  assert.equal(
    describeDecision(requested),
    'Solicitaste aprobación en belo para el Pix a Ana por 130 USDC. Reglas comprobadas: operación habilitada, mínimo a conservar.',
  );
});
