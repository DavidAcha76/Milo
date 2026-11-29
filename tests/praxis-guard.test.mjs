import test from 'node:test';
import assert from 'node:assert/strict';
import { guardClient } from '../shared/praxis-guard.mjs';
import { bookFrom } from '../shared/praxis-plans.mjs';
import { rulesFrom } from '../shared/praxis-rules.mjs';

function setup(limits = {}, { balancesFail = false } = {}) {
  const calls = [];
  const state = { rules: rulesFrom({ limits }), decisions: [], book: bookFrom() };
  let writes = Promise.resolve();
  let next = 0;
  const base = {
    live: true,
    scopes: ['pix:write'],
    async call(name, args = {}) {
      calls.push([name, args]);
      if (name === 'get_balances') {
        if (balancesFail || state.balancesFail) throw new Error('sin conexión');
        return { data: [{ currency: 'USDC', balance: state.balance ?? '500' }] };
      }
      if (name === 'preview_pix_payout')
        return {
          data: {
            id: 'q' + ++next,
            brlAmount: '648',
            recipientName: 'Ana',
            expiresAt: new Date(Date.now() + 600_000).toISOString(),
            debits: [{ currency: 'USDC', amount: args.amount }],
          },
        };
      if (name === 'confirm_pix_payout') {
        if (state.loseResponse) throw new Error('respuesta perdida');
        return { data: { status: 'awaiting_approval' } };
      }
      if (name === 'get_transaction') {
        return {
          data: { id: state.transactionId ?? args.transactionId, status: state.transactionStatus ?? 'success' },
        };
      }
      return { data: null };
    },
  };
  const store = {
    read: async () => state,
    write(update) {
      const write = writes.then(async () => Object.assign(state, await update(state)));
      writes = write.catch(() => {});
      return write;
    },
  };
  const confirms = () => calls.filter(([name, args]) => name === 'confirm_pix_payout' && !args.waitForApproval).length;
  return { client: guardClient(base, store), newClient: () => guardClient(base, store), state, confirms, calls };
}
const preview = async (client, amount) => {
  await client.call('preview_pix_payout', { address: 'ana@pix', amount });
};
const quote = (id, amount) => ({
  id,
  kind: 'pix',
  title: 'Ana',
  args: { address: 'ana@pix' },
  debits: [{ currency: 'USDC', amount }],
});

test('bloquea el caso del jurado', async () => {
  const { client, state, confirms } = setup({ USDC: { keep: '100' } });
  await preview(client, '200');
  const verdict = await client.check(quote('q1', '200'), {
    balances: [{ currency: 'USDC', balance: '500' }],
    reserved: { USDC: '270' },
  });
  assert.equal(verdict.allowed, false);
  await assert.rejects(client.call('confirm_pix_payout', { transactionId: 'q1' }), /Podés pagar hasta 130 USDC\./);
  assert.equal(confirms(), 0);
  assert.equal(state.decisions.length, 1);
  assert.equal(state.decisions[0].status, 'blocked');
});

test('permite y registra', async () => {
  const { client, state, confirms } = setup();
  await preview(client, '200');
  await client.call('confirm_pix_payout', { transactionId: 'q1' });
  assert.equal(confirms(), 1);
  assert.equal(state.decisions[0].status, 'requested');
  assert.equal(state.decisions[0].title, 'Ana');
});

test('cotización desconocida', async () => {
  const { client, confirms } = setup();
  await assert.rejects(client.call('confirm_pix_payout', { transactionId: 'q9' }), {
    message: 'Praxis no reconoce esta cotización. Cotizá de nuevo.',
  });
  assert.equal(confirms(), 0);
});

test('el seguimiento usa confirmación solo para solicitudes conocidas', async () => {
  const { client, calls } = setup();
  await client.call('confirm_pix_payout', { transactionId: 'q9', waitForApproval: true });
  assert.deepEqual(calls.at(-1), ['get_transaction', { transactionId: 'q9' }]);
  await preview(client, '10');
  await client.call('confirm_pix_payout', { transactionId: 'q1' });
  await client.call('confirm_pix_payout', { transactionId: 'q1', waitForApproval: true });
  assert.deepEqual(calls.at(-1), ['confirm_pix_payout', { transactionId: 'q1', waitForApproval: true }]);
});

test('saldo que falla', async () => {
  const { client, confirms } = setup({}, { balancesFail: true });
  await preview(client, '10');
  await assert.rejects(client.call('confirm_pix_payout', { transactionId: 'q1' }), /sin conexión/);
  assert.equal(confirms(), 0);
});

test('get_transaction actualiza', async () => {
  const { client, state } = setup();
  await preview(client, '10');
  await client.call('confirm_pix_payout', { transactionId: 'q1' });
  await client.call('get_transaction', { transactionId: 'q1' });
  assert.equal(state.decisions[0].status, 'success');
});

test('presupuesto entre operaciones', async () => {
  const { client, state, confirms } = setup({ USDC: { monthly: '300' } });
  await preview(client, '200');
  await client.call('confirm_pix_payout', { transactionId: 'q1' });
  await preview(client, '200');
  await assert.rejects(client.call('confirm_pix_payout', { transactionId: 'q2' }), /Podés pagar hasta 100 USDC\./);
  assert.equal(confirms(), 1);
  assert.deepEqual(
    state.decisions.map((entry) => entry.status),
    ['blocked', 'requested'],
  );
});

test('conserva propiedades', () => {
  const base = { live: true, scopes: ['a'], call: async () => null };
  const client = guardClient(base, { read: async () => ({}), write: async () => {} });
  assert.equal(client.live, true);
  assert.deepEqual(client.scopes, ['a']);
});

test('un bloqueo se distingue de un error de belo', async () => {
  const { client } = setup({ USDC: { perOperation: '5' } });
  await preview(client, '10');
  await assert.rejects(client.call('confirm_pix_payout', { transactionId: 'q1' }), { name: 'PraxisBlocked' });
  await assert.rejects(client.call('confirm_pix_payout', { transactionId: 'q9' }), { name: 'PraxisBlocked' });
});

test('reglas que no se pueden leer bloquean', async () => {
  let confirms = 0;
  const broken = guardClient(
    {
      live: true,
      call: async (name, _args) =>
        name === 'get_balances'
          ? { data: [{ currency: 'USDC', balance: '500' }] }
          : name === 'preview_pix_payout'
            ? {
                data: {
                  id: 'z1',
                  brlAmount: '1',
                  recipientName: 'Ana',
                  expiresAt: new Date(Date.now() + 600_000).toISOString(),
                  debits: [{ currency: 'USDC', amount: '1' }],
                },
              }
            : (confirms++, { data: { status: 'awaiting_approval' } }),
    },
    {
      write: async () => {
        throw new Error('Praxis no pudo cargar tus reglas.');
      },
    },
  );
  await broken.call('preview_pix_payout', { address: 'ana@pix', amount: '1' });
  await assert.rejects(broken.call('confirm_pix_payout', { transactionId: 'z1' }), /no pudo cargar tus reglas/);
  assert.equal(confirms, 0);
});

test('check comprueba sin pedir aprobación', async () => {
  const { client, confirms, state } = setup({ USDC: { perOperation: '50' } });
  await preview(client, '80');
  const verdict = await client.check(quote('q1', '80'), { balances: [{ currency: 'USDC', balance: '500' }] });
  assert.match(verdict.reasons[0].message, /Podés pagar hasta 50 USDC/);
  assert.equal(confirms(), 0);
  assert.equal(state.decisions[0].status, 'blocked');
});

test('comprobación y reserva del presupuesto se comparten entre instancias', async () => {
  const { client, newClient, state, confirms } = setup({ USDC: { monthly: '100' } });
  const second = newClient();
  await preview(client, '75');
  await preview(second, '75');
  const outcomes = await Promise.allSettled([
    client.call('confirm_pix_payout', { transactionId: 'q1' }),
    second.call('confirm_pix_payout', { transactionId: 'q2' }),
  ]);
  assert.equal(confirms(), 1);
  assert.equal(outcomes[0].status, 'fulfilled');
  assert.match(outcomes[1].reason.message, /Podés pagar hasta 25 USDC/);
  assert.deepEqual(
    state.decisions.map((entry) => entry.status),
    ['blocked', 'requested'],
  );
});

test('las solicitudes pendientes reservan saldo para respetar el mínimo', async () => {
  const { client, newClient, confirms } = setup({ USDC: { keep: '350' } });
  const second = newClient();
  await preview(client, '100');
  await preview(second, '100');
  await client.call('confirm_pix_payout', { transactionId: 'q1' });
  await assert.rejects(second.call('confirm_pix_payout', { transactionId: 'q2' }), /Podés pagar hasta 50 USDC/);
  assert.equal(confirms(), 1);
});

test('una respuesta perdida se concilia por el mismo id y un estado tardío no lo reabre', async () => {
  const { client, newClient, state, confirms } = setup();
  const restarted = newClient();
  state.loseResponse = true;
  await preview(client, '10');
  await assert.rejects(client.call('confirm_pix_payout', { transactionId: 'q1' }), /respuesta perdida/);
  assert.equal(state.decisions[0].status, 'requested');
  await assert.rejects(client.call('confirm_pix_payout', { transactionId: 'q1' }), /Ya existe una solicitud/);
  assert.equal(confirms(), 1);
  state.transactionId = 'otro-id';
  await assert.rejects(restarted.call('get_transaction', { transactionId: 'q1' }), /comprobante solicitado/);
  assert.equal(state.decisions[0].status, 'requested');
  delete state.transactionId;
  await restarted.call('get_transaction', { transactionId: 'q1' });
  state.transactionStatus = 'pending';
  await restarted.call('get_transaction', { transactionId: 'q1' });
  assert.equal(state.decisions[0].status, 'success');
});

test('la reserva del plan y la decisión se guardan en la misma operación local', async () => {
  const { client, state, confirms } = setup({ USDC: { monthly: '100' } });
  const context = { ref: { type: 'remittance', id: 'deposit' }, label: 'Remesa', amount: '648', currency: 'BRL' };
  await preview(client, '75');
  await client.check(quote('q1', '75'), { balances: [{ currency: 'USDC', balance: '500' }], context });
  state.rules = rulesFrom({ limits: { USDC: { monthly: '50' } } });
  await assert.rejects(client.call('confirm_pix_payout', { transactionId: 'q1' }), /quedan 50 USDC/);
  assert.deepEqual(state.book.payments, []);
  assert.equal(confirms(), 0);
  state.rules = rulesFrom({ limits: { USDC: { monthly: '100' } } });
  await client.call('confirm_pix_payout', { transactionId: 'q1' });
  assert.equal(state.book.payments[0].id, state.decisions[0].id);
  assert.equal(state.book.payments[0].status, 'requested');
  assert.equal(state.decisions[0].status, 'requested');
});

test('al liquidarse vuelve a leer el saldo real una sola vez', async () => {
  const { client, state, calls } = setup({ USDC: { keep: '100' } });
  await preview(client, '10');
  await client.call('confirm_pix_payout', { transactionId: 'q1' });
  assert.deepEqual(state.decisions[0].left, [{ currency: 'USDC', amount: '490' }]);
  assert.equal(state.decisions[0].leftSettled, undefined);
  state.balance = '487.5';
  await client.call('get_transaction', { transactionId: 'q1' });
  assert.deepEqual(state.decisions[0].left, [{ currency: 'USDC', amount: '487.5' }]);
  assert.equal(state.decisions[0].leftSettled, true);
  const reads = calls.filter(([name]) => name === 'get_balances').length;
  await client.call('get_transaction', { transactionId: 'q1' });
  assert.equal(calls.filter(([name]) => name === 'get_balances').length, reads);
});

test('si el saldo no se puede releer queda el estimado y reintenta', async () => {
  const { client, state } = setup();
  await preview(client, '10');
  await client.call('confirm_pix_payout', { transactionId: 'q1' });
  state.balancesFail = true;
  const result = await client.call('get_transaction', { transactionId: 'q1' });
  assert.equal(result.data.status, 'success');
  assert.equal(state.decisions[0].status, 'success');
  assert.equal(state.decisions[0].leftSettled, undefined);
  state.balancesFail = false;
  state.balance = '480';
  await client.call('get_transaction', { transactionId: 'q1' });
  assert.deepEqual(state.decisions[0].left, [{ currency: 'USDC', amount: '480' }]);
});
