export const labels = {
  unknown: 'Por clasificar',
  income: 'Ingreso por trabajo',
  deposit: 'Depósito',
  reward: 'Rendimiento',
  refund: 'Reintegro recibido',
  home: 'Vivienda y servicios',
  food: 'Alimentación',
  transit: 'Transporte',
  health: 'Salud',
  work: 'Trabajo y herramientas',
  travel: 'Viaje',
  family: 'Apoyo familiar',
  personal: 'Gasto personal',
  exchange: 'Conversión de moneda',
  own: 'Movimiento entre cuentas propias',
};
export const essential = new Set(['home', 'food', 'transit', 'health']);
export const outCategories = ['home', 'food', 'transit', 'health', 'work', 'travel', 'family', 'personal', 'own'];
export const inCategories = ['income', 'deposit', 'reward', 'refund', 'own'];

export function decimalMinor(value, precision = 18) {
  if (typeof value !== 'string' || !/^\d{1,22}(\.\d{1,18})?$/.test(value)) return null;
  const [whole, fraction = ''] = value.split('.');
  if (fraction.length > precision) return null;
  return BigInt(whole + fraction.padEnd(precision, '0'));
}
export function plainAmount(value, precision = 18) {
  const minor = typeof value === 'string' ? decimalMinor(value.trim().replace(',', '.'), precision) : null;
  return minor > 0n ? fromMinor(minor, precision) : null;
}
export function fromMinor(value, precision = 18) {
  const base = 10n ** BigInt(precision);
  const abs = value < 0n ? -value : value;
  const fraction = (abs % base).toString().padStart(precision, '0').replace(/0+$/, '');
  return (value < 0n ? '-' : '') + abs / base + (fraction ? '.' + fraction : '');
}
export function displayAmount(value) {
  if (typeof value !== 'string' || !/^-?\d+(\.\d+)?$/.test(value)) return value;
  const [whole, fraction = ''] = value.split('.');
  return whole + '.' + fraction.padEnd(2, '0');
}

const normalize = (value) =>
  String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_');
const twinCodes = { ARGT: 'ARGt', BRAT: 'BRAt', MEXT: 'MEXt', BOLT: 'BOLt', COLT: 'COLt', PERT: 'PERt', CHLT: 'CHLt' };
const networkAliases = {
  ARBITRUMONE: 'ARBITRUM',
  POLYGONPOS: 'POLYGON',
  MATIC: 'POLYGON',
  ETH: 'ETHEREUM',
  AVALANCHECCHAIN: 'AVALANCHE',
  AVAXC: 'AVALANCHE',
  OPTIMISMMAINNET: 'OPTIMISM',
  OPMAINNET: 'OPTIMISM',
  BNBCHAIN: 'BSC',
  BNBSMARTCHAIN: 'BSC',
  BEP20: 'BSC',
  TRX: 'TRON',
  TRC20: 'TRON',
  BTC: 'BITCOIN',
  BITCOINBECH32: 'BITCOIN',
  BITCOINP2PKH: 'BITCOIN',
};
export function currencyCode(value) {
  const code = String(value ?? '')
    .trim()
    .toUpperCase();
  return code === 'ARS' ? 'ARGt' : (twinCodes[code] ?? code);
}
export function networkKey(value) {
  const key = typeof value === 'string' ? value.toUpperCase().replace(/[^A-Z0-9]/g, '') : '';
  return networkAliases[key] ?? key;
}
export function movementNetwork(movement) {
  return (
    [movement.receipt?.network, movement.metadata?.network, movement.network]
      .map((item) => (typeof item === 'string' ? item : (item?.code ?? item?.name)))
      .find((name) => typeof name === 'string' && name.trim()) || ''
  );
}

const typeFields = [
  'direction',
  'flow',
  'transactionDirection',
  'entryType',
  'type',
  'kind',
  'transactionType',
  'category',
  'operation',
];
const credit = new Set([
  'IN',
  'INCOMING',
  'CREDIT',
  'RECEIVED',
  'INCOME',
  'DEPOSIT',
  'CRYPTO_DEPOSIT',
  'INCOMING_TRANSFER',
  'TRANSFER_RECEIVED',
  'TRANSFER_IN',
  'REWARD',
  'YIELD',
  'INTEREST',
  'CASHBACK',
  'REFUND',
]);
const debit = new Set([
  'OUT',
  'OUTGOING',
  'DEBIT',
  'SENT',
  'WITHDRAWAL',
  'CASH_OUT',
  'PAYOUT',
  'PIX_PAYOUT',
  'PIX_WITHDRAWAL',
  'TRANSFER_SENT',
  'OUTGOING_TRANSFER',
  'TRANSFER_OUT',
  'PIX',
  'CRYPTO_WITHDRAWAL',
  'PAYMENT',
]);
const conversions = new Set(['SWAP', 'EXCHANGE', 'CONVERSION', 'TRADE', 'CURRENCY_EXCHANGE']);
const ownTiers = new Set(['SELF', 'OWN']);
export function getMovement(raw) {
  if (!raw || typeof raw.id !== 'string' || !raw.id) return null;
  const receipt = raw.receipt && typeof raw.receipt === 'object' ? raw.receipt : {};
  const fields = typeFields.map((key) => normalize(raw[key]));
  const debits = Array.isArray(receipt.debits) ? receipt.debits : [];
  const amount = raw.amount ?? raw.netAmount ?? receipt.amount;
  const currency = raw.currencyCode ?? raw.currency ?? raw.asset;
  const cp = receipt.counterparty ?? raw.counterparty;
  const has = (set) => fields.some((key) => set.has(key));
  const pix =
    fields.some((key) => ['PIX', 'PIX_PAYOUT', 'PIX_WITHDRAWAL'].includes(key)) ||
    /^PIX(?:_|$)/.test(normalize(raw.metadata?.addressType));
  const internal = ownTiers.has(normalize(cp?.tier)) || ownTiers.has(normalize(raw.metadata?.tier));
  const direction = fields.slice(0, 4).find((value) => credit.has(value) || debit.has(value));
  const fallback = has(credit) === has(debit) ? (pix || debits.length ? 'out' : 'unknown') : has(credit) ? 'in' : 'out';
  const kind =
    has(conversions) || (raw.metadata?.pairCode && !pix && !has(credit) && !has(debit))
      ? 'exchange'
      : internal
        ? 'own'
        : direction
          ? credit.has(direction)
            ? 'in'
            : 'out'
          : fallback;
  return {
    id: raw.id,
    amount,
    currency,
    kind,
    pix,
    fields,
    receipt,
    metadata: raw.metadata || {},
    network: raw.network,
    date: raw.completedAt ?? raw.createdAt ?? raw.date ?? raw.timestamp,
    who: cp?.name ?? cp?.belotag ?? raw.recipientName ?? raw.senderName ?? '',
    status: String(raw.status ?? '').toLowerCase(),
    approval: raw.approval,
  };
}

export function merchantCategoryKey(movement) {
  if (!movement?.who?.trim() || !['in', 'out'].includes(movement.kind)) return null;
  return movement.kind + ':' + normalize(movement.who);
}
export function tagsFor(movements, settings) {
  const tags = { ...settings.tags };
  for (const movement of movements) {
    const key = merchantCategoryKey(movement);
    if (key && !Object.hasOwn(tags, movement.id) && settings.merchantRules?.[key]) {
      tags[movement.id] = settings.merchantRules[key].category;
    }
  }
  return tags;
}

export function category(movement, overrides = {}) {
  const saved = Object.hasOwn(overrides, movement.id) && overrides[movement.id];
  if (Object.hasOwn(labels, saved)) return saved;
  if (['own', 'exchange'].includes(movement.kind)) return movement.kind;
  const fields = new Set(movement.fields);
  if (movement.kind === 'in') {
    if (['REWARD', 'YIELD', 'INTEREST', 'CASHBACK'].some((code) => fields.has(code))) return 'reward';
    if (fields.has('REFUND')) return 'refund';
    if ([...fields].some((code) => code.includes('DEPOSIT'))) return 'deposit';
  }
  if (movement.kind === 'out') {
    const words = normalize(movement.who + ' ' + (movement.metadata.category ?? '')).replace(/_/g, ' ');
    const signals = /** @type {[string, RegExp][]} */ ([
      ['home', /\b(ALQUILER|ELECTRICIDAD|SERVICIOS DEL HOGAR)\b/],
      ['food', /\b(SUPERMERCADO|ALMACEN|RESTAURANTE)\b/],
      ['transit', /\b(TAXI|ESTACIONAMIENTO|TRANSPORTE)\b/],
      ['health', /\b(FARMACIA|HOSPITAL|CLINICA)\b/],
      ['work', /\b(SOFTWARE|COWORKING|LICENCIA)\b/],
    ]);
    const match = signals.filter(([, pattern]) => pattern.test(words));
    if (match.length === 1) return match[0][0];
  }
  return 'unknown';
}

export function matchingMovements(
  movements,
  { text = '', mode = 'all', currency = '', amount = '', network = '' } = {},
) {
  const words = normalize(text).split('_').filter(Boolean);
  const expected = decimalMinor(amount);
  return movements.filter((row) => {
    if (mode === 'in' && row.kind !== 'in') return false;
    if (mode === 'pix' && (!row.pix || row.kind !== 'out')) return false;
    if (mode === 'out' && row.kind !== 'out') return false;
    if (currency && currencyCode(row.currency) !== currencyCode(currency)) return false;
    if (network && networkKey(movementNetwork(row)) !== networkKey(network)) return false;
    const haystack = normalize(
      [row.who, row.id, row.metadata.address, row.metadata.transactionHash, row.receipt.bankReference].join(' '),
    );
    return (
      words.every((word) => haystack.includes(word)) && (expected == null || decimalMinor(row.amount) === expected)
    );
  });
}

function add(target, currency, value) {
  const units = decimalMinor(value);
  if (units != null && typeof currency === 'string' && /^[A-Z][a-zA-Z0-9.]{1,11}$/.test(currency)) {
    target[currency] = (target[currency] || 0n) + units;
  }
}
function parts(value, fallbackCurrency) {
  if (value && typeof value === 'object')
    return [value.currencyCode ?? value.currency ?? fallbackCurrency, value.amount ?? value.value];
  return [fallbackCurrency, value];
}
export function summarize(movements, categories = {}) {
  const result = { income: {}, sent: {}, fees: {}, categories: {}, unknown: 0, pending: 0, debitFallback: 0 };
  for (const row of movements) {
    if (['pending', 'awaiting_approval'].includes(row.status)) result.pending++;
    if (row.status !== 'success') continue;
    const type = category(row, categories);
    if (type === 'own' || row.kind === 'own') continue;
    if (row.kind === 'unknown') result.unknown++;
    if (row.kind === 'in') add(result.income, row.currency, row.amount);
    if (row.kind === 'out') {
      const debits = Array.isArray(row.receipt.debits) ? row.receipt.debits : [];
      const bucket = (result.categories[type] ||= {});
      if (debits.length)
        for (const entry of debits) {
          const [currency, amount] = parts(entry, null);
          add(result.sent, currency, amount);
          add(bucket, currency, amount);
        }
      else {
        result.debitFallback++;
        add(result.sent, row.currency, row.amount);
        add(bucket, row.currency, row.amount);
      }
    }
    if (row.receipt.fee != null) add(result.fees, ...parts(row.receipt.fee, row.receipt.feeCurrency ?? row.currency));
  }
  const serial = (bucket) => Object.fromEntries(Object.entries(bucket).map(([k, v]) => [k, fromMinor(v)]));
  return {
    ...result,
    income: serial(result.income),
    sent: serial(result.sent),
    fees: serial(result.fees),
    categories: Object.fromEntries(Object.entries(result.categories).map(([k, v]) => [k, serial(v)])),
  };
}

export function splitPix(amount, count, weights = []) {
  const cents = decimalMinor(amount, 2);
  if (!(cents > 0n) || !Number.isInteger(count) || count < 2 || count > 20) return null;
  const ratios = weights.length ? weights.map((weight) => decimalMinor(weight, 2)) : Array(count).fill(1n);
  if (ratios.length !== count || ratios.some((weight) => !(weight > 0n))) return null;
  const total = ratios.reduce((a, b) => a + b, 0n);
  const shares = ratios.map((weight, index) => ({
    index,
    units: (cents * weight) / total,
    rem: (cents * weight) % total,
  }));
  const left = cents - shares.reduce((sum, row) => sum + row.units, 0n);
  shares.sort((a, b) => (a.rem === b.rem ? a.index - b.index : a.rem > b.rem ? -1 : 1));
  for (let i = 0; i < Number(left); i++) shares[i].units++;
  shares.sort((a, b) => a.index - b.index);
  return { shares: shares.map((row) => fromMinor(row.units, 2)), refundable: fromMinor(cents - shares[0].units, 2) };
}

export function amountParts(value, fallback) {
  return parts(value, fallback);
}
export function pixAmount(movement) {
  const receipt = movement.receipt;
  const valid = (v) => (decimalMinor(v, 2) > 0n ? v : null);
  if (normalize(movement.currency) === 'BRL') return valid(movement.amount);
  if (decimalMinor(receipt.brlAmount, 2) > 0n) return receipt.brlAmount;
  if (decimalMinor(movement.metadata.brlAmount, 2) > 0n) return movement.metadata.brlAmount;
  for (const leg of [
    receipt.amount,
    receipt.netAmount,
    receipt.conversion?.to,
    receipt.conversion?.target,
    receipt.conversion?.quote,
  ]) {
    if (typeof leg === 'object' && leg) {
      const [currency, amount] = parts(leg, null);
      if (normalize(currency) === 'BRL' && valid(amount)) return amount;
    }
  }
  return null;
}
