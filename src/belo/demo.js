import * as Crypto from 'expo-crypto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { decimalMinor, fromMinor } from '../../shared/belo-finance.mjs';

const routes = [
  { currencyCode: 'USDC', network: 'base', value: '0x0000000000000000000000000000000000000001' },
  { currencyCode: 'USDC', network: 'ethereum', value: '0x0000000000000000000000000000000000000002' },
  { currencyCode: 'BRAt', network: 'arbitrum_one', value: '0x0000000000000000000000000000000000000003' },
];
const pix = {
  id: 'pix-demo',
  type: 'PIX_PAYOUT',
  direction: 'OUT',
  status: 'success',
  amount: '450.00',
  currency: 'BRL',
  metadata: { addressType: 'PIX', address: 'pix-demo@example.invalid' },
  receipt: {
    brlAmount: '450.00',
    counterparty: { name: 'Passeio Rio', pixKey: 'pix-demo@example.invalid' },
    debits: [{ currency: 'USDC', amount: '84.25' }],
    fee: { currency: 'USDC', amount: '1.10' },
    bankReference: 'DEMO-PIX-450',
  },
};
const outgoing = {
  id: 'send-demo',
  type: 'TRANSFER_SENT',
  status: 'success',
  amount: '30.00',
  currency: 'USDC',
  metadata: { address: 'ana.demo', addressType: 'BELOTAG' },
  receipt: {
    counterparty: { name: 'Ana', belotag: 'ana.demo' },
    debits: [{ currency: 'USDC', amount: '30.00' }],
    fee: '0.00',
  },
};
const incoming = {
  id: 'deposit-demo',
  type: 'CRYPTO_DEPOSIT',
  status: 'success',
  amount: '300.00',
  currency: 'USDC',
  receipt: { counterparty: { name: 'María' }, network: 'Base', transactionHash: 'DEMO-HASH' },
};
const refund = {
  id: 'refund-demo',
  type: 'REFUND',
  status: 'success',
  amount: '12.00',
  currency: 'USDC',
  receipt: { counterparty: { name: 'Ana' } },
};
const contacts = [
  { id: 'demo-contact', name: 'Ana', addresses: [{ addressType: 'BELOTAG', address: 'ana.demo' }] },
  { id: 'demo-luz', name: 'Luz', addresses: [{ addressType: 'BELOTAG', address: 'luz.demo' }] },
  { id: 'demo-leo', name: 'Leo', addresses: [{ addressType: 'BELOTAG', address: 'leo.demo' }] },
  { id: 'demo-elena', name: 'Elena', addresses: [{ addressType: 'BELOTAG', address: 'elena.demo' }] },
];
const demoIncome = (id, amount, name) => ({
  id,
  amount,
  currency: 'USDC',
  type: 'CRYPTO_DEPOSIT',
  status: 'success',
  receipt: { counterparty: { name }, network: 'Base', bankReference: id.toUpperCase() },
});
const projectIncome = demoIncome('anticipo-valentina', '600.00', 'Anticipo del estudio');
const familyIncome = demoIncome('aporte-familiar', '150.00', 'Aporte familiar');
const partialIncome = demoIncome('cobro-parcial', '1000.00', 'Cliente del estudio');
const previousFamily = {
  id: 'pago-familiar',
  amount: '900.00',
  currency: 'MEXt',
  type: 'TRANSFER_SENT',
  status: 'success',
  metadata: { address: 'elena.demo', addressType: 'BELOTAG' },
  receipt: { counterparty: { name: 'Elena', belotag: 'elena.demo' }, debits: [{ amount: '50', currency: 'USDC' }] },
};
const fxScale = { USDC: 100, USDT: 100, ARGt: 105000, BRAt: 540, BRL: 540, MEXt: 1800 };
const ledgerKey = 'praxis.demo.belo.ledger';
const vaults = [
  {
    id: 'travel-demo',
    name: 'Viaje',
    currencyCode: 'USDC',
    balance: '240.25',
    isYieldActive: true,
    rate: '3.00%',
    earned: { month: '0.60', total: '1.45' },
  },
  {
    id: 'reserve-demo',
    name: 'Reserva',
    currencyCode: 'USDC',
    balance: '80.00',
    isYieldActive: false,
    rate: '0.00%',
    earned: { month: '0.00', total: '0.00' },
  },
];
export function demoBelo(clock = () => new Date()) {
  const date = (days) => new Date(clock().getTime() - days * 86400000).toISOString();
  const history = [incoming, pix, outgoing, refund, projectIncome, familyIncome, partialIncome, previousFamily].map(
    (row, index) => ({ ...row, date: date(Math.min(index, 6)) }),
  );
  for (let month = 1; month <= 4; month++) {
    const when = clock();
    when.setDate(10);
    when.setMonth(when.getMonth() - month);
    const amount = String(210 + (month % 3) * 20);
    history.push({
      id: 'monthly-demo-' + month,
      status: 'success',
      direction: 'OUT',
      amount,
      currency: 'USDC',
      date: when.toISOString(),
      receipt: { counterparty: { name: 'Servicios del hogar' }, debits: [{ currency: 'USDC', amount }] },
    });
  }
  let balances = [
    { currency: 'USDC', balance: '1000.00', yield: { rate: '3.00%' }, earned: { month: '1.10' } },
    { currency: 'ARGt', balance: '120000.00' },
    { currency: 'BRAt', balance: '85.00' },
    { currency: 'MEXt', balance: '0.00' },
  ];
  const quotes = new Map();
  const waiting = new Map();
  let completed = new Map();
  let loading;
  const restoreLedger = () =>
    (loading ??= AsyncStorage.getItem(ledgerKey).then((stored) => {
      if (!stored) return;
      const value = JSON.parse(stored);
      if (Array.isArray(value.balances) && Array.isArray(value.completed)) {
        balances = value.balances;
        completed = new Map(value.completed.map((row) => [row.id, row]));
      }
    }));
  // Stands in for the person approving in the belo app: only then does the example balance move.
  async function settle(quote) {
    const debit = quote.debits[0];
    const held = decimalMinor(balances.find((row) => row.currency === debit.currency)?.balance) || 0n;
    if (held < decimalMinor(debit.amount)) throw new Error('El saldo de ejemplo cambió. Cotizá de nuevo.');
    let nextBalances = balances.map((row) =>
      row.currency === debit.currency ? { ...row, balance: fromMinor(held - decimalMinor(debit.amount)) } : row,
    );
    if (quote.kind === 'swap') {
      const target = nextBalances.find((row) => row.currency === quote.currency);
      if (target)
        nextBalances = nextBalances.map((row) =>
          row === target ? { ...row, balance: fromMinor(decimalMinor(row.balance) + decimalMinor(quote.amount)) } : row,
        );
      else nextBalances = [...nextBalances, { currency: quote.currency, balance: quote.amount }];
    }
    const transaction = {
      id: quote.id,
      date: date(0),
      type: quote.kind === 'swap' ? 'SWAP' : quote.kind === 'pix' ? 'PIX_PAYOUT' : 'TRANSFER_SENT',
      status: 'success',
      amount: quote.amount,
      currency: quote.currency,
      metadata: { address: quote.address, addressType: quote.addressType },
      receipt: {
        counterparty: { name: quote.recipientName },
        debits: quote.debits,
        fee: quote.fee,
        bankReference: quote.id.toUpperCase(),
      },
    };
    await AsyncStorage.setItem(
      ledgerKey,
      JSON.stringify({ balances: nextBalances, completed: [...completed.values(), transaction] }),
    );
    balances = nextBalances;
    completed.set(quote.id, transaction);
  }
  return {
    live: false,
    async approve(id) {
      await restoreLedger();
      const quote = waiting.get(id);
      if (!quote) throw new Error('No hay una operación de ejemplo esperando aprobación.');
      await settle(quote);
      waiting.delete(id);
    },
    scopes: ['transfers:initiate', 'pix:read', 'pix:write', 'swaps:execute'],
    async call(name, args = {}) {
      await restoreLedger();
      switch (name) {
        case 'get_deposit_addresses':
          return { data: routes.filter((r) => !args.currency || r.currencyCode === args.currency) };
        case 'get_balances':
          return { data: balances };
        case 'list_transactions': {
          const matches = [...completed.values(), ...history].filter(
            (r) =>
              (!args.currency || args.currency === r.currency) &&
              (!args.from || r.date >= args.from) &&
              (!args.to || r.date <= args.to),
          );
          return { data: matches, pagination: { nextPage: null, total: matches.length } };
        }
        case 'get_transaction':
          if (waiting.has(args.transactionId)) return { data: { id: args.transactionId, status: 'awaiting_approval' } };
          return { data: completed.get(args.transactionId) ?? history.find((r) => r.id === args.transactionId) };
        case 'list_contacts':
          return {
            data: contacts.filter((row) => !args.search || row.name.toLowerCase().includes(args.search.toLowerCase())),
          };
        case 'get_contact':
          return { data: contacts.find((row) => row.id === args.contactId) };
        case 'list_vaults':
          return { data: vaults };
        case 'get_vault':
          return { data: vaults.find((v) => v.id === args.vaultId) };
        case 'get_transfer_networks':
          return { data: [{ addressType: 'BELOTAG', available: true, minAmount: '1', maxAmount: '100000', fee: '0' }] };
        case 'get_pix_payout_price':
          return { data: { price: '5.35', pairCode: 'USDC/BRL' } };
        case 'find_pix_recipient':
          return { data: { name: 'Passeio Rio' } };
        case 'accept_pix_payout_terms':
          return { data: { requestId: 'terms-demo', status: 'success' } };
        case 'preview_transfer':
        case 'preview_pix_payout':
        case 'preview_swap': {
          const id = 'quote-demo-' + Crypto.randomUUID();
          const kind = name === 'preview_pix_payout' ? 'pix' : name === 'preview_swap' ? 'swap' : 'transfer';
          const currency = kind === 'pix' ? 'BRL' : kind === 'swap' ? args.pairCode.split('/')[0] : args.currency;
          const debited = kind === 'swap' ? args.quoteCurrency : ['BRL', 'MEXt'].includes(currency) ? 'USDC' : currency;
          const desired = decimalMinor(args.amount ?? args.quoteAmount);
          if (!(desired > 0n)) throw new Error('Revisá el importe de la demo.');
          const sourceUnits =
            kind === 'swap' || debited === currency ? desired : (desired * 100n) / BigInt(fxScale[currency]);
          const available = decimalMinor(balances.find((row) => row.currency === debited)?.balance) || 0n;
          if (sourceUnits > available) throw new Error('El saldo de ejemplo no alcanza.');
          const targetUnits =
            kind === 'swap' ? (desired * BigInt(fxScale[currency] ?? 100)) / BigInt(fxScale[debited] ?? 100) : desired;
          const data = {
            id,
            expiresAt: new Date(clock().getTime() + 180000).toISOString(),
            kind,
            currency,
            address: args.address,
            addressType: kind === 'pix' ? 'PIX' : args.addressType,
            amount: fromMinor(targetUnits),
            brlAmount: args.amount,
            recipientName:
              contacts.find((row) => row.addresses[0].address === args.address)?.name ??
              (kind === 'pix' ? 'Destino Pix de prueba' : 'Destino de prueba'),
            baseAmount: fromMinor(targetUnits),
            quoteAmount: args.quoteAmount,
            fee: { amount: '0.00', currency: debited },
            debits: [{ amount: fromMinor(sourceUnits), currency: debited }],
          };
          quotes.set(id, data);
          return { data };
        }
        case 'confirm_transfer':
        case 'confirm_pix_payout':
        case 'confirm_swap': {
          const quote = quotes.get(args.transactionId);
          if (!quote) throw new Error('La cotización de ejemplo venció.');
          if (completed.has(quote.id)) return { data: { id: quote.id, status: 'success' } };
          const debit = quote.debits[0];
          const held = decimalMinor(balances.find((row) => row.currency === debit.currency)?.balance) || 0n;
          if (held < decimalMinor(debit.amount)) throw new Error('El saldo de ejemplo cambió. Cotizá de nuevo.');
          waiting.set(quote.id, quote);
          return { data: { id: quote.id, status: 'awaiting_approval' } };
        }
        default:
          throw new Error('Herramienta fuera del catálogo de ejemplo.');
      }
    },
  };
}
