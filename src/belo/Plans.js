import { useMemo, useState } from 'react';
import { View } from 'react-native';
import * as Crypto from 'expo-crypto';
import { Button, C, T } from '../ui';
import { Choices, Entry, Note, Panel, line } from './components';
import { MovementPicker } from './MovementPicker';
import { moneyText, Receipt } from './MovementViews';
import { cashPlan, entryState, linkReceipt, movementValue, replaceEntry } from '../../shared/praxis-plans.mjs';

const lists = [
  ['receivables', 'Cobros esperados'],
  ['commitments', 'Compromisos'],
  ['reserves', 'Reservas'],
];
const names = {
  receivables: 'Cobro esperado',
  commitments: 'Compromiso',
  reserves: 'Reserva',
};
const stateText = { closed: 'Cubierto', partial: 'Parcial', open: 'Pendiente' };
const routes = {
  transfer: 'Transferencia',
  pix: 'Pix o QR Pix',
  card: 'Tarjeta o cargo recurrente',
  services: 'Servicio',
  external: 'Efectivo u otro medio',
};
const initial = { label: '', amount: '', currency: 'USDC', due: '', priority: 1, route: 'transfer', recurring: false };

export function newId() {
  return Crypto.randomUUID();
}

function nextDue(value) {
  const [year, month, day] = value.split('-').map(Number);
  const next = new Date(Date.UTC(year, month, 1));
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  next.setUTCDate(Math.min(day, last));
  return next.toISOString().slice(0, 10);
}

function EntryForm({ list, draft, setDraft, save, busy, ready }) {
  const set = (values) => setDraft({ ...draft, ...values });
  return (
    <Panel title={draft.id ? 'Editar ' + names[list].toLowerCase() : names[list]}>
      <Entry label="Nombre" value={draft.label} onChange={(label) => set({ label })} />
      <View style={{ gap: 9 }}>
        <Entry label="Importe" value={draft.amount} onChange={(amount) => set({ amount })} keyboardType="decimal-pad" />
        <Entry label="Moneda" value={draft.currency} onChange={(currency) => set({ currency })} />
      </View>
      {list !== 'reserves' && (
        <Entry
          label="Fecha prevista (AAAA-MM-DD)"
          value={draft.due}
          onChange={(due) => set({ due })}
          placeholder="AAAA-MM-DD"
        />
      )}
      {list === 'commitments' && (
        <>
          <T weight="bold">Medio previsto</T>
          <Choices items={Object.entries(routes)} value={draft.route} onChange={(route) => set({ route })} />
          <T weight="bold">Prioridad</T>
          <Choices
            items={[
              [1, 'Normal'],
              [2, 'Alta'],
              [3, 'Esencial'],
            ]}
            value={draft.priority}
            onChange={(priority) => set({ priority })}
          />
          <Button
            small
            tone={draft.recurring ? 'light' : 'outline'}
            selected={draft.recurring}
            onPress={() => set({ recurring: !draft.recurring })}
          >
            Se repite cada mes
          </Button>
        </>
      )}
      <View style={line}>
        <Button onPress={save} disabled={busy || !ready || !draft.label.trim() || !draft.amount}>
          Guardar {names[list].toLowerCase()}
        </Button>
        {draft.id && (
          <Button tone="ghost" onPress={() => setDraft(initial)}>
            Nuevo registro
          </Button>
        )}
      </View>
    </Panel>
  );
}

export default function CashPlanning({
  book,
  balances,
  movements,
  mutate,
  onMovement,
  inspectMovement,
  pay,
  convert,
  busy,
  ready,
  demo,
}) {
  const [list, setList] = useState('receivables');
  const [draft, setDraft] = useState(initial);
  const [link, setLink] = useState(null);
  const [receipt, setReceipt] = useState(null);
  const plan = useMemo(() => cashPlan(book, balances), [book, balances]);
  const candidates = link
    ? movements.filter(
        (row) =>
          row.status === 'success' &&
          row.kind === (list === 'receivables' ? 'in' : 'out') &&
          movementValue(row).currency === link.currency,
      )
    : [];
  const save = () =>
    mutate((current) => replaceEntry(current, list, { ...draft, id: draft.id || newId() })).then((ok) => {
      if (ok) setDraft(initial);
    });
  const attach = (row) =>
    onMovement(row, (current, movement) => linkReceipt(current, list, link.id, movement)).then((ok) => {
      if (ok) setLink(null);
    });
  const viewReceipt = (id) => {
    const existing = movements.find((row) => row.id === id);
    return inspectMovement(existing || { id }).then((row) => {
      if (row) setReceipt(row);
    });
  };
  const edit = (row) => {
    setDraft({ ...initial, ...row });
    setLink(null);
  };
  const records = list === 'receivables' ? plan.receipts : list === 'commitments' ? plan.commitments : book.reserves;
  const sampleDue = new Date();
  sampleDue.setDate(sampleDue.getDate() + 5);
  const sampleDate = sampleDue.toISOString().slice(0, 10);
  return (
    <View style={{ gap: 14 }}>
      <Panel title="Plan hasta el próximo cobro">
        <Note>
          Compromisos hasta el {plan.horizon}. El disponible parte del saldo que informa belo. Los cobros esperados se
          muestran aparte.
        </Note>
        {plan.breakdown.map((row) => (
          <View key={row.currency} style={{ gap: 5 }}>
            <T weight="bold">
              {row.currency} ·{' '}
              {row.free === null ? 'saldo no informado' : moneyText(row.free, row.currency) + ' libres'}
            </T>
            <Note>
              Saldo {row.balance ?? 'sin dato'} · Reservas {row.reserved} · Vencimientos {row.due}
            </Note>
            {Number(row.gap) > 0 && <T color={C.danger}>Faltan {moneyText(row.gap, row.currency)}</T>}
            {row.obligations.map((item) => (
              <Note key={item.id}>
                {item.label} ·{' '}
                {item.covered === null
                  ? 'Por verificar'
                  : Number(item.gap) > 0
                    ? 'Faltan ' + item.gap + ' ' + row.currency
                    : 'Cubierto'}
              </Note>
            ))}
          </View>
        ))}
        {demo && !book.receivables.length && !book.commitments.length && !book.reserves.length && (
          <Button
            small
            tone="outline"
            disabled={!ready || busy}
            onPress={() =>
              mutate((current) => ({
                ...current,
                receivables: [
                  { id: newId(), label: 'Factura del estudio', currency: 'USDC', amount: '1200', due: sampleDate },
                ],
                commitments: [
                  {
                    id: newId(),
                    label: 'Alquiler',
                    currency: 'USDC',
                    amount: '400',
                    due: sampleDate,
                    priority: 3,
                    route: 'transfer',
                    recurring: true,
                  },
                  {
                    id: newId(),
                    label: 'Proveedor Pix',
                    currency: 'BRL',
                    amount: '648',
                    due: sampleDate,
                    priority: 2,
                    route: 'pix',
                  },
                ],
                reserves: [
                  { id: newId(), label: 'Impuestos', currency: 'USDC', amount: '150' },
                  { id: newId(), label: 'Colchón', currency: 'USDC', amount: '200' },
                ],
              }))
            }
          >
            Cargar plan de ejemplo
          </Button>
        )}
        {book.events[0] && (
          <Note>
            Último cambio · {book.events[0].label}
            {book.events[0].from !== book.events[0].to
              ? ' pasó de ' + book.events[0].from + ' a ' + book.events[0].to + ' ' + book.events[0].currency
              : ''}
            {book.events[0].dateFrom !== book.events[0].dateTo ? ' · Fecha ' + (book.events[0].dateTo || '') : ''}.
          </Note>
        )}
      </Panel>
      <Choices
        items={lists}
        value={list}
        onChange={(next) => {
          setList(next);
          setDraft(initial);
          setLink(null);
          setReceipt(null);
        }}
      />
      <Panel title={lists.find(([key]) => key === list)[1]}>
        {!records.length && <Note>Agregá un registro para incluirlo en tu plan.</Note>}
        {records.map((row) => {
          const open = list === 'reserves' ? null : entryState(book, row);
          const action = list === 'commitments' && open?.state !== 'closed';
          const active = book.payments.find(
            (payment) =>
              payment.ref.type === 'commitment' &&
              payment.ref.id === row.id &&
              ['requested', 'review'].includes(payment.status),
          );
          return (
            <View key={row.id} style={{ gap: 6, borderBottomWidth: 1, borderColor: C.line, paddingBottom: 10 }}>
              <T weight="bold">
                {row.label} · {moneyText(row.amount, row.currency)}
              </T>
              <Note>
                {row.due ? row.due + ' · ' : ''}
                {open
                  ? stateText[open.state] + ' · ' + open.open + ' ' + row.currency + ' pendientes'
                  : 'Asignación prevista en Praxis'}
              </Note>
              {row.recurring && (
                <Note>
                  Cargo recurrente ·{' '}
                  {open.evidence.length
                    ? 'Observado ' + open.paid + ' ' + row.currency
                    : 'Esperado ' + row.amount + ' ' + row.currency}
                </Note>
              )}
              {open?.evidence.map((item) => (
                <Button key={item.movementId} small tone="ghost" onPress={() => viewReceipt(item.movementId)}>
                  Ver comprobante de {item.amount} {item.currency}
                </Button>
              ))}
              <View style={line}>
                <Button small tone="outline" onPress={() => edit(row)}>
                  Editar {names[list].toLowerCase()}
                </Button>
                {open && open.state !== 'closed' && (
                  <Button
                    small
                    tone="outline"
                    onPress={() => {
                      setLink(row);
                      setReceipt(null);
                    }}
                  >
                    Vincular comprobante
                  </Button>
                )}
                {action && (row.route === 'transfer' || (row.route === 'pix' && row.currency === 'BRL')) && !active && (
                  <Button
                    small
                    onPress={() =>
                      pay({
                        kind: row.route,
                        amount: open.open,
                        currency: row.currency,
                        label: row.label,
                        context: {
                          ref: { type: 'commitment', id: row.id },
                          amount: open.open,
                          currency: row.currency,
                          label: row.label,
                        },
                      })
                    }
                  >
                    Preparar pago
                  </Button>
                )}
                {action && row.route === 'transfer' && (
                  <Button small tone="outline" onPress={() => convert(row.currency)}>
                    Cotizar cambio
                  </Button>
                )}
                {row.recurring &&
                  open?.state === 'closed' &&
                  !book.commitments.some((item) => item.label === row.label && item.due === nextDue(row.due)) && (
                    <Button
                      small
                      tone="outline"
                      disabled={busy || !ready}
                      onPress={() =>
                        mutate((current) =>
                          replaceEntry(current, 'commitments', { ...row, id: newId(), due: nextDue(row.due) }),
                        )
                      }
                    >
                      Registrar próximo cargo
                    </Button>
                  )}
              </View>
              {active && (
                <Note>
                  {active.status === 'review'
                    ? 'Verificá el importe liquidado en Pendientes y vinculá ese comprobante para conciliar el compromiso.'
                    : 'Revisá la operación vinculada en Pendientes.'}
                </Note>
              )}
              {action && row.route === 'pix' && row.currency !== 'BRL' && (
                <Note>Para cotizar Pix, registrá el importe del compromiso en BRL.</Note>
              )}
              {action && ['card', 'services', 'external'].includes(row.route) && (
                <Note>
                  {routes[row.route]} registrado en el plan. Podés vincular un movimiento de belo cuando aparezca en el
                  historial.
                </Note>
              )}
            </View>
          );
        })}
      </Panel>
      {receipt && (
        <Panel title="Comprobante de belo">
          <Receipt movement={receipt} />
        </Panel>
      )}
      {link && (
        <MovementPicker
          title={'Vincular a ' + link.label}
          rows={candidates}
          onPick={attach}
          label="Vincular este comprobante"
        />
      )}
      <EntryForm list={list} draft={draft} setDraft={setDraft} save={save} busy={busy} ready={ready} />
    </View>
  );
}
