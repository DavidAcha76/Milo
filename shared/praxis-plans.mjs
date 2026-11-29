import { amountParts, currencyCode, decimalMinor, fromMinor, pixAmount, plainAmount } from './belo-finance.mjs';

const units = (value) => decimalMinor(value) ?? 0n;
const min = (a, b) => (a < b ? a : b);
/** @type {(total: bigint, paid: bigint) => bigint} */
const remaining = (total, paid) => (total > paid ? total - paid : 0n);
const cleaned = (value) => String(value ?? '').trim();
const folded = (value) => cleaned(value).normalize('NFKC').toLocaleLowerCase('es').replace(/\s+/g, ' ');
const sum = (entries) => entries.reduce((amount, entry) => amount + units(entry.amount), 0n);
const positive = (value) => plainAmount(cleaned(value));
const today = (date = new Date()) =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part, i) => String(part).padStart(i ? 2 : 4, '0'))
    .join('-');

function validateDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

export function bookFrom(value) {
  const book = {
    receivables: [],
    commitments: [],
    reserves: [],
    projects: [],
    settlements: [],
    payments: [],
    travel: [],
    profile: null,
    events: [],
    profileReviews: [],
    preferences: {},
    ...value,
  };
  if (!book.payments.some((row) => row.status === 'review' && row.ref.type === 'commitment')) return book;
  const linked = new Map(book.settlements.map((row) => [row.movementId, row.entryId]));
  return {
    ...book,
    payments: book.payments.map((row) =>
      row.status === 'review' && row.ref.type === 'commitment' && linked.get(row.id) === row.ref.id
        ? { ...row, status: 'paid' }
        : row,
    ),
  };
}

export function replaceEntry(book, list, item) {
  const label = cleaned(item.label);
  const currency = currencyCode(item.currency);
  const amount = positive(item.amount);
  if (
    !label ||
    label.length > 80 ||
    !amount ||
    !/^[A-Z][a-zA-Z0-9.]{1,11}$/.test(currency) ||
    (list !== 'reserves' && !validateDate(item.due))
  ) {
    throw new Error('Revisá el nombre, el importe, la moneda y la fecha.');
  }
  const previous = book[list].find((row) => row.id === item.id);
  if (previous && previous.currency !== currency && book.settlements.some((row) => row.entryId === item.id)) {
    throw new Error('La moneda de un registro con comprobantes vinculados se conserva.');
  }
  const next = { ...item, label, currency, amount };
  const updated = previous ? book[list].map((row) => (row.id === next.id ? next : row)) : [...book[list], next];
  if (updated.length > 200) throw new Error('Llegaste al límite de registros guardados.');
  const event = previous
    ? {
        id: item.id,
        label,
        from: previous.amount,
        to: amount,
        dateFrom: previous.due,
        dateTo: next.due,
        currency,
        at: new Date().toISOString(),
      }
    : null;
  return { ...book, [list]: updated, events: event ? [event, ...book.events].slice(0, 10) : book.events };
}

export function entryState(book, entry) {
  const evidence = book.settlements.filter((row) => row.entryId === entry.id && row.currency === entry.currency);
  const paid = sum(evidence);
  const open = remaining(units(entry.amount), paid);
  return {
    paid: fromMinor(paid),
    open: fromMinor(open),
    state: open === 0n ? 'closed' : paid > 0n ? 'partial' : 'open',
    evidence,
  };
}

export function movementValue(movement) {
  const amount = movement.pix && movement.kind === 'out' ? pixAmount(movement) : positive(movement.amount);
  return { amount, currency: movement.pix && movement.kind === 'out' ? 'BRL' : movement.currency };
}

export function linkReceipt(book, list, entryId, movement) {
  const expected = list === 'receivables' ? 'in' : 'out';
  const record = book[list].find((row) => row.id === entryId);
  const { amount, currency } = movementValue(movement);
  if (
    !record ||
    movement.kind !== expected ||
    movement.status !== 'success' ||
    !amount ||
    currency !== record.currency
  ) {
    throw new Error('Elegí un comprobante liquidado de la misma moneda y del tipo correspondiente.');
  }
  const payment = book.payments.find((row) => row.id === movement.id && row.ref.type === 'commitment');
  if (payment && payment.ref.id !== entryId) throw new Error('Ese pago corresponde a otro compromiso.');
  const payments =
    payment && ['requested', 'review'].includes(payment.status)
      ? book.payments.map((row) => (row.id === payment.id ? { ...row, status: 'paid' } : row))
      : book.payments;
  const existing = book.settlements.find((link) => link.movementId === movement.id);
  if (existing?.entryId === entryId) return payments === book.payments ? book : { ...book, payments };
  if (existing) throw new Error('Ese comprobante ya está vinculado a otro cobro o compromiso.');
  if (entryState(book, record).state === 'closed') throw new Error('Este registro ya está cubierto.');
  return {
    ...book,
    payments,
    settlements: [
      ...book.settlements,
      {
        entryId,
        movementId: movement.id,
        amount,
        currency,
        date: movement.date,
      },
    ],
  };
}

export const balanceCode = (value) => value.currencyCode ?? value.currency;
export const balanceAmount = (value) => value.balance ?? value.available ?? value.amount;

export function cashPlan(book, balances, date = new Date()) {
  const day = today(date);
  const end = new Date(date);
  end.setDate(end.getDate() + 30);
  const receipts = book.receivables.map((item) => ({ ...item, ...entryState(book, item) }));
  const nextPayday =
    receipts
      .filter((row) => units(row.open) > 0n && row.due >= day)
      .map((row) => row.due)
      .sort()[0] || today(end);
  const horizon = nextPayday < today(end) ? nextPayday : today(end);
  const commitments = book.commitments
    .map((item) => ({ ...item, ...entryState(book, item) }))
    .sort((a, b) => b.priority - a.priority || a.due.localeCompare(b.due));
  const codes = new Set(
    [
      ...balances.map(balanceCode),
      ...commitments.map((row) => row.currency),
      ...book.reserves.map((row) => row.currency),
    ].filter(Boolean),
  );
  const breakdown = [...codes].sort().map((currency) => {
    const source = balances.find((row) => balanceCode(row) === currency);
    const sourceAmount = decimalMinor(balanceAmount(source || {}));
    const reserved = sum(book.reserves.filter((row) => row.currency === currency));
    const lines = commitments.filter((row) => row.currency === currency && row.due <= horizon && units(row.open) > 0n);
    let pool = sourceAmount == null ? null : remaining(sourceAmount, reserved);
    const obligations = lines.map((row) => {
      const total = units(row.open);
      const covered = pool == null ? null : min(pool, total);
      if (pool != null) pool -= covered;
      return {
        ...row,
        gap: covered == null ? null : fromMinor(total - covered),
        covered: covered == null ? null : fromMinor(covered),
      };
    });
    const due = lines.reduce((value, row) => value + units(row.open), 0n);
    const total = reserved + due;
    return {
      currency,
      balance: sourceAmount == null ? null : fromMinor(sourceAmount),
      reserved: fromMinor(reserved),
      due: fromMinor(due),
      free: pool == null ? null : fromMinor(pool),
      gap: sourceAmount == null ? null : fromMinor(remaining(total, sourceAmount)),
      obligations,
    };
  });
  return { horizon, day, receipts, commitments, breakdown };
}

export const projectTypes = {
  refund: 'Reintegro único',
  production: 'Reserva de producción',
  fixed: 'Honorario fijo',
  share: 'Porcentaje del resto',
};
const refundId = (entry) => 'refund:' + JSON.stringify([folded(entry.name), folded(entry.reason)]);

export function interpretProject(text) {
  const source = cleaned(text)
    .slice(0, 1000)
    .replace(/[.!]$/, '')
    .replace(/^del (?:anticipo|abono) /iu, '');
  const clauses = source.split(
    /[,;]\s+|\s+y\s+(?=(?:del resto|devuelve|reintegra|reembolsa|deja|reserva|asigna|paga)\b)/iu,
  );
  const amount = '(\\d{1,16}(?:[.,]\\d{1,18})?)(?:\\s+(USDC|USDT|ARGt|BRAt|MEXt|BOLt|CHLt|COLt|PERt|BRL|ARS))?';
  const name = "([\\p{L}][\\p{L} .’'-]{0,59}?)";
  const entries = [];
  const currencies = new Set();
  const pending = [];
  let shares = false;
  for (const clause of clauses) {
    let match;
    if (
      (match = new RegExp('^(?:devuelve|reintegra|reembolsa) ' + amount + ' a ' + name + ' por (.{2,100})$', 'iu').exec(
        clause,
      ))
    ) {
      entries.push({ type: 'refund', value: match[1], name: match[3], reason: match[4] });
      if (match[2]) currencies.add(match[2]);
    } else if (
      (match = new RegExp('^(?:deja|reserva|asigna) ' + amount + ' (?:para|a) producci[oó]n$', 'iu').exec(clause))
    ) {
      entries.push({ type: 'production', value: match[1], name: 'Producción', reason: '' });
      if (match[2]) currencies.add(match[2]);
    } else if ((match = new RegExp('^paga ' + amount + ' a ' + name + '$', 'iu').exec(clause))) {
      entries.push({ type: 'fixed', value: match[1], name: match[3], reason: '' });
      if (match[2]) currencies.add(match[2]);
    } else {
      const root = /^del resto (?:paga|reparte) (.+)$/iu.exec(clause);
      if (root || shares) {
        shares = true;
        for (const part of (root?.[1] ?? clause).split(/\s+y\s+/iu)) {
          const reading = new RegExp('^(\\d{1,3}) *% a ' + name + '$', 'iu').exec(part);
          if (reading) entries.push({ type: 'share', value: reading[1], name: reading[2], reason: '' });
          else if (part) pending.push(part);
        }
      } else if (clause) pending.push(clause);
    }
  }
  return { entries: entries.slice(0, 40), pending, currencies: [...currencies] };
}

export function validateParts(entries) {
  if (!Array.isArray(entries) || entries.length < 1 || entries.length > 40)
    throw new Error('Agregá al menos una parte del acuerdo.');
  const parts = entries.map((entry, index) => {
    const type = entry.type;
    const name = type === 'production' ? 'Producción' : cleaned(entry.name);
    const reason = cleaned(entry.reason);
    const value = type === 'share' ? cleaned(entry.value) : positive(entry.value);
    if (
      !Object.hasOwn(projectTypes, type) ||
      !name ||
      name.length > 60 ||
      !value ||
      (type === 'refund' && (!reason || reason.length > 100)) ||
      (type === 'share' && (!/^\d{1,3}$/.test(value) || Number(value) < 1 || Number(value) > 100))
    ) {
      throw new Error('Completá nombre, concepto de reintegro e importe o porcentaje de cada parte.');
    }
    return { id: type === 'refund' ? refundId({ name, reason }) : type + ':' + index, type, name, reason, value };
  });
  if (new Set(parts.map((row) => row.id)).size !== parts.length)
    throw new Error('Diferenciá los reintegros por destinatario y concepto.');
  return parts;
}

function splitUnits(total, weights) {
  const sum = weights.reduce((count, value) => count + BigInt(value), 0n);
  if (sum <= 0n) return weights.map(() => 0n);
  const rows = weights.map((weight, index) => {
    const value = total * BigInt(weight);
    return { index, units: value / sum, remainder: value % sum };
  });
  const gap = total - rows.reduce((count, row) => count + row.units, 0n);
  const byRemainder = [...rows].sort((a, b) =>
    a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1,
  );
  for (let i = 0; i < Number(gap); i++) byRemainder[i].units++;
  return rows.map((row) => row.units);
}

export function projectPreview(project, movement) {
  if (movement?.status !== 'success' || movement.kind !== 'in' || !positive(movement.amount)) {
    throw new Error('Elegí un abono liquidado de belo.');
  }
  const paidRefunds = new Set(
    project.allocations.flatMap((entry) =>
      entry.parts
        .filter((part) => part.type === 'refund' && ['paid', 'external', 'pending'].includes(part.status))
        .map((part) => part.id),
    ),
  );
  const parts = project.parts.filter((part) => !paidRefunds.has(part.id));
  const fixed = parts
    .filter((part) => part.type !== 'share')
    .sort(
      (a, b) => ['refund', 'production', 'fixed'].indexOf(a.type) - ['refund', 'production', 'fixed'].indexOf(b.type),
    );
  let pool = units(movement.amount);
  const preview = fixed.map((part) => {
    const fits = units(part.value) <= pool;
    if (fits) pool -= units(part.value);
    return {
      ...part,
      amount: part.value,
      status: fits ? (part.type === 'production' ? 'assigned' : 'open') : 'unfunded',
    };
  });
  const shares = parts.filter((part) => part.type === 'share');
  const usable =
    !project.sharesPending &&
    shares.reduce((total, part) => total + Number(part.value), 0) === 100 &&
    new Set(shares.map((part) => folded(part.name))).size === shares.length &&
    !preview.some((part) => part.status === 'unfunded');
  if (usable) {
    const preferred = [movement.amount, ...fixed.map((part) => part.value)].reduce(
      (digits, s) => Math.max(digits, s.split('.')[1]?.length || 0),
      2,
    );
    const scale = 10n ** BigInt(18 - preferred);
    const allocations = splitUnits(
      pool / scale,
      shares.map((part) => Number(part.value)),
    );
    for (const [i, part] of shares.entries()) {
      const amount = allocations[i] * scale;
      preview.push({ ...part, amount: fromMinor(amount), status: amount > 0n ? 'open' : 'unfunded' });
    }
    pool = 0n;
  }
  return {
    sourceId: movement.id,
    amount: movement.amount,
    currency: movement.currency,
    parts: preview,
    surplus: fromMinor(pool),
    reviewShares: Boolean(project.sharesPending) || (shares.length > 0 && !usable),
    date: movement.date,
  };
}

export function attachProjectIncome(book, projectId, movement) {
  if (book.projects.some((item) => item.allocations.some((allocation) => allocation.sourceId === movement.id))) {
    throw new Error('Ese abono ya se aplicó a un proyecto.');
  }
  return patchProject(book, projectId, (project) => {
    if (project.currency !== movement.currency) throw new Error('Elegí un abono en la moneda del acuerdo.');
    return { ...project, allocations: [projectPreview(project, movement), ...project.allocations] };
  });
}

function patchProject(book, id, change) {
  const project = book.projects.find((entry) => entry.id === id);
  if (!project) throw new Error('Volvé a abrir el proyecto.');
  return { ...book, projects: book.projects.map((entry) => (entry.id === id ? change(project) : entry)) };
}

function patchPart(book, { projectId, sourceId, partId }, change) {
  return patchProject(book, projectId, (project) => {
    const allocation = project.allocations.find((entry) => entry.sourceId === sourceId);
    const part = allocation?.parts.find((entry) => entry.id === partId);
    if (!part) throw new Error('Volvé a abrir la parte del acuerdo.');
    return {
      ...project,
      allocations: project.allocations.map((entry) =>
        entry.sourceId !== sourceId
          ? entry
          : {
              ...entry,
              parts: entry.parts.map((candidate) =>
                candidate.id === partId ? change(part, project, allocation) : candidate,
              ),
            },
      ),
    };
  });
}

export function partStatus(book, ref, status) {
  return patchPart(book, ref, (part, project, allocation) => {
    if (status === 'external' || status === 'pending') {
      if (part.status !== 'open') throw new Error('Esta parte ya se registró o está en revisión.');
      if (
        part.type === 'refund' &&
        project.allocations.some(
          (entry) =>
            entry.sourceId !== allocation.sourceId &&
            entry.parts.some((other) => other.id === part.id && ['paid', 'external', 'pending'].includes(other.status)),
        )
      ) {
        throw new Error('Este reintegro ya se asignó a otro abono del proyecto.');
      }
    }
    return { ...part, status };
  });
}

export const profileTypes = {
  studio: 'Estudio o productora',
  commissions: 'Sueldo y comisiones',
  variable: 'Sueldo por objetivos',
  shop: 'Tienda y reposición',
  business: 'Tesorería de empresa',
};
export function recommendProfile(text) {
  const query = folded(text)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  for (const [profile, pattern] of /** @type {[string, RegExp][]} */ ([
    ['business', /\b(tesoreria|empresa|distribuidora)\b/],
    ['studio', /\b(estudio|productora|honorarios|equipo)\b/],
    ['shop', /\b(tienda|ventas del local|reposicion|almacen)\b/],
    ['commissions', /\b(comision|comisiones)\b/],
    ['variable', /\b(objetivos|variables?|irregular|colchon)\b/],
  ]))
    if (pattern.test(query)) return profile;
  return '';
}

export function validateProfile(draft) {
  if (!Object.hasOwn(profileTypes, draft.type)) throw new Error('Elegí un perfil.');
  const save = Number(draft.save);
  const invest = Number(draft.invest);
  const target = positive(draft.target);
  const cushion = positive(draft.cushion);
  if (
    (draft.type === 'commissions' &&
      (!Number.isInteger(save) || !Number.isInteger(invest) || save < 0 || invest < 0 || save + invest > 100)) ||
    (draft.type === 'shop' && (!Number.isInteger(save) || save < 0 || save > 100)) ||
    (['business', 'variable'].includes(draft.type) && (!target || (draft.type === 'variable' && !cushion))) ||
    (['business', 'variable'].includes(draft.type) && (!Number.isInteger(invest) || invest < 0 || invest > 100))
  ) {
    throw new Error('Revisá los porcentajes y los importes elegidos.');
  }
  return { ...draft, save, invest, target, cushion };
}

export function profilePreview(profile, movement, vaults, incomeType) {
  const amount = units(movement.amount);
  if (movement.kind !== 'in' || movement.status !== 'success' || amount <= 0n) return null;
  const currency = movement.currency;
  const setAside = vaults.find((row) => row.id === profile.vaultId && balanceCode(row) === currency);
  const current = units(balanceAmount(setAside || {}));
  const precision = [movement.amount, profile.target, profile.cushion, balanceAmount(setAside || {})].reduce(
    (digits, value) => Math.max(digits, String(value ?? '').split('.')[1]?.length || 0),
    2,
  );
  const factor = 10n ** BigInt(18 - precision);
  const exact = (value, weights) => splitUnits(value / factor, weights).map((row) => row * factor);
  let parts;
  let explanation;
  if (profile.type === 'studio') {
    parts = [['Disponible para revisar el acuerdo', amount]];
    explanation = 'Usá el abono para calcular reintegros, producción y honorarios del proyecto.';
  } else if (profile.type === 'commissions' && incomeType !== 'commission') {
    parts = [['Sueldo disponible', amount]];
    explanation = 'El reparto que elegiste se aplica a los ingresos que marques como comisión.';
  } else if (profile.type === 'commissions') {
    const [save, invest, free] = exact(amount, [profile.save, profile.invest, 100 - profile.save - profile.invest]);
    parts = [
      ['Ahorro', save],
      ['Capital para invertir', invest],
      ['Disponible', free],
    ];
  } else if (profile.type === 'shop') {
    const [stock, free] = exact(amount, [profile.save, 100 - profile.save]);
    parts = [
      ['Próxima reposición', stock],
      ['Disponible', free],
    ];
  } else if (profile.type === 'variable' && amount < units(profile.target)) {
    const topUp = min(current, units(profile.target) - amount);
    parts = [
      ['Ingreso acreditado', amount],
      ['Importe que cubriría el colchón observado', topUp],
      ['Faltante tras ese uso previsto', units(profile.target) - amount - topUp],
    ];
    explanation = 'La cifra del colchón se toma de la alcancía vinculada en la misma moneda.';
  } else {
    const plannedIncome = profile.type === 'variable' ? units(profile.target) : 0n;
    const cap = units(profile.type === 'variable' ? profile.cushion : profile.target);
    const reserve = min(amount - plannedIncome, remaining(cap, current));
    const [invest, free] = exact(amount - plannedIncome - reserve, [profile.invest, 100 - profile.invest]);
    parts = [
      [profile.type === 'variable' ? 'Completar el colchón' : 'Reserva operativa', reserve],
      ['Capital para invertir', invest],
      [profile.type === 'variable' ? 'Disponible' : 'Tesorería', plannedIncome + free],
    ];
  }
  return {
    currency,
    amount: movement.amount,
    parts: parts.map(([label, value]) => ({ label, amount: fromMinor(value) })),
    explanation,
  };
}

const bindingKey = (ref) =>
  JSON.stringify(ref.type === 'project' ? [ref.type, ref.projectId, ref.sourceId, ref.partId] : [ref.type, ref.id]);
const effective = new Set(['requested', 'paid', 'review']);
export function reserveOperation(book, context, quote) {
  if (!context) return book;
  const ref = context.ref;
  const key = bindingKey(ref);
  if (book.payments.some((entry) => entry.id === quote.id))
    throw new Error('Ya existe una solicitud con esa cotización. Consultá su estado.');
  if (
    book.payments.some(
      (entry) =>
        entry.key === key && effective.has(entry.status) && (ref.type !== 'commitment' || entry.status !== 'paid'),
    )
  ) {
    throw new Error('Ya hay un pago registrado para este pendiente. Revisá su estado.');
  }
  const receiveCurrency = quote.kind === 'pix' ? 'BRL' : quote.args.currency;
  if (units(quote.amount) !== units(context.amount) || quote.kind === 'swap' || receiveCurrency !== context.currency) {
    throw new Error('El importe de belo cambió. Volvé a preparar el pago desde el pendiente.');
  }
  let next = book;
  if (ref.type === 'project') next = partStatus(book, ref, 'pending');
  if (ref.type === 'commitment') {
    const item = book.commitments.find((row) => row.id === ref.id);
    if (!item || units(entryState(book, item).open) !== units(context.amount) || item.currency !== context.currency) {
      throw new Error('El importe pendiente cambió. Volvé a revisar el compromiso.');
    }
  }
  const payment = {
    id: quote.id,
    key,
    ref,
    label: context.label,
    amount: context.amount,
    currency: context.currency,
    status: 'requested',
    at: new Date().toISOString(),
  };
  return { ...next, payments: [payment, ...next.payments] };
}

export function reconcileOperation(book, movement) {
  const op = book.payments.find((row) => row.id === movement?.id);
  if (!op || !['requested', 'review'].includes(op.status)) return book;
  if (
    op.ref.type === 'commitment' &&
    book.settlements.some((row) => row.entryId === op.ref.id && row.movementId === movement.id)
  ) {
    return { ...book, payments: book.payments.map((row) => (row.id === op.id ? { ...row, status: 'paid' } : row)) };
  }
  if (op.status === 'review') return book;
  if (['rejected', 'expired', 'failed'].includes(movement.status)) {
    const next = op.ref.type === 'project' ? partStatus(book, op.ref, 'open') : book;
    return { ...next, payments: next.payments.map((row) => (row.id === op.id ? { ...row, status: 'failed' } : row)) };
  }
  if (movement.status !== 'success') return book;
  const { currency, amount } = movementValue(movement);
  const verified = currency === op.currency && units(amount) === units(op.amount) && movement.kind === 'out';
  let next = book;
  if (verified) {
    if (op.ref.type === 'project') {
      next = patchPart(book, op.ref, (part) => ({ ...part, status: 'paid', movementId: movement.id }));
    } else if (op.ref.type === 'commitment') {
      try {
        next = linkReceipt(book, 'commitments', op.ref.id, movement);
      } catch {
        return {
          ...book,
          payments: book.payments.map((row) => (row.id === op.id ? { ...row, status: 'review' } : row)),
        };
      }
    }
  }
  return {
    ...next,
    payments: next.payments.map((row) => (row.id === op.id ? { ...row, status: verified ? 'paid' : 'review' } : row)),
  };
}

export function quoteImpact(balances, debits, protectedAmounts = {}) {
  const byAsset = new Map();
  for (const item of debits) {
    const [currency, value] = amountParts(item);
    if (currency && units(value) > 0n) byAsset.set(currency, (byAsset.get(currency) || 0n) + units(value));
  }
  const currencies = [...new Set([...byAsset.keys(), ...Object.keys(protectedAmounts)])];
  return currencies.map((currency) => {
    const observed = decimalMinor(balanceAmount(balances.find((row) => balanceCode(row) === currency) || {}));
    const debit = byAsset.get(currency) || 0n;
    const protect = units(protectedAmounts[currency]);
    const after = observed == null ? null : observed - debit;
    return {
      currency,
      debit: fromMinor(debit),
      after: after == null ? null : fromMinor(after),
      protect: fromMinor(protect),
      gap: after == null ? null : fromMinor(remaining(protect, after)),
    };
  });
}

export function paidUnits(payments, part) {
  return payments
    .filter((row) => row.part === part)
    .reduce((total, row) => total + (decimalMinor(row.amount, 2) || 0n), 0n);
}
export function saveTravel(book, id, configuration, expected) {
  const current = book.travel.find((row) => row.id === id);
  if (current?.payments.length) throw new Error('Conservá el reparto asociado a los reintegros ya registrados.');
  const next = { id, configuration, expected, payments: [] };
  return { ...book, travel: [next, ...book.travel.filter((row) => row.id !== id)] };
}
export function recordTravelPayment(book, id, part, amount, source) {
  const current = book.travel.find((row) => row.id === id);
  const expected = decimalMinor(current?.expected?.[part], 2);
  const received = decimalMinor(amount, 2);
  if (
    !current ||
    part < 1 ||
    !(received > 0n) ||
    !(expected > 0n) ||
    received + paidUnits(current.payments, part) > expected
  ) {
    throw new Error('Ingresá un importe que quede dentro de la parte pendiente.');
  }
  if (source && (source.kind !== 'in' || source.status !== 'success'))
    throw new Error('El comprobante de belo todavía no está liquidado.');
  if (source && book.travel.some((row) => row.payments.some((payment) => payment.receiptId === source.id))) {
    throw new Error('Este reintegro ya se vinculó a un gasto.');
  }
  const observed = source ? movementValue(source) : null;
  if (observed?.currency === 'BRL' && (decimalMinor(observed.amount, 2) ?? -1n) !== received) {
    throw new Error('El importe del comprobante en BRL debe coincidir.');
  }
  const row = {
    part,
    amount: fromMinor(received, 2),
    receiptId: source?.id ?? null,
    observed,
    at: source?.date ?? new Date().toISOString(),
  };
  return {
    ...book,
    travel: book.travel.map((entry) => (entry.id === id ? { ...entry, payments: [...entry.payments, row] } : entry)),
  };
}
