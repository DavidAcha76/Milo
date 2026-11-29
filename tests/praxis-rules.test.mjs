import test from 'node:test';
import assert from 'node:assert/strict';
import { checkOperation, rulesFrom } from '../shared/praxis-rules.mjs';

const usdc = (amount) => [{ currency:'USDC', amount }];
const withLimits = (limits, operations) => rulesFrom({ limits, operations });
const jury = (amount) => checkOperation({
  rules:withLimits({ USDC:{ keep:'100' } }), kind:'pix', debits:usdc(amount),
  balances:[{ currency:'USDC', balance:'500' }], reserved:{ USDC:'270' },
});

test('rulesFrom normaliza importes', () => {
  const rules = rulesFrom({ limits:{ usdc:{ monthly:'300', perOperation:'200,5', keep:'abc' } } });
  assert.deepEqual(rules.limits.USDC, { monthly:'300', perOperation:'200.5', keep:'' });
  assert.deepEqual(rules.operations, { pix:true, transfer:true, swap:true });
  assert.deepEqual(rulesFrom({ limits:{ USDC:{ keep:'-3' } } }).limits.USDC.keep, '');
});

test('sin reglas todo pasa', () => {
  const verdict = checkOperation({ rules:rulesFrom(), kind:'pix', debits:usdc('999'), balances:[] });
  assert.equal(verdict.allowed, true);
  assert.deepEqual(verdict.reasons, []);
});

test('caso del jurado', () => {
  const blocked = jury('200');
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.reasons.length, 1);
  assert.equal(blocked.reasons[0].rule, 'keep');
  assert.equal(blocked.reasons[0].max, '130');
  assert.equal(blocked.reasons[0].message,
    'Te quedarían 30 USDC disponibles y tu mínimo es 100 USDC. Podés pagar hasta 130 USDC.');
  assert.ok(blocked.checked.includes('operation'));
  assert.ok(blocked.checked.includes('keep:USDC'));
  assert.equal(jury('130').allowed, true);
});

test('tope por operación', () => {
  const verdict = checkOperation({ rules:withLimits({ USDC:{ perOperation:'200' } }), kind:'transfer', debits:usdc('250'), balances:[] });
  assert.equal(verdict.reasons[0].rule, 'perOperation');
  assert.equal(verdict.reasons[0].max, '200');
  assert.equal(verdict.reasons[0].message,
    'El tope por operación es 200 USDC y esta operación debita 250 USDC. Podés pagar hasta 200 USDC.');
});

test('presupuesto agotado', () => {
  const run = (amount) => checkOperation({ rules:withLimits({ USDC:{ monthly:'300' } }), kind:'pix',
    debits:usdc(amount), balances:[], spent:{ USDC:'250' } });
  const blocked = run('80');
  assert.equal(blocked.reasons[0].rule, 'monthly');
  assert.equal(blocked.reasons[0].max, '50');
  assert.equal(blocked.reasons[0].message,
    'Te quedan 50 USDC del presupuesto del mes y esta operación debita 80 USDC. Podés pagar hasta 50 USDC.');
  assert.equal(run('50').allowed, true);
});

test('operación deshabilitada', () => {
  const verdict = checkOperation({ rules:withLimits({}, { swap:false }), kind:'swap', debits:usdc('1'), balances:[] });
  assert.equal(verdict.allowed, false);
  assert.equal(verdict.reasons[0].rule, 'operation');
  assert.equal(verdict.reasons[0].message, 'Tus reglas no permiten conversiones.');
  assert.equal(verdict.reasons[0].max, null);
});

test('moneda sin regla', () => {
  const verdict = checkOperation({ rules:withLimits({ USDC:{ perOperation:'1', keep:'1' } }), kind:'pix',
    debits:[{ currency:'BRL', amount:'10000' }], balances:[] });
  assert.equal(verdict.allowed, true);
});

test('grafía de moneda', () => {
  const verdict = checkOperation({ rules:withLimits({ usdc:{ perOperation:'10' } }), kind:'pix',
    debits:[{ currency:'USDC', amount:'11' }], balances:[] });
  assert.equal(verdict.allowed, false);
  assert.ok(verdict.checked.includes('perOperation:USDC'));
});

test('saldo ilegible', () => {
  const verdict = checkOperation({ rules:withLimits({ USDC:{ keep:'100' } }), kind:'pix', debits:usdc('10'), balances:[] });
  assert.equal(verdict.allowed, false);
  assert.equal(verdict.reasons[0].max, null);
  assert.equal(verdict.reasons[0].message, 'No pude leer tu saldo en USDC para comprobar tu mínimo.');
});

test('suma débitos de la misma moneda', () => {
  const verdict = checkOperation({ rules:withLimits({ USDC:{ perOperation:'100' } }), kind:'transfer',
    debits:[{ currency:'USDC', amount:'60' }, { currency:'usdc', amount:'50' }], balances:[] });
  assert.equal(verdict.allowed, false);
  assert.match(verdict.reasons[0].message, /debita 110 USDC/);
});
