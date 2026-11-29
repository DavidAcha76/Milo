import { approvalLink } from './belo-actions.mjs';
import {
  getMovement,
  matchingMovements,
  summarize,
  decimalMinor,
  fromMinor,
  plainAmount,
  category,
  currencyCode,
  essential,
} from './belo-finance.mjs';

export const CAPABILITIES = {
  receive: { title: 'Recibir cripto', prompt: '¿Cómo recibo cripto?', tools: ['get_deposit_addresses'] },
  verify: {
    title: 'Verificar un cobro',
    prompt: '¿Me llegó un cobro?',
    tools: ['list_transactions', 'get_transaction'],
  },
  review: {
    title: 'Revisar mis movimientos',
    prompt: '¿Qué pasó con mi plata esta semana?',
    tools: ['list_transactions'],
  },
  split: { title: 'Dividir un Pix', prompt: 'Quiero dividir un Pix', tools: ['list_transactions', 'get_transaction'] },
  repeat: {
    title: 'Repetir un pago',
    prompt: 'Quiero volver a pagar',
    tools: [
      'list_transactions',
      'get_transaction',
      'list_contacts',
      'get_contact',
      'get_balances',
      'get_transfer_networks',
      'preview_transfer',
      'preview_pix_payout',
    ],
  },
  goals: {
    title: 'Metas y alcancías',
    prompt: '¿Cómo van mis metas de ahorro?',
    tools: ['list_vaults', 'get_vault', 'get_balances', 'list_transactions'],
  },
  swap: { title: 'Convertir monedas', prompt: 'Quiero convertir monedas', tools: ['get_balances', 'preview_swap'] },
  balances: { title: 'Consultar mi saldo', prompt: '¿Cuánto saldo tengo?', tools: ['get_balances'] },
  pay: {
    title: 'Pagar con belo',
    prompt: 'Quiero pagar por Pix',
    tools: ['get_balances', 'get_transfer_networks', 'preview_transfer', 'preview_pix_payout'],
  },
  projects: {
    title: 'Proyectos',
    prompt: 'Quiero repartir un anticipo de proyecto',
    tools: ['list_transactions', 'get_transaction', 'preview_transfer'],
  },
  remittance: {
    title: 'Remesas',
    prompt: 'Quiero revisar una remesa familiar',
    tools: ['list_transactions', 'get_balances', 'get_transaction', 'preview_transfer', 'preview_pix_payout'],
  },
  profiles: {
    title: 'Perfiles',
    prompt: '¿Cómo reparto mi comisión?',
    tools: ['list_transactions', 'get_transaction', 'list_vaults'],
  },
  cash: {
    title: 'Entre cobros',
    prompt: '¿Qué puedo cubrir hasta mi próximo cobro?',
    tools: ['get_balances', 'list_transactions', 'get_transaction'],
  },
  pending: { title: 'Pendientes', prompt: '¿Qué tengo pendiente?', tools: ['list_transactions', 'get_transaction'] },
  month: { title: 'Cierre de mes', prompt: 'Quiero comparar el cierre de mes', tools: ['list_transactions'] },
  preferences: { title: 'Preferencias', prompt: 'Quiero elegir mi moneda preferida', tools: [] },
  rules: { title: 'Reglas', prompt: 'Quiero poner límites a mis pagos', tools: [] },
  log: { title: 'Registro', prompt: '¿Qué operaciones decidió Milo?', tools: [] },
};

const normalized = (text) =>
  String(text)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

export const negatesOperation = (text) =>
  /\bno\s+(?:quiero\s+|deseo\s+|voy a\s+)?(?:pagar|transferir|enviar|convertir|cambiar|repetir|volver a pagar)\b/.test(
    normalized(text),
  );

export function intent(text) {
  const query = normalized(text);
  if (/\b(curve|morpho|layerzero|bridge|prestamo|credito|bolsa|acciones)\b/.test(query)) return null;
  if (negatesOperation(query)) return null;
  if (/\b(remesa[s]?|aporte familiar|pago familiar)\b/.test(query)) return 'remittance';
  if (/\b(proyecto[s]?|acuerdo[s]?|anticipo[s]?|honorario[s]?)\b/.test(query)) return 'projects';
  if (/\b(perfil|comision|sueldo|ingreso objetivo|tesoreria|reposicion)\b/.test(query)) return 'profiles';
  if (/\b(cierre|comparar meses|cierre de mes)\b/.test(query)) return 'month';
  if (/\b(pendiente[s]?|en proceso)\b/.test(query)) return 'pending';
  if (/\b(proximo cobro|entre cobros|concili\w*|compromiso[s]?|vencimiento[s]?|factura[s]?)\b/.test(query))
    return 'cash';
  if (/\b(preferencia[s]?|moneda preferida)\b/.test(query)) return 'preferences';
  if (/\b(divid\w*|repart\w*|reintegro)\b/.test(query) && /\bpix\b/.test(query)) return 'split';
  if (/\b(regla[s]?|limite[s]?|presupuesto|tope[s]?|minimo)\b/.test(query)) return 'rules';
  if (/\b(registro|auditoria|decisiones|decidio)\b/.test(query)) return 'log';
  if (/\b(repet\w*|otra vez|volver a pagar|mismo importe|mismo monto)\b/.test(query)) return 'repeat';
  if (
    /\b(pagar|transferir|enviar|retiro)\b/.test(query) &&
    !/\b(tarjeta|servicio[s]?|programar|extern[oa])\b/.test(query)
  )
    return 'pay';
  if (/\b(meta[s]?|alcancia[s]?|ahorr\w*|rendimiento[s]?)\b/.test(query)) return 'goals';
  if (/\b(convert\w*|cambiar|conversion)\b/.test(query)) return 'swap';
  if (/\b(llego|llegaron|entro|entraron|acredito|acreditaron|verificar|verifica|depositaron)\b/.test(query))
    return 'verify';
  if (/\b(recibir|direccion|deposito|depositar|qr)\b/.test(query)) return 'receive';
  if (/\b(semana|movimientos?|gastos?|gaste|gastamos|gastado|categorias?|comisiones?|comprobante)\b/.test(query))
    return 'review';
  if (/\b(saldo[s]?|disponible)\b/.test(query)) return 'balances';
  return null;
}

export function questionFilters(question) {
  const value = String(question).trim();
  const upper = value.toUpperCase();
  const amount =
    /(?:^|\s)(\d{1,16}(?:[.,]\d{1,18})?)\s+(USDC|USDT|BTC|ETH|ARS|BRL|ARGT|BRAT|MEXT|BOLT|COLT|PERT|CHLT)(?=$|[^A-Z])/i.exec(
      value,
    );
  const asset = /\b(USDC|USDT|BTC|ETH|ARS|BRL|ARGT|BRAT|MEXT|BOLT|COLT|PERT|CHLT)\b/.exec(upper)?.[0];
  const party = /\bde\s+([\p{L}\p{N}.@_-]+(?:\s+[\p{L}\p{N}.@_-]+){0,2})\s*[?!.]*$/iu.exec(value)?.[1] ?? '';
  const amountAsParty = amount && party.replace(/[.!?]+$/, '').toUpperCase() === amount[0].trim().toUpperCase();
  const text =
    amountAsParty || /^(la semana|hoy|ayer|este mes|belo|cripto|ahorro|mi cuenta)$/i.test(party) ? '' : party;
  const period = /\beste mes\b/i.test(value) ? 'month' : /\bhoy\b/i.test(value) ? 'today' : null;
  return {
    amount: amount ? (plainAmount(amount[1]) ?? '') : '',
    currency: currencyCode(asset),
    days: /\b(mes|30 d[ií]as)\b/i.test(value) ? 30 : period === 'today' ? 1 : 7,
    text,
    ...(period ? { period } : {}),
  };
}

export const unwrap = (result) => (result && Object.hasOwn(result, 'data') ? result.data : result);
export function rows(result, keys = [], errorMessage) {
  const data = unwrap(result);
  if (Array.isArray(data)) return data;
  for (const key of keys) if (Array.isArray(data?.[key])) return data[key];
  if (errorMessage) throw new Error(errorMessage);
  return [];
}
export function range(days, now = new Date(), period) {
  const from = new Date(now);
  from.setDate(period === 'month' ? 1 : from.getDate() - (days - 1));
  if (period === 'month' || period === 'today') from.setHours(0, 0, 0, 0);
  from.setHours(0, 0, 0, 0);
  return { from: from.toISOString(), to: now.toISOString() };
}
export async function readHistory(client, filters, cap = 5) {
  const found = new Map();
  let page = 1;
  let truncated = false;
  let unreadable = false;
  const readError = 'belo devolvió un historial que Milo no pudo leer. Volvé a consultar.';
  for (let step = 0; step < cap; step++) {
    const response = await client.call('list_transactions', { ...filters, page, limit: 100 });
    const entries = rows(response, ['transactions', 'items', 'movements'], readError);
    for (const entry of entries) {
      const movement = getMovement(entry);
      if (movement) found.set(movement.id, movement);
      else unreadable = true;
    }
    const pagination = response?.pagination ?? unwrap(response)?.pagination;
    const next = pagination ? pagination.nextPage : entries.length === 100 ? page + 1 : null;
    if (!Number.isInteger(next) || next <= page) {
      truncated = next != null;
      break;
    }
    page = next;
    truncated = true;
  }
  if (unreadable && !found.size) throw new Error(readError);
  return {
    movements: [...found.values()],
    truncated: truncated || unreadable,
    ...filters,
    checkedAt: new Date().toISOString(),
  };
}
export const review = (history, tags) => ({
  ...summarize(history.movements, tags),
  checkedAt: history.checkedAt,
  truncated: history.truncated,
});
export const evidenceFor = (history, options) => matchingMovements(history.movements, options);

export function goalSuggestions({ history, tags, goals, currency, incomePattern, coverageConfirmed }) {
  if (!coverageConfirmed)
    return {
      text: 'Confirmá si en belo aparecen tus ingresos y gastos esenciales. Los movimientos de tarjeta y de otras cuentas quedan fuera de este historial.',
    };
  if (!history || history.truncated)
    return { text: 'Hace falta un período completo de movimientos para sugerir un importe.' };
  const isDay = (date) => typeof date === 'string' && Number.isFinite(Date.parse(date));
  const monthly = new Map();
  const startMonth = history.from.slice(0, 7);
  const endMonth = history.to.slice(0, 7);
  const hasUnknown = history.movements.some(
    (m) =>
      m.status === 'success' &&
      (m.kind === 'unknown' ||
        (m.kind === 'out' &&
          (!Object.hasOwn(tags, m.id) ||
            category(m, tags) === 'unknown' ||
            (essential.has(category(m, tags)) && !m.receipt.debits?.length)))),
  );
  for (const m of history.movements) {
    if (m.status !== 'success' || !isDay(m.date) || !essential.has(category(m, tags))) continue;
    const month = m.date.slice(0, 7);
    if (month <= startMonth || month >= endMonth) continue;
    const debits = Array.isArray(m.receipt.debits) ? m.receipt.debits : [];
    const exact = debits.length ? debits.filter((entry) => (entry.currencyCode ?? entry.currency) === currency) : [];
    for (const entry of exact) {
      const amount = decimalMinor(entry.amount ?? entry.value);
      if (amount > 0n) monthly.set(month, (monthly.get(month) || 0n) + amount);
    }
  }
  if (hasUnknown || monthly.size < 3 || !['regular', 'variable'].includes(incomePattern))
    return {
      name: 'Reserva para imprevistos',
      type: 'savings',
      text: 'Podés definir una reserva con un monto propio. Para calcular una referencia hacen falta tres meses completos de gastos esenciales clasificados, con débitos visibles en esa moneda y tu patrón de ingresos.',
    };
  const ordered = [...monthly.values()].sort((a, b) => (a === b ? 0 : a < b ? -1 : 1));
  const baseline = incomePattern === 'variable' ? ordered.at(-1) : ordered[Math.floor((ordered.length - 1) / 2)];
  const exists = goals.some(
    (goal) => goal.currency === currency && goal.name.toLowerCase() === 'reserva para imprevistos',
  );
  return exists
    ? { text: 'Tu reserva ya está registrada. Consultá su avance con el saldo actual que vinculaste.' }
    : {
        name: 'Reserva para imprevistos',
        type: 'savings',
        amount: fromMinor(baseline),
        months: [...monthly.keys()].sort(),
        text:
          incomePattern === 'variable'
            ? 'Primer hito opcional basado en el mes con más gastos esenciales observados.'
            : 'Primer hito opcional basado en un mes típico de tus gastos esenciales observados.',
      };
}

export function goalProgress(goal, vaults, balances) {
  const source = goal.vaultId
    ? vaults.find((vault) => vault.id === goal.vaultId && (vault.currencyCode ?? vault.currency) === goal.currency)
    : goal.observeBalance
      ? balances.find((balance) => (balance.currencyCode ?? balance.currency) === goal.currency)
      : null;
  const current = source?.balance ?? source?.available ?? source?.amount;
  const target = decimalMinor(goal.amount);
  const value = decimalMinor(current);
  if (!(target > 0n) || value == null) return null;
  const ratio = Number((value * 100n) / target);
  return {
    current,
    remaining: fromMinor(target > value ? target - value : 0n),
    percent: Math.min(100, ratio),
    reached: value >= target,
  };
}

export function quoteFrom(response, kind, args, title, now = Date.now()) {
  const data = unwrap(response);
  const expiresAt = data?.expiresAt;
  const amount =
    kind === 'pix' ? data?.brlAmount : kind === 'transfer' ? data?.amount : (data?.baseAmount ?? data?.buyAmount);
  let debits = Array.isArray(data?.debits) ? data.debits : [];
  if (kind === 'swap' && !debits.length && plainAmount(data?.quoteAmount))
    debits = [{ currency: args.quoteCurrency, amount: data.quoteAmount }];
  const id = data?.id ?? data?.transactionId;
  if (
    typeof id !== 'string' ||
    !id.trim() ||
    !Number.isFinite(Date.parse(expiresAt)) ||
    Date.parse(expiresAt) <= now ||
    !plainAmount(amount) ||
    (kind === 'pix' && !data.recipientName)
  ) {
    throw new Error('belo no devolvió una cotización que se pueda revisar. Volvé a cotizar.');
  }
  return { data, kind, args, title, amount, debits, id, expiresAt };
}

export async function requestApproval(client, quote, approved, now = Date.now()) {
  if (!approved || !quote || Date.parse(quote.expiresAt) <= now) {
    throw new Error('Revisá una cotización vigente antes de solicitar la aprobación en belo.');
  }
  const tool = { pix: 'confirm_pix_payout', transfer: 'confirm_transfer', swap: 'confirm_swap' }[quote.kind];
  if (!tool) throw new Error('Operación fuera del catálogo de belo.');
  const data = unwrap(await client.call(tool, { transactionId: quote.id }));
  const link = approvalLink(data?.approvalUrl ?? data?.approvalLink ?? data?.url ?? data?.link ?? data?.approval?.url);
  return { ...data, status: data?.status ?? (link ? 'awaiting_approval' : 'unknown'), link, tool, id: quote.id };
}

export async function reviewStatus(client, tracker) {
  if (tracker.link) {
    const data = unwrap(await client.call(tracker.tool, { transactionId: tracker.id, waitForApproval: true }));
    const next = { ...tracker, ...data, id: tracker.id };
    if (['success', 'failed', 'rejected', 'expired'].includes(data?.status) || data?.approval?.status === 'approved')
      next.link = null;
    if (next.status === 'success' && !next.receipt) {
      const settled = unwrap(await client.call('get_transaction', { transactionId: tracker.id }));
      if (settled?.status === 'success') return { ...next, ...settled, id: tracker.id };
    }
    return next;
  }
  const data = unwrap(await client.call('get_transaction', { transactionId: tracker.id }));
  return { ...tracker, ...data, id: tracker.id };
}
