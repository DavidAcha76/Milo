import test from 'node:test';
import assert from 'node:assert/strict';
import { approvalLink } from '../shared/belo-actions.mjs';
import { depositRows, networkName, receiveInstructions } from '../shared/belo-receive.mjs';
import {
  category,
  displayAmount,
  getMovement,
  merchantCategoryKey,
  currencyCode,
  pixAmount,
  splitPix,
  summarize,
  matchingMovements,
  tagsFor,
} from '../shared/belo-finance.mjs';
import {
  goalProgress,
  goalSuggestions,
  intent,
  questionFilters,
  range,
  readHistory,
  requestApproval,
  reviewStatus,
  quoteFrom,
} from '../shared/belo-consultor.mjs';

test('las rutas se leen de value tal como las devuelve el MCP de belo', () => {
  const address = '0x1234567890123456789012345678901234567890';
  const [base, arbitrum, bitcoin] = depositRows([
    { currencyCode: 'USDC', network: 'base', value: address },
    { currencyCode: 'BRAt', network: 'arbitrum_one', value: address },
    { currencyCode: 'BTC', network: 'bitcoin_bech32', value: 'bc1fixture' },
  ]);
  assert.equal(base.address, address);
  assert.match(receiveInstructions(base, '10').qr, /@8453\/transfer\?/);
  assert.match(receiveInstructions(arbitrum, '10').qr, /@42161\/transfer\?/);
  assert.equal(networkName(bitcoin.network), 'Bitcoin (SegWit)');
  assert.match(receiveInstructions(bitcoin).text, /Dirección: bc1fixture/);
});
test('verificar un depósito exige su red cuando se inicia desde una ficha', () => {
  const raw = { type: 'DEPOSIT', status: 'success', currency: 'USDC', amount: '300' };
  const movements = [
    getMovement({ ...raw, id: 'left', receipt: { network: 'Ethereum' } }),
    getMovement({ ...raw, id: 'right', receipt: { network: 'Base' } }),
    getMovement({ ...raw, id: 'unknown' }),
    getMovement({ ...raw, id: 'other', metadata: { network: 'arbitrum_one' } }),
  ];
  assert.deepEqual(
    matchingMovements(movements, { mode: 'in', network: 'base', currency: 'usdc', amount: '300' }).map((m) => m.id),
    ['right'],
  );
  assert.deepEqual(
    matchingMovements(movements, { mode: 'in', network: 'Arbitrum' }).map((m) => m.id),
    ['other'],
  );
  assert.deepEqual([' usdc ', 'mext', 'ars', 'BRL'].map(currencyCode), ['USDC', 'MEXt', 'ARGt', 'BRL']);
});
test('el QR toma contrato y chain ID de la ruta devuelta por belo y conserva precisión', () => {
  const address = '0x1234567890123456789012345678901234567890';
  const [base, polygon] = depositRows([
    {
      currencyCode: 'ARGt',
      networks: [
        { network: 'Base', address },
        { network: 'Polygon', address },
      ],
    },
  ]);
  const baseCard = receiveInstructions(base, '2.000000000000000001');
  const polygonCard = receiveInstructions(polygon, '2.000000000000000001');
  assert.match(baseCard.qr, /f016413834E6D1A14F3D628B11D6Ef725a6bdbDD@8453/);
  assert.match(polygonCard.qr, /50464bE58912745447E24EB3bbDedcee10D3E056@137/);
  assert.match(baseCard.qr, /uint256=2000000000000000001$/);
  assert.equal(receiveInstructions({ ...base, contract: address }, '2').payment, false);
  assert.equal(receiveInstructions({ ...base, memo: '123' }, '2').payment, false);
  assert.match(receiveInstructions({ ...base, memo: '123' }, '2').text, /Memo o etiqueta: 123/);
  assert.deepEqual(receiveInstructions(base, '2', true).qr, receiveInstructions(base, '2', true).text);
  assert.equal(receiveInstructions({ ...polygon, currency: 'USDC' }, '2').payment, false);
});

const rawPix = {
  id: 'p',
  type: 'PIX_PAYOUT',
  status: 'success',
  amount: '84.25',
  currency: 'USDC',
  receipt: {
    counterparty: { name: 'Passeio Rio' },
    conversion: { to: { amount: '450.01', currency: 'BRL' } },
    debits: [
      { currency: 'USDC', amount: '50.01' },
      { currency: 'ARGt', amount: '35000' },
    ],
    fee: { currency: 'USDC', amount: '1.00' },
  },
};
test('el reparto usa BRL y conserva centavos sin atribuir los débitos como importe recibido', () => {
  const pix = getMovement(rawPix);
  assert.equal(pixAmount(pix), '450.01');
  assert.deepEqual(splitPix(pixAmount(pix), 3), { shares: ['150.01', '150', '150'], refundable: '300' });
  assert.deepEqual(splitPix('450', 3, ['2', '1', '1']), { shares: ['225', '112.5', '112.5'], refundable: '225' });
  assert.deepEqual(summarize([pix]).sent, { USDC: '50.01', ARGt: '35000' });
  assert.deepEqual(summarize([pix]).fees, { USDC: '1' });
});

test('el resumen separa monedas, estados, etiquetas y conversiones', () => {
  const raw = [
    {
      id: 'd',
      type: 'DEPOSIT',
      status: 'success',
      amount: '0.12345678',
      currency: 'BTC',
      receipt: { counterparty: { name: 'María' } },
    },
    { id: 's', type: 'SWAP', status: 'success', amount: '20', currency: 'USDC', metadata: { pairCode: 'USDC/ARGt' } },
    { id: 'w', direction: 'OUT', status: 'pending', amount: '30', currency: 'USDC' },
    { id: 'u', type: 'TRANSFER', status: 'success', amount: '5', currency: 'USDC' },
  ].map(getMovement);
  const data = summarize([...raw, getMovement(rawPix)], { p: 'travel' });
  assert.deepEqual(data.income, { BTC: '0.12345678' });
  assert.deepEqual(data.categories.travel, { USDC: '50.01', ARGt: '35000' });
  assert.equal(data.unknown, 1);
  assert.equal(data.pending, 1);
  assert.equal(category(raw[0]), 'deposit');
  assert.equal(category(raw[0], { d: 'refund' }), 'refund');
  assert.equal(matchingMovements(raw, { mode: 'in', text: 'Maria', amount: '0.12345678' }).length, 1);
});

test('las categorías recordadas solo aplican a la misma contraparte y dirección', () => {
  const out = getMovement({
    id: 'out',
    status: 'success',
    direction: 'OUT',
    receipt: { counterparty: { name: 'Estudio Sol' } },
  });
  const later = { ...out, id: 'later', who: 'estudio sol' };
  const incoming = { ...out, id: 'receive', kind: 'in' };
  const rules = { [merchantCategoryKey(out)]: { label: 'Estudio Sol', category: 'work' } };
  const tags = tagsFor([out, later, incoming], { tags: { out: 'personal' }, merchantRules: rules });
  assert.equal(category(out, tags), 'personal');
  assert.equal(category(later, tags), 'work');
  assert.equal(category(incoming, tags), 'unknown');
});

test('la sugerencia usa tres meses de débitos clasificados y se adapta a ingresos variables', () => {
  const movements = ['100', '120', '220'].map((v, i) =>
    getMovement({
      id: String(i),
      direction: 'OUT',
      status: 'success',
      amount: v,
      currency: 'USDC',
      date: '2026-0' + (6 + i) + '-10T00:00:00Z',
      receipt: { debits: [{ currency: 'USDC', amount: v }] },
    }),
  );
  const options = {
    history: { from: '2026-05-10T00:00:00Z', to: '2026-09-08T00:00:00Z', movements },
    tags: { 0: 'home', 1: 'food', 2: 'transit' },
    goals: [],
    currency: 'USDC',
    coverageConfirmed: true,
    incomePattern: 'regular',
  };
  assert.equal(goalSuggestions(options).amount, '120');
  assert.equal(goalSuggestions({ ...options, incomePattern: 'variable' }).amount, '220');
  assert.equal(goalSuggestions({ ...options, coverageConfirmed: false }).amount, undefined);
  assert.equal(goalSuggestions({ ...options, tags: { 0: 'home' } }).amount, undefined);
  assert.equal(goalSuggestions({ ...options, currency: 'BRL' }).amount, undefined);
  assert.equal(
    goalProgress({ currency: 'USDC', amount: '100', vaultId: 'a' }, [{ id: 'a', currency: 'BRL', balance: '60' }], []),
    null,
  );
  assert.deepEqual(
    goalProgress({ currency: 'USDC', amount: '100', vaultId: 'a' }, [{ id: 'a', currency: 'USDC', balance: '60' }], []),
    { current: '60', remaining: '40', percent: 60, reached: false },
  );
});

test('el consultor interpreta consultas acotadas y el historial advierte cuando queda paginado', async () => {
  assert.equal(intent('¿Me llegó el depósito de 300 USDC de María?'), 'verify');
  assert.deepEqual(questionFilters('¿Me llegó el depósito de 300 USDC de María?'), {
    amount: '300',
    currency: 'USDC',
    days: 7,
    text: 'María',
  });
  for (const phrase of ['¿Me llegó un cobro de 300 USDC?', '¿Me llegaron 300 USDC?']) {
    assert.equal(intent(phrase), 'verify');
    assert.deepEqual(questionFilters(phrase), { amount: '300', currency: 'USDC', days: 7, text: '' });
  }
  assert.equal(intent('Decime cómo invertir en Curve y abrir un bridge'), null);
  const client = {
    async call(name, { page }) {
      assert.equal(name, 'list_transactions');
      return { data: [{ id: 'row' + page }], pagination: { nextPage: page + 1 } };
    },
  };
  const history = await readHistory(client, { from: '2026-09-01', to: '2026-09-07' }, 2);
  assert.deepEqual(
    history.movements.map((m) => m.id),
    ['row1', 'row2'],
  );
  assert.equal(history.truncated, true);
});

test('una solicitud vencida no se confirma y el seguimiento consulta la misma operación', async () => {
  const start = Date.parse('2026-09-07T07:00:00Z');
  const quote = quoteFrom(
    { data: { id: 'one', amount: '5', expiresAt: '2026-09-07T07:05:00Z' } },
    'transfer',
    {},
    'Ana',
    start,
  );
  const calls = [];
  const client = {
    async call(name, args) {
      calls.push([name, args]);
      return { data: { status: calls.length === 1 ? 'awaiting_approval' : 'success' } };
    },
  };
  await assert.rejects(requestApproval(client, quote, false, start));
  await assert.rejects(requestApproval(client, quote, true, start + 900_000));
  assert.deepEqual(calls, []);
  const tracker = await requestApproval(client, quote, true, start);
  assert.equal((await reviewStatus(client, tracker)).status, 'success');
  assert.deepEqual(calls, [
    ['confirm_transfer', { transactionId: 'one' }],
    ['get_transaction', { transactionId: 'one' }],
  ]);
  assert.equal(approvalLink('https://belo.app.ejemplo.test/review'), null);
  assert.equal(approvalLink('https://bifrost.belo.app/review'), 'https://bifrost.belo.app/review');
});

test('los importes se muestran con al menos dos decimales sin perder precisión', () => {
  assert.equal(displayAmount('975'), '975.00');
  assert.equal(displayAmount('25.5'), '25.50');
  assert.equal(displayAmount('1000.00'), '1000.00');
  assert.equal(displayAmount('0.00012345'), '0.00012345');
  assert.equal(displayAmount('-12'), '-12.00');
  assert.equal(displayAmount('Importe sin confirmar'), 'Importe sin confirmar');
  assert.equal(displayAmount(undefined), undefined);
});

test('quoteFrom completa el débito de una conversión', () => {
  const now = Date.parse('2026-11-28T12:00:00Z');
  const quote = quoteFrom(
    { data: { id: 's1', baseAmount: '1', quoteAmount: '1000.00', expiresAt: '2026-11-28T12:05:00Z' } },
    'swap',
    { pairCode: 'USDT/ARGt', quoteCurrency: 'ARGt' },
    'USDT/ARGt',
    now,
  );
  assert.deepEqual(quote.debits, [{ currency: 'ARGt', amount: '1000.00' }]);
});

test('el consultor lleva a reglas y registro', () => {
  assert.equal(intent('Quiero poner un límite de gasto'), 'rules');
  assert.equal(intent('¿Qué decidió Milo? Mostrame el registro'), 'log');
  assert.equal(intent('Quiero pagar por Pix'), 'pay');
});

test('el consultor respeta el mes calendario, hoy y la intención negativa de pagar', () => {
  const today = new Date(2026, 10, 29, 14);
  assert.equal(intent('¿Cuánto gasté este mes?'), 'review');
  assert.equal(intent('No quiero pagar por Pix'), null);
  for (const [query, start] of [
    ['¿Cuánto gasté este mes?', new Date(2026, 10, 1)],
    ['¿Me llegó un cobro hoy?', new Date(2026, 10, 29)],
  ]) {
    const { days, period } = questionFilters(query);
    assert.deepEqual(range(days, today, period), { from: start.toISOString(), to: today.toISOString() });
  }
});

test('el historial diferencia una lista vacía, una parcial y una respuesta inválida', async () => {
  const getHistory = (data) => readHistory({ call: async () => ({ data }) }, {});
  assert.equal((await getHistory({ transactions: [] })).truncated, false);
  await assert.rejects(getHistory({ unexpected: true }), /historial/);
  await assert.rejects(getHistory([{ invalid: true }]), /historial/);
  const partial = await getHistory({ movements: [{ id: 'one' }, null] });
  assert.deepEqual(
    partial.movements.map(({ id }) => id),
    ['one'],
  );
  assert.equal(partial.truncated, true);
});
