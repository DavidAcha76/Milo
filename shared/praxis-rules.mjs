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
  for (const debit of debits) {
    const [code, value] = amountParts(debit);
    const currency = currencyCode(code);
    if (!currency) continue;
    const amount = decimalMinor(typeof value === 'string' ? value.trim() : value);
    const prior = byCurrency.has(currency) ? byCurrency.get(currency) : 0n;
    // An unreadable debit poisons its currency's total so a configured limit fails closed.
    byCurrency.set(currency, amount == null || prior == null ? null : prior + amount);
  }
  return byCurrency;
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
  for (const [currency, debit] of totals(debits)) {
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
