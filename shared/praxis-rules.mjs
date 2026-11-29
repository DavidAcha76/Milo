import { amountParts, currencyCode, decimalMinor, fromMinor, plainAmount } from './belo-finance.mjs';
import { balanceAmount, balanceCode } from './praxis-plans.mjs';

const KINDS = ['pix','transfer','swap'];
const LIMITS = ['monthly','perOperation','keep'];
const kindNames = { pix:'pagos por Pix', transfer:'transferencias', swap:'conversiones' };
const units = (value) => decimalMinor(value) ?? 0n;
const floor = (value) => value > 0n ? value : 0n;
const money = (value, currency) => fromMinor(value) + ' ' + currency;

export function rulesFrom(value = {}) {
  const operations = Object.fromEntries(KINDS.map((kind) => [kind, value?.operations?.[kind] !== false]));
  const limits = {};
  for (const [code, limit] of Object.entries(value?.limits ?? {})) {
    const currency = currencyCode(code);
    if (!currency) continue;
    limits[currency] = Object.fromEntries(LIMITS.map((key) => [key, plainAmount(String(limit?.[key] ?? '')) ?? '']));
  }
  return { operations, limits };
}

function totals(debits) {
  const byCurrency = new Map();
  let unreadable = !debits.length;
  for (const debit of debits) {
    const [code, value] = amountParts(debit);
    const currency = currencyCode(code);
    if (!currency) { unreadable = true; continue; }
    const amount = decimalMinor(typeof value === 'string' ? value.trim() : value);
    const prior = byCurrency.has(currency) ? byCurrency.get(currency) : 0n;
    // An unreadable debit poisons its currency's total so a configured limit fails closed.
    byCurrency.set(currency, amount == null || prior == null ? null : prior + amount);
  }
  return { byCurrency, unreadable };
}

function balanceOf(balances, currency) {
  const row = balances.find((item) => currencyCode(balanceCode(item)) === currency);
  return row ? decimalMinor(String(balanceAmount(row) ?? '')) : null;
}

export function checkOperation({ rules, kind, debits, balances, spent = {}, reserved = {} }) {
  const checked = ['operation'];
  const reasons = [];
  const block = (rule, currency, max, message) => reasons.push({ rule, currency, max:max == null ? null : fromMinor(max),
    message:message + (max > 0n ? ' Podés pagar hasta ' + money(max, currency) + '.' : '') });
  if (!rules.operations[kind]) block('operation', null, null, 'Tus reglas no permiten ' + (kindNames[kind] ?? 'esta operación') + '.');
  const own = (map, currency) => units(Object.entries(map).find(([code]) => currencyCode(code) === currency)?.[1]);
  const { byCurrency, unreadable } = totals(debits);
  const limited = Object.values(rules.limits).some((limit) => LIMITS.some((key) => limit[key]));
  // Without a readable currency per debit, no limit can be applied, so any configured limit fails closed.
  if (limited && unreadable) block('debit', null, null, 'No pude leer qué saldos debita esta operación para comprobar tus límites.');
  for (const [currency, debit] of byCurrency) {
    const limit = rules.limits[currency];
    if (!limit) continue;
    const active = LIMITS.filter((key) => limit[key]);
    checked.push(...active.map((key) => key + ':' + currency));
    if (!active.length) continue;
    if (debit == null) { block('debit', currency, null, 'No pude leer el importe a debitar en ' + currency + '.'); continue; }
    if (limit.perOperation && debit > units(limit.perOperation)) {
      block('perOperation', currency, units(limit.perOperation), 'El tope por operación es ' + money(units(limit.perOperation), currency) +
        ' y esta operación debita ' + money(debit, currency) + '.');
    }
    if (limit.monthly) {
      const left = floor(units(limit.monthly) - own(spent, currency));
      if (debit > left) block('monthly', currency, left, 'Te quedan ' + money(left, currency) +
        ' del presupuesto del mes y esta operación debita ' + money(debit, currency) + '.');
    }
    if (limit.keep) {
      const balance = balanceOf(balances, currency);
      if (balance == null) { block('keep', currency, null, 'No pude leer tu saldo en ' + currency + ' para comprobar tu mínimo.'); continue; }
      const available = balance - own(reserved, currency);
      const after = available - debit;
      if (after < units(limit.keep)) block('keep', currency, floor(available - units(limit.keep)), 'Te quedarían ' + money(after, currency) +
        ' disponibles y tu mínimo es ' + money(units(limit.keep), currency) + '.');
    }
  }
  return { allowed:!reasons.length, checked, reasons };
}

const STATUSES = new Set(['blocked','requested','success','failed','expired']);
const MAX_DECISIONS = 200;
const kindText = { pix:'el Pix', transfer:'la transferencia' };
const ruleText = { operation:'operación habilitada', perOperation:'tope por operación', monthly:'presupuesto del mes', keep:'mínimo a conservar' };

// Payments titles a transfer "label · type" and a swap "Conversión A a B"; the log names who or what pair instead.
function decisionTitle(quote) {
  if (quote.kind === 'swap') return quote.args?.pairCode ?? quote.title ?? '';
  if (quote.kind !== 'transfer') return quote.title ?? '';
  const label = String(quote.title ?? '').split(' · ')[0];
  return label && label !== quote.args?.addressType ? label : quote.args?.address ?? label;
}

export function decisionEntry(quote, verdict, status, now = new Date()) {
  const debits = quote.debits.map((debit) => {
    const [code, amount] = amountParts(debit);
    return { currency:currencyCode(code), amount:String(amount ?? '') };
  }).filter((debit) => debit.currency);
  return { id:quote.id, at:now.toISOString(), kind:quote.kind, title:decisionTitle(quote),
    destination:quote.args?.address ?? quote.args?.pairCode ?? '', debits, checked:verdict.checked,
    reasons:verdict.reasons.map((reason) => reason.message), status };
}

export function decisionStatus(beloStatus) {
  if (beloStatus === 'success') return 'success';
  if (beloStatus === 'failed' || beloStatus === 'rejected') return 'failed';
  if (beloStatus === 'expired') return 'expired';
  return 'requested';
}

const counts = (item, now) => (item.status === 'requested' || item.status === 'success') &&
  new Date(item.at).getFullYear() === now.getFullYear() && new Date(item.at).getMonth() === now.getMonth();

// Trims the oldest entries that do not count toward this month's budget; entries that count are always kept, so the cap never frees budget.
export function recordDecision(list, entry, now = new Date()) {
  const next = [entry, ...list.filter((item) => item.id !== entry.id)];
  for (let i = next.length - 1; next.length > MAX_DECISIONS && i > 0; i--) if (!counts(next[i], now)) next.splice(i, 1);
  return next;
}

export function updateDecision(list, id, beloStatus) {
  const index = list.findIndex((item) => item.id === id);
  if (index < 0 || list[index].status === 'blocked') return list;
  const status = decisionStatus(beloStatus);
  if (list[index].status === status) return list;
  return list.map((item, i) => i === index ? { ...item, status } : item);
}

export function decisionsFrom(value) {
  if (!Array.isArray(value)) return [];
  return value.filter((item) => item && typeof item.id === 'string' && item.id && STATUSES.has(item.status) &&
    Array.isArray(item.debits) && Array.isArray(item.checked) && Array.isArray(item.reasons));
}

export function monthSpent(list, now = new Date()) {
  const spent = new Map();
  for (const item of list) {
    if (!counts(item, now)) continue;
    for (const debit of item.debits) spent.set(debit.currency, (spent.get(debit.currency) ?? 0n) + units(debit.amount));
  }
  return Object.fromEntries([...spent].map(([currency, amount]) => [currency, fromMinor(amount)]));
}

export function describeDecision(entry) {
  const what = (entry.kind === 'swap' ? 'la conversión ' : (kindText[entry.kind] ?? 'la operación') + ' a ') + entry.title + ' por ' +
    entry.debits.map((debit) => debit.amount + ' ' + debit.currency).join(' + ');
  if (entry.status === 'blocked') return ['Praxis bloqueó ' + what + '.', ...entry.reasons].join(' ');
  if (entry.status === 'success') return 'belo completó ' + what + '.';
  if (entry.status === 'failed') return 'belo rechazó o no completó ' + what + '.';
  if (entry.status === 'expired') return 'La aprobación de ' + what + ' venció.';
  const rules = [...new Set(entry.checked.map((key) => key.split(':')[0]))].filter((key) => ruleText[key]);
  const list = rules.length > 1 ? rules.map((key) => ruleText[key]).join(', ') : 'solo operación habilitada';
  return 'Solicitaste aprobación en belo para ' + what + '. Reglas comprobadas: ' + list + '.';
}
