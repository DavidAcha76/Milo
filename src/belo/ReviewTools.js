import { useRef, useState } from 'react';
import { View } from 'react-native';
import { Button, T } from '../ui';
import { Choices, Entry, Note, Panel, line, shareText, statusText } from './components';
import { bucket, moneyText, Receipt } from './MovementViews';
import { cashPlan, entryState, movementValue } from '../../shared/praxis-plans.mjs';
import { category, currencyCode, decimalMinor, labels, summarize, tagsFor } from '../../shared/belo-finance.mjs';

const monthText = (value) => {
  const date = new Date(value + '-15T12:00:00');
  return monthFormat.format(date);
};
const monthFormat = new Intl.DateTimeFormat('es', { month: 'long', year: 'numeric' });
const toMonth = (date) => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0')].join('-');

function monthRange(code) {
  const [year, month] = code.split('-').map(Number);
  const start = new Date(year, month - 1, 1, 0, 0, 0, 0);
  const end = new Date(year, month, 1, 0, 0, 0, -1);
  return { from: start.toISOString(), to: end.toISOString() };
}

function rowsCsv(movements, settings) {
  const tags = tagsFor(movements, settings);
  const cell = (entry) => {
    const value = String(entry ?? '');
    const safe = /^[=+\-@\t\r\n]/.test(value) ? "'" + value : value;
    return '"' + safe.replace(/"/g, '""') + '"';
  };
  return [
    ['Fecha', 'Estado', 'Dirección', 'Moneda', 'Importe', 'Categoría', 'Contraparte', 'Referencia'],
    ...movements.map((m) => [
      m.date,
      m.status,
      m.kind,
      m.currency,
      m.amount,
      labels[category(m, tags)],
      m.who,
      m.receipt?.bankReference ?? m.id,
    ]),
  ]
    .map((row) => row.map(cell).join(','))
    .join('\r\n');
}

export function MonthReview({ settings, fetchRange, run, busy }) {
  const date = new Date();
  const first = new Date(date.getFullYear(), date.getMonth(), 1);
  const options = Array.from({ length: 6 }, (_, index) =>
    toMonth(new Date(first.getFullYear(), first.getMonth() - index, 1)),
  );
  const [month, setMonth] = useState(options[0]);
  const [data, setData] = useState(null);
  const requestedMonth = useRef(month);
  const [notice, setNotice] = useState('');
  const range = monthRange(month);
  const start = new Date(range.from);
  const previous = toMonth(new Date(start.getFullYear(), start.getMonth() - 1, 1));
  const report = data?.month === month ? data : null;
  const totals = report ? summarize(report.current.movements, tagsFor(report.current.movements, settings)) : null;
  const before = report ? summarize(report.previous.movements, tagsFor(report.previous.movements, settings)) : null;
  return (
    <View style={{ gap: 14 }}>
      <Panel
        title="Elegí el mes a comparar"
        hint="Compará entradas, salidas y comisiones por moneda. El detalle de belo se puede compartir como CSV."
      >
        <Choices
          items={options.map((value) => [value, monthText(value)])}
          value={month}
          onChange={(value) => {
            requestedMonth.current = value;
            setMonth(value);
            setData(null);
            setNotice('');
          }}
        />
        <Button
          disabled={busy}
          onPress={() =>
            run(async () => {
              setData(null);
              setNotice('');
              const current = await fetchRange(range);
              const prior = await fetchRange(monthRange(previous));
              if (requestedMonth.current === month)
                setData({ month, previousMonth: previous, current, previous: prior });
            })
          }
        >
          Comparar meses
        </Button>
      </Panel>
      {totals && (
        <Panel title={monthText(report.month) + ' y ' + monthText(report.previousMonth)}>
          <T>Entradas · {bucket(totals.income) || 'Sin entradas identificadas'}</T>
          <Note>Mes anterior · {bucket(before.income) || 'Sin entradas identificadas'}</Note>
          <T>Salidas · {bucket(totals.sent) || 'Sin salidas identificadas'}</T>
          <Note>Mes anterior · {bucket(before.sent) || 'Sin salidas identificadas'}</Note>
          <T>Comisiones · {bucket(totals.fees) || 'Sin comisiones informadas'}</T>
          {Object.entries(totals.categories).map(([id, items]) => (
            <Note key={id}>
              {labels[id]} · {bucket(items)}
            </Note>
          ))}
          {month === options[0] && <Note>El mes en curso incluye movimientos hasta hoy.</Note>}
          {(report.current.truncated || report.previous.truncated) && (
            <Note>La comparación cubre los movimientos que se pudieron consultar.</Note>
          )}
          <Button
            small
            tone="outline"
            onPress={() =>
              run(async () => {
                await shareText(rowsCsv(report.current.movements, settings));
                setNotice('CSV listo para pegar o compartir.');
              })
            }
          >
            Exportar detalle CSV
          </Button>
          {notice && <Note>{notice}</Note>}
        </Panel>
      )}
    </View>
  );
}

export function Pending({
  book,
  history,
  movements,
  balances,
  settings,
  go,
  inspectMovement,
  onReconcile,
  busy,
  loading = false,
}) {
  const plan = cashPlan(book, balances);
  const [receipt, setReceipt] = useState(null);
  const review = book.payments.find(
    (row) => row.id === receipt?.id && row.status === 'review' && row.ref.type === 'commitment',
  );
  const target = review && book.commitments.find((row) => row.id === review.ref.id);
  const value = receipt && movementValue(receipt);
  const canReconcile =
    target &&
    receipt.status === 'success' &&
    receipt.kind === 'out' &&
    value.currency === target.currency &&
    decimalMinor(value.amount) > 0n &&
    entryState(book, target).state !== 'closed';
  const planned = [...book.receivables, ...book.commitments].filter(
    (row) => row.due <= plan.horizon && entryState(book, row).open !== '0',
  );
  const decisions = new Map(settings.decisions.map((entry) => [entry.id, entry]));
  const pending = new Map();
  for (const row of movements) {
    const decision = decisions.get(row.id);
    if (['pending', 'awaiting_approval'].includes(row.status) && (!decision || decision.status === 'requested')) {
      pending.set(row.id, row);
    }
  }
  for (const entry of decisions.values()) {
    if (entry.status === 'requested' && !pending.has(entry.id)) pending.set(entry.id, { ...entry, label: entry.title });
  }
  for (const row of book.payments) {
    if (row.status === 'requested' || row.status === 'review') pending.set(row.id, row);
  }
  const tags = tagsFor(movements, settings);
  const unclassified = movements.filter(
    (row) => ['out', 'in'].includes(row.kind) && row.status === 'success' && category(row, tags) === 'unknown',
  );
  const unpaidProjects = book.projects.filter((item) =>
    item.allocations.some((allocation) => allocation.parts.some((part) => part.status === 'open')),
  );
  const travel = book.travel.filter((item) =>
    item.expected?.some(
      (share, i) =>
        i > 0 &&
        (decimalMinor(share) || 0n) >
          item.payments
            .filter((repay) => repay.part === i)
            .reduce((total, repay) => total + (decimalMinor(repay.amount) || 0n), 0n),
    ),
  );
  return (
    <View style={{ gap: 14 }}>
      <Panel title="Pendientes para revisar">
        {(history ? history.truncated : !busy && !loading) && (
          <Note>El historial de belo está incompleto. Podés consultar las solicitudes guardadas en Milo.</Note>
        )}
        {history &&
          !history.truncated &&
          !planned.length &&
          !pending.size &&
          !unclassified.length &&
          !unpaidProjects.length &&
          !travel.length && <Note>Al día con los movimientos y planes consultados.</Note>}
        {[...pending.values()].map((item) => (
          <View key={item.id} style={line}>
            <T>
              {item.label ?? item.who ?? 'Operación de belo'} ·{' '}
              {item.status === 'review'
                ? 'Revisá importe y moneda'
                : statusText(item.status === 'requested' ? 'pending' : item.status, item.approval)}
            </T>
            <Button small tone="outline" disabled={busy} onPress={() => inspectMovement(item).then(setReceipt)}>
              Consultar estado
            </Button>
          </View>
        ))}
        {planned.length > 0 && (
          <>
            {planned.map((item) => (
              <Note key={item.id}>
                {item.label} · {item.due} · {moneyText(entryState(book, item).open, item.currency)} pendientes
              </Note>
            ))}
            <Button small tone="outline" onPress={() => go('cash')}>
              Revisar plan entre cobros
            </Button>
          </>
        )}
        {unpaidProjects.length > 0 && (
          <Button small tone="outline" onPress={() => go('projects')}>
            Repartos con partes pendientes · {unpaidProjects.length}
          </Button>
        )}
        {travel.length > 0 && (
          <Button small tone="outline" onPress={() => go('split')}>
            Gastos de viaje con reintegros pendientes · {travel.length}
          </Button>
        )}
        {unclassified.length > 0 && (
          <Button small tone="outline" onPress={() => go('review')}>
            Movimientos para clasificar · {unclassified.length}
          </Button>
        )}
      </Panel>
      {receipt && (
        <Panel title="Estado en belo">
          <Receipt movement={receipt} />
          {canReconcile && (
            <Button small disabled={busy} onPress={() => onReconcile(target, receipt)}>
              Conciliar {moneyText(value.amount, value.currency)} con {target.label}
            </Button>
          )}
        </Panel>
      )}
    </View>
  );
}

export function Preferences({ settings, mutate, ready, busy, onForget }) {
  const [label, setLabel] = useState(settings.book?.preferences?.note ?? '');
  const [currency, setCurrency] = useState(settings.book?.preferences?.currency ?? '');
  return (
    <Panel
      title="Mis preferencias"
      hint="Milo usa tu moneda preferida para una consulta cuando podés elegirla. Podés editarla en cualquier momento."
    >
      <Entry label="Moneda de consulta preferida" value={currency} onChange={setCurrency} placeholder="Ej. USDC" />
      <Entry label="Nota para tus revisiones" value={label} onChange={setLabel} multiline />
      <Button
        disabled={!ready || busy}
        onPress={() =>
          mutate((book) => ({
            ...book,
            preferences: {
              currency: currencyCode(currency).slice(0, 12),
              note: label.trim().slice(0, 240),
            },
          }))
        }
      >
        Guardar preferencias
      </Button>
      {Object.entries(settings.merchantRules).length > 0 && <T weight="bold">Categorías recordadas</T>}
      {Object.entries(settings.merchantRules).map(([key, rule]) => (
        <View key={key} style={line}>
          <Note>
            {rule.label} · {labels[rule.category]}
          </Note>
          <Button small tone="outline" disabled={busy} onPress={() => onForget(key)}>
            Olvidar categoría de {rule.label}
          </Button>
        </View>
      ))}
    </Panel>
  );
}
