import { amountParts, currencyCode, decimalMinor, fromMinor, plainAmount } from './belo-finance.mjs';
import { balanceAmount, balanceCode } from './praxis-plans.mjs';

const KINDS = ['pix', 'transfer', 'swap'];
const LIMITS = ['monthly', 'perOperation', 'keep'];
const kindNames = { pix: 'pagos por Pix', transfer: 'transferencias', swap: 'conversiones' };
const units = (value) => decimalMinor(value) ?? 0n;
const floor = (value) => (value > 0n ? value : 0n);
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
    if (!currency) {
      unreadable = true;
      continue;
    }
    const amount = decimalMinor(typeof value === 'string' ? value.trim() : value);
    const prior = byCurrency.has(currency) ? byCurrency.get(currency) : 0n;
    byCurrency.set(currency, amount == null || prior == null ? null : prior + amount);
  }
  return { byCurrency, unreadable };
}

function balanceOf(balances, currency) {
  const row = balances.find((item) => currencyCode(balanceCode(item)) === currency);
  return row ? decimalMinor(String(balanceAmount(row) ?? '')) : null;
}

export function checkOperation({ rules, kind, debits, balances, spent = {}, reserved = {}, pending = {} }) {
  const checked = ['operation'];
  const reasons = [];
  const allowedBy = ['operación habilitada'];
  const left = [];
  const block = (rule, currency, max, message) =>
    reasons.push({
      rule,
      currency,
      max: max == null ? null : fromMinor(max),
      message: message + (max > 0n ? ' Podés pagar hasta ' + money(max, currency) + '.' : ''),
    });
  if (!rules.operations[kind])
    block('operation', null, null, 'Tus reglas no permiten ' + (kindNames[kind] ?? 'esta operación') + '.');
  const own = (map, currency) => units(Object.entries(map).find(([code]) => currencyCode(code) === currency)?.[1]);
  const { byCurrency, unreadable } = totals(debits);
  const limited = Object.values(rules.limits).some((limit) => LIMITS.some((key) => limit[key]));
  if (limited && unreadable)
    block('debit', null, null, 'No pude leer qué saldos debita esta operación para comprobar tus límites.');
  for (const [currency, debit] of byCurrency) {
    const balance = balanceOf(balances, currency);
    if (balance != null && debit != null) left.push({ currency, amount: fromMinor(balance - debit) });
    const limit = rules.limits[currency];
    if (!limit) continue;
    const active = LIMITS.filter((key) => limit[key]);
    checked.push(...active.map((key) => key + ':' + currency));
    if (!active.length) continue;
    if (debit == null) {
      block('debit', currency, null, 'No pude leer el importe a debitar en ' + currency + '.');
      continue;
    }
    if (limit.perOperation) {
      if (debit > units(limit.perOperation))
        block(
          'perOperation',
          currency,
          units(limit.perOperation),
          'El tope por operación es ' +
            money(units(limit.perOperation), currency) +
            ' y esta operación debita ' +
            money(debit, currency) +
            '.',
        );
      else allowedBy.push('tope por operación de ' + money(units(limit.perOperation), currency));
    }
    if (limit.monthly) {
      const budget = floor(units(limit.monthly) - own(spent, currency));
      if (debit > budget)
        block(
          'monthly',
          currency,
          budget,
          'Te quedan ' +
            money(budget, currency) +
            ' del presupuesto del mes y esta operación debita ' +
            money(debit, currency) +
            '.',
        );
      else allowedBy.push('presupuesto del mes (te quedan ' + money(budget - debit, currency) + ')');
    }
    if (limit.keep) {
      if (balance == null) {
        block('keep', currency, null, 'No pude leer tu saldo en ' + currency + ' para comprobar tu mínimo.');
        continue;
      }
      const available = balance - own(reserved, currency) - own(pending, currency);
      const after = available - debit;
      if (after < units(limit.keep))
        block(
          'keep',
          currency,
          floor(available - units(limit.keep)),
          'Te quedarían ' +
            money(after, currency) +
            ' disponibles y tu mínimo es ' +
            money(units(limit.keep), currency) +
            '.',
        );
      else allowedBy.push('mínimo a conservar de ' + money(units(limit.keep), currency));
    }
  }
  return { allowed: !reasons.length, checked, reasons, allowedBy, left };
}

const STATUSES = new Set(['blocked', 'requested', 'success', 'failed', 'expired']);
const MAX_DECISIONS = 200;
const kindText = { pix: 'el Pix', transfer: 'la transferencia' };
const ruleText = {
  operation: 'operación habilitada',
  perOperation: 'tope por operación',
  monthly: 'presupuesto del mes',
  keep: 'mínimo a conservar',
};

function decisionTitle(quote) {
  if (quote.kind === 'swap') return quote.args?.pairCode ?? quote.title ?? '';
  if (quote.kind !== 'transfer') return quote.title ?? '';
  const label = String(quote.title ?? '').split(' · ')[0];
  return label && label !== quote.args?.addressType ? label : (quote.args?.address ?? label);
}

const amountCurrency = (quote) =>
  quote.kind === 'pix' ? 'BRL' : quote.kind === 'swap' ? quote.args?.pairCode?.split('/')[0] : quote.args?.currency;

export function decisionEntry(quote, verdict, status, now = new Date()) {
  const debits = quote.debits
    .map((debit) => {
      const [code, amount] = amountParts(debit);
      return { currency: currencyCode(code), amount: String(amount ?? '') };
    })
    .filter((debit) => debit.currency);
  return {
    id: quote.id,
    at: now.toISOString(),
    kind: quote.kind,
    title: decisionTitle(quote),
    destination: quote.args?.address ?? quote.args?.pairCode ?? '',
    debits,
    checked: verdict.checked,
    reasons: verdict.reasons.map((reason) => reason.message),
    status,
    ...(quote.amount && amountCurrency(quote)
      ? { amount: { value: String(quote.amount), currency: amountCurrency(quote) } }
      : {}),
    ...(quote.purpose ? { purpose: String(quote.purpose) } : {}),
    ...(verdict.allowedBy ? { allowedBy: verdict.allowedBy, left: verdict.left } : {}),
  };
}

export function decisionStatus(beloStatus) {
  if (beloStatus === 'success') return 'success';
  if (beloStatus === 'failed' || beloStatus === 'rejected') return 'failed';
  if (beloStatus === 'expired') return 'expired';
  return 'requested';
}

const counts = (item, now) =>
  (item.status === 'requested' || item.status === 'success') &&
  new Date(item.at).getFullYear() === now.getFullYear() &&
  new Date(item.at).getMonth() === now.getMonth();

export function recordDecision(list, entry, now = new Date()) {
  const next = [entry, ...list.filter((item) => item.id !== entry.id)];
  for (let i = next.length - 1; next.length > MAX_DECISIONS && i > 0; i--) {
    if (next[i].status !== 'requested' && !counts(next[i], now)) next.splice(i, 1);
  }
  return next;
}

export function updateDecision(list, id, beloStatus) {
  const index = list.findIndex((item) => item.id === id);
  if (index < 0 || list[index].status !== 'requested') return list;
  const status = decisionStatus(beloStatus);
  if (list[index].status === status) return list;
  return list.map((item, i) => (i === index ? { ...item, status } : item));
}

export function settleBalances(list, id, balances) {
  const entry = list.find((item) => item.id === id);
  if (entry?.status !== 'success' || entry.leftSettled) return list;
  const currencies = [...new Set(entry.debits.map((debit) => debit.currency))];
  const observed = currencies.map((currency) => balanceOf(balances, currency));
  if (!currencies.length || observed.some((value) => value === null)) return list;
  const left = currencies.map((currency, index) => ({ currency, amount: fromMinor(observed[index]) }));
  return list.map((item) => (item.id === id ? { ...item, leftSettled: true, left } : item));
}

export function decisionsFrom(value) {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item) =>
      item &&
      typeof item.id === 'string' &&
      item.id &&
      STATUSES.has(item.status) &&
      Array.isArray(item.debits) &&
      Array.isArray(item.checked) &&
      Array.isArray(item.reasons),
  );
}

function sumDecisionDebits(list) {
  const spent = new Map();
  for (const item of list) {
    for (const debit of item.debits) spent.set(debit.currency, (spent.get(debit.currency) ?? 0n) + units(debit.amount));
  }
  return Object.fromEntries([...spent].map(([currency, amount]) => [currency, fromMinor(amount)]));
}

export function monthSpent(list, now = new Date()) {
  return sumDecisionDebits(list.filter((item) => counts(item, now)));
}

export function pendingDebits(list) {
  return sumDecisionDebits(list.filter((item) => item.status === 'requested'));
}

const plainMoney = (amount, currency) => amount + ' ' + currency;

function operationText(entry, money) {
  const debits = entry.debits.map((debit) => money(debit.amount, debit.currency)).join(' + ');
  const { value, currency } = entry.amount ?? {};
  const quoted = value && currency ? money(value, currency) : '';
  if (entry.kind === 'swap')
    return quoted ? 'la conversión de ' + debits + ' a ' + quoted : 'la conversión ' + entry.title + ' por ' + debits;
  const same =
    entry.debits.length === 1 &&
    entry.debits[0].currency === currency &&
    units(entry.debits[0].amount) === units(value);
  return (
    (kindText[entry.kind] ?? 'la operación') +
    ' a ' +
    entry.title +
    ' por ' +
    (quoted && !same ? quoted + ' (se debitan ' + debits + ')' : debits)
  );
}

function rulesExplained(entry) {
  if (!Array.isArray(entry.allowedBy)) {
    const rules = [...new Set(entry.checked.map((key) => key.split(':')[0]))].filter((key) => ruleText[key]);
    return (
      'Reglas comprobadas: ' +
      (rules.length > 1 ? rules.map((key) => ruleText[key]).join(', ') : 'solo operación habilitada') +
      '.'
    );
  }
  return (
    'Lo permitieron tus reglas: ' +
    entry.allowedBy.join(', ') +
    '.' +
    (entry.allowedBy.length > 1 ? '' : ' No tenés límites para esta moneda.')
  );
}

// Old decisions may lack allowedBy (and successes never recorded it), or saved an empty checked list.
const rulesKnown = (entry) =>
  Array.isArray(entry.allowedBy) || (entry.status !== 'success' && entry.checked.length > 0);

export function describeDecision(entry, money = plainMoney, { rules = true } = {}) {
  const what = operationText(entry, money);
  if (entry.status === 'blocked') return ['Praxis bloqueó ' + what + '.', ...(rules ? entry.reasons : [])].join(' ');
  if (entry.status === 'failed') return 'belo rechazó o no completó ' + what + '.';
  if (entry.status === 'expired') return 'La aprobación de ' + what + ' venció.';
  const left = Array.isArray(entry.left) ? entry.left.map((row) => money(row.amount, row.currency)).join(' · ') : '';
  return [
    entry.status === 'success' ? 'belo completó ' + what + '.' : 'Solicitaste aprobación en belo para ' + what + '.',
    entry.purpose ? 'Motivo: ' + entry.purpose + '.' : '',
    rules && rulesKnown(entry) ? rulesExplained(entry) : '',
    left ? (entry.leftSettled ? 'Saldo después: ' : 'Saldo estimado después: ') + left + '.' : '',
  ]
    .filter(Boolean)
    .join(' ');
}

export const SAFETY_STEPS = Object.freeze([
  {
    id: 'catalog',
    title: 'Solo lo permitido',
    guarantee:
      'Praxis solo usa las herramientas de belo que el consultor necesita y los permisos que diste al conectar. Tu acceso a belo queda guardado cifrado: en el servidor en la web y en el almacenamiento seguro del teléfono en la app.',
    stops:
      'Frena acciones fuera del catálogo, como pools, créditos o inversiones de terceros, y cualquier operación si solo diste permiso de consulta.',
  },
  {
    id: 'quote',
    title: 'Cotización de belo',
    guarantee:
      'Cada operación parte de una cotización vigente de belo. Praxis comprueba qué saldos debita y cuándo vence antes de pedir tu aprobación.',
    stops: 'Frena cotizaciones vencidas o que Praxis no preparó, y un segundo pedido sobre la misma cotización.',
  },
  {
    id: 'rules',
    title: 'Tus reglas',
    guarantee:
      'Praxis comprueba que la operación esté habilitada, el tope por operación, el presupuesto del mes y el mínimo a conservar, y reserva el importe en el mismo paso.',
    stops: 'Frena cualquier operación que rompa una regla, aunque lleguen dos a la vez.',
  },
  {
    id: 'approval',
    title: 'Tu aprobación en belo',
    guarantee: 'Praxis solo solicita la operación. El dinero se mueve cuando vos la aprobás en belo.',
    stops: 'Frena que una operación se ejecute sin tu aprobación.',
  },
  {
    id: 'result',
    title: 'Resultado',
    guarantee:
      'belo informa cómo terminó y, cuando la confirma, Praxis lee tu saldo real. Toda operación que llega a tus reglas queda en el registro de decisiones, también la bloqueada.',
    stops: 'Frena que una operación revisada por tus reglas desaparezca sin explicación.',
  },
]);

const journeys = {
  blocked: ['passed', 'passed', 'stopped', 'pending', 'pending'],
  requested: ['passed', 'passed', 'passed', 'waiting', 'pending'],
  failed: ['passed', 'passed', 'passed', 'stopped', 'pending'],
  expired: ['passed', 'passed', 'passed', 'stopped', 'pending'],
  success: ['passed', 'passed', 'passed', 'passed', 'passed'],
};

function stepDetail(entry, step, state) {
  if (state === 'pending') return 'No llegó a este paso. ' + step.guarantee;
  if (step.id === 'rules' && state === 'stopped') return entry.reasons.join(' ') || step.stops;
  if (step.id === 'rules' && rulesKnown(entry)) return rulesExplained(entry);
  if (step.id === 'approval' && state === 'stopped')
    return entry.status === 'expired' ? 'La aprobación venció en belo.' : 'belo rechazó o no completó la operación.';
  if (step.id === 'approval' && state === 'waiting')
    return 'La solicitud espera tu aprobación en belo. El dinero no se mueve hasta que la apruebes.';
  return step.guarantee;
}

export function decisionSteps(entry) {
  const states = journeys[entry.status] ?? SAFETY_STEPS.map(() => 'pending');
  return SAFETY_STEPS.map((step, index) => ({
    id: step.id,
    title: step.title,
    state: states[index],
    detail: stepDetail(entry, step, states[index]),
  }));
}

export function stepsHeadline(steps) {
  const at = (state) => steps.findIndex((step) => step.state === state);
  const label = (index) => 'el paso ' + (index + 1) + ' · ' + steps[index].title;
  if (at('stopped') >= 0) return 'Detenida en ' + label(at('stopped'));
  if (at('waiting') >= 0) return 'Esperando en ' + label(at('waiting'));
  if (steps.length && steps.every((step) => step.state === 'passed')) return 'Pasó los ' + steps.length + ' pasos';
  return 'Sin recorrido registrado';
}
