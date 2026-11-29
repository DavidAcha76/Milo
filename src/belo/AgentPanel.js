import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Button, C, T, focusRing } from '../ui';
import {
  CAPABILITIES,
  evidenceFor,
  intent,
  questionFilters,
  range,
  readHistory,
  review,
} from '../../shared/belo-consultor.mjs';
import { tagsFor } from '../../shared/belo-finance.mjs';
import { cashPlan, profileTypes } from '../../shared/praxis-plans.mjs';
import { askClaude, claudeAvailable } from './claude';
import { Entry, Note, Panel, line, statusText } from './components';
import { codeOf } from './Goals';
import { bucket, moneyText } from './MovementViews';

const guidance = {
  receive: 'Te muestro las rutas de depósito que belo habilitó para tu cuenta.',
  verify: 'Podés buscar en el historial de ingresos por importe, referencia o remitente.',
  review: 'Podés ver el resumen del historial y abrir los movimientos que componen cada total.',
  split: 'Necesito que elijas el Pix para tomar el importe de su comprobante y calcular las partes.',
  repeat: 'Elegí el pago anterior. Podés revisar el destino y pedir una cotización nueva.',
  goals: 'Podés vincular una alcancía existente a tu meta o consultar una sugerencia basada en tus gastos registrados.',
  swap: 'Elegí el par y el importe para revisar la cotización de belo.',
  balances: 'Puedo mostrar tu saldo disponible por moneda y los rendimientos que informe belo.',
  projects: 'Elegí un abono liquidado y revisá el acuerdo del proyecto antes de preparar cada parte.',
  remittance: 'Elegí el aporte que llegó y revisá cuánto te quedaría después del pago familiar.',
  cash: 'Voy a consultar tu saldo y los compromisos que registraste.',
  pay: 'Elegí transferencia o Pix. belo actualiza el costo cuando pedís una cotización.',
  pending: 'Podés revisar aprobaciones en curso, cobros por conciliar y reintegros pendientes.',
  month: 'Elegí dos meses contiguos para comparar movimientos por moneda.',
  preferences: 'Podés guardar la moneda que querés usar al consultar.',
  rules: 'Podés elegir qué operaciones habilitar y fijar presupuesto, tope y mínimo por moneda.',
  log: 'Cada operación que Milo comprueba queda acá con su explicación.',
};
const fallback =
  'Puedo ayudarte a consultar la cuenta conectada, recibir cripto, revisar un Pix, preparar un pago y seguir metas con los datos de belo.';

async function freshAccount(account) {
  const next = await account.refresh();
  if (next?.balanceError) throw next.balanceError;
  return next;
}

export default function AgentPanel({ client, account, settingsRef, load, busy, openTab, pay, memory, onOpenReceipt }) {
  const [state, setState] = useState(memory.current);
  const [claudeOn, setClaudeOn] = useState(false);
  const request = useRef(null);
  useEffect(() => {
    let live = true;
    void claudeAvailable().then((available) => live && setClaudeOn(available));
    return () => {
      live = false;
    };
  }, []);
  function update(patch) {
    const next = { ...memory.current, ...patch };
    memory.current = next;
    setState(next);
  }
  useEffect(
    () => () => {
      if (!request.current) return;
      request.current = null;
      memory.current = {
        ...memory.current,
        pending: false,
        thinking: false,
        error: 'La consulta se interrumpió antes de recibir la respuesta.',
      };
    },
    [memory],
  );

  function ask(value = memory.current.question, retry = false) {
    value = value.trim();
    if (!value || busy || request.current?.value === value) return;
    // Una pregunta nueva reemplaza la respuesta pendiente, también si se resuelve sin consultar a belo.
    request.current = null;
    if (!claudeOn) return resolve(value, retry, null);
    const ticket = { value };
    request.current = ticket;
    update({
      question: retry ? memory.current.question : value,
      submitted: value,
      intentAction: null,
      filter: null,
      evidence: null,
      answer: '',
      cites: [],
      error: '',
      pending: true,
      thinking: true,
    });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    void askClaude(value, settingsRef.current, controller.signal).then((model) => {
      clearTimeout(timer);
      if (ticket !== request.current) return;
      request.current = null;
      resolve(value, retry, model);
    });
  }

  function resolve(value, retry, model) {
    const action = model ? model.action : intent(value);
    const profile = settingsRef.current.book.profile;
    const message =
      model?.answer ??
      (action === 'profiles'
        ? profile
          ? 'Tu perfil confirmado es ' + profileTypes[profile.type] + '. Elegí un ingreso para ver su reparto.'
          : 'Confirmá cómo recibís tus ingresos para calcular un reparto.'
        : action
          ? guidance[action]
          : fallback);
    const parsed = {
      ...questionFilters(value),
      ...Object.fromEntries(Object.entries(model?.filter ?? {}).filter(([, field]) => field !== '')),
    };
    if (!parsed.currency && ['balances', 'verify'].includes(action))
      parsed.currency = settingsRef.current.book.preferences.currency || '';
    update({
      question: retry ? memory.current.question : value,
      submitted: value,
      intentAction: action,
      filter: parsed,
      evidence: null,
      answer: message,
      cites: model?.answer ? model.cites : [],
      fromModel: !!model?.answer,
      error: '',
      pending: false,
      thinking: false,
    });
    const answer = (task) => {
      const ticket = { value };
      request.current = ticket;
      update({ answer: '', pending: true });
      void load(async () => {
        try {
          const result = await task();
          if (ticket === request.current) update({ ...result, pending: false });
        } catch (error) {
          if (ticket === request.current)
            update({
              error: error?.message || 'No se pudo completar la consulta a belo.',
              pending: false,
            });
        } finally {
          if (ticket === request.current) request.current = null;
        }
      });
    };
    const checkedAt = () => ({ checkedAt: new Date().toISOString() });

    if (action === 'cash') {
      answer(async () => {
        const { balances } = await freshAccount(account);
        const plan = cashPlan(settingsRef.current.book, balances);
        const figures = plan.breakdown
          .filter((row) => row.free !== null)
          .map((row) => moneyText(row.free, row.currency));
        return {
          answer: figures.length
            ? 'Disponible tras las reservas y compromisos hasta el ' + plan.horizon + ' · ' + figures.join(' · ')
            : 'belo no devolvió saldos para calcular el disponible.',
          evidence: checkedAt(),
        };
      });
    }
    if (action === 'verify' && (parsed.amount || parsed.text)) {
      answer(async () => {
        const read = await readHistory(client, {
          ...range(parsed.days, undefined, parsed.period),
          ...(parsed.currency ? { currency: parsed.currency } : {}),
        });
        const found = evidenceFor(read, { ...parsed, mode: 'in' });
        return {
          answer:
            found.length === 1
              ? 'Encontré un ingreso que coincide con tu búsqueda.'
              : found.length
                ? 'Encontré ' + found.length + ' ingresos que coinciden. Compará sus comprobantes.'
                : read.truncated
                  ? 'La consulta fue parcial. No encontré coincidencias entre los movimientos que pude revisar.'
                  : 'En los movimientos consultados no aparece un ingreso que coincida.',
          evidence: { checkedAt: read.checkedAt, truncated: read.truncated, found: found.slice(0, 3) },
        };
      });
    }
    if (action === 'review') {
      answer(async () => {
        const read = await readHistory(client, {
          ...range(parsed.days, undefined, parsed.period),
          ...(parsed.currency ? { currency: parsed.currency } : {}),
        });
        const summary = review(read, tagsFor(read.movements, settingsRef.current));
        const period = { month: 'Este mes', today: 'Hoy' }[parsed.period] ?? 'En ' + parsed.days + ' días';
        return {
          answer:
            period +
            ' · entradas ' +
            (bucket(summary.income) || 'sin entradas identificadas') +
            ' · salidas ' +
            (bucket(summary.sent) || 'sin salidas identificadas') +
            '.',
          evidence: { checkedAt: read.checkedAt, truncated: read.truncated },
        };
      });
    }
    if (action === 'goals') {
      answer(async () => {
        const next = await account.refresh();
        if (next?.vaultError) throw next.vaultError;
        const names = (next?.vaults ?? [])
          .slice(0, 4)
          .map((vault) =>
            [vault.name ?? vault.details?.name ?? 'Alcancía', moneyText(vault.balance, codeOf(vault))].join(' · '),
          );
        return {
          answer: names.length
            ? names.join(' | ')
            : 'belo no devolvió alcancías para esta conexión. Podés registrar una meta y vincular un saldo disponible.',
          evidence: checkedAt(),
        };
      });
    }
    if (action === 'balances') {
      answer(async () => {
        const { balances } = await freshAccount(account);
        const matching = parsed.currency ? balances.filter((row) => codeOf(row) === parsed.currency) : balances;
        return {
          answer: matching.length
            ? 'Disponible · ' +
              matching.map((row) => moneyText(row.balance ?? row.available ?? row.amount, codeOf(row))).join(' · ')
            : 'belo no devolvió un saldo disponible para esa consulta.',
          evidence: checkedAt(),
        };
      });
    }
  }

  function openIntent() {
    const filter = { ...state.filter };
    if (!/mes|hoy|días/i.test(state.submitted)) delete filter.days;
    if (state.intentAction === 'pay') {
      return pay({
        kind: /pix/i.test(state.submitted) ? 'pix' : 'transfer',
        amount: filter.amount || undefined,
        currency: filter.currency || undefined,
      });
    }
    return openTab(state.intentAction, filter);
  }

  const { question, submitted, answer, intentAction, evidence, pending, error, thinking } = state;
  const cites = state.cites ?? [];
  const sameQueryPending = pending && question.trim() === submitted;
  const hideAnswer =
    account.hidden &&
    ((evidence && ['balances', 'goals', 'cash', 'review'].includes(intentAction)) ||
      (state.fromModel && /\d/.test(answer)));
  const cited = cites.map((id) => settingsRef.current.decisions.find((entry) => entry.id === id)).filter(Boolean);
  return (
    <Panel title="Consultor de finanzas" hint="Preguntá por tu cuenta de belo o elegí un recorrido.">
      <Entry
        label="Tu consulta"
        value={question}
        onChange={(value) => update({ question: value })}
        onSubmit={() => ask()}
        placeholder="¿Me llegó un cobro?"
      />
      {claudeOn && <Note>Las preguntas, tus reglas y tu registro se procesan con Claude, de Anthropic.</Note>}
      <Button disabled={busy || sameQueryPending || !question.trim()} onPress={() => ask()}>
        Consultar
      </Button>
      {submitted ? (
        <View style={styles.result}>
          <T size={14} weight="bold" color={C.green}>
            Consulta · {submitted}
          </T>
          {pending && (
            <View style={styles.pending} accessibilityLiveRegion="polite">
              <ActivityIndicator size="small" color={C.green} />
              <T size={14} color={C.muted}>
                {thinking ? 'Interpretando tu consulta…' : 'Consultando en belo…'}
              </T>
            </View>
          )}
          {answer ? (
            <T accessibilityLiveRegion="polite">{hideAnswer ? 'Los importes están ocultos.' : answer}</T>
          ) : null}
          {error ? (
            <>
              <T size={14} color={C.danger} accessibilityLiveRegion="polite">
                {error}
              </T>
              <Button small tone="outline" disabled={busy} onPress={() => ask(submitted, true)}>
                Reintentar consulta
              </Button>
            </>
          ) : null}
          {cited.map((entry) => (
            <Button
              key={entry.id}
              small
              tone="outline"
              disabled={busy}
              accessibilityLabel={
                'Ver en el registro: ' + entry.title + ', ' + new Date(entry.at).toLocaleDateString('es')
              }
              onPress={() => openTab('log')}
            >
              {'Ver en el registro · ' + entry.title + ' · ' + new Date(entry.at).toLocaleDateString('es')}
            </Button>
          ))}
          {evidence?.found?.map((m) => {
            const name = m.who || 'Remitente sin identificar';
            const date = new Date(m.date);
            const details = [
              statusText(m.status, m.approval),
              m.date && Number.isFinite(date.getTime()) && date.toLocaleDateString('es'),
            ]
              .filter(Boolean)
              .join(' · ');
            const amount = account.hidden ? '••••' : moneyText(m.amount, m.currency);
            return (
              <Pressable
                key={m.id}
                accessibilityRole="button"
                accessibilityLabel={['Ver comprobante', name, !account.hidden && amount, details]
                  .filter(Boolean)
                  .join(', ')}
                accessibilityState={{ disabled: busy }}
                disabled={busy}
                onPress={() => onOpenReceipt(m.id, state.filter)}
                style={({ pressed, hovered, focused }) => [
                  styles.receipt,
                  hovered && styles.hover,
                  pressed && styles.pressed,
                  focused && focusRing,
                ]}
              >
                <View style={styles.receiptCopy}>
                  <T size={14} weight="bold">
                    {name} · {amount}
                  </T>
                  <Note>{details}</Note>
                </View>
                <T size={13} weight="medium" color={C.green}>
                  Ver comprobante
                </T>
              </Pressable>
            );
          })}
          {evidence && (
            <Note>
              Consultado {new Date(evidence.checkedAt).toLocaleString('es')}.
              {evidence.truncated ? ' La búsqueda cubre parte del período.' : ''}
            </Note>
          )}
          {intentAction && !pending && (
            <Button small tone="outline" disabled={busy} onPress={openIntent}>
              Abrir {CAPABILITIES[intentAction].title.toLowerCase()}
            </Button>
          )}
        </View>
      ) : null}
      <T size={14} weight="medium">
        Preguntas sugeridas
      </T>
      <View style={line}>
        {['verify', 'cash', 'projects', 'pending'].map((key) => {
          const prompt = CAPABILITIES[key].prompt;
          return (
            <Button
              key={key}
              small
              tone="outline"
              disabled={busy || (pending && submitted === prompt)}
              onPress={() => ask(prompt)}
            >
              {prompt}
            </Button>
          );
        })}
      </View>
    </Panel>
  );
}

export const emptyConversation = {
  question: '',
  submitted: '',
  answer: '',
  intentAction: null,
  evidence: null,
  filter: null,
  pending: false,
  thinking: false,
  cites: [],
  fromModel: false,
  error: '',
};

const styles = StyleSheet.create({
  result: { backgroundColor: C.paper, borderRadius: 12, borderWidth: 1, borderColor: C.line, padding: 13, gap: 10 },
  pending: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  receipt: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    minHeight: 48,
    padding: 10,
    backgroundColor: C.surface,
    borderRadius: 9,
  },
  receiptCopy: { flexGrow: 1, flexBasis: 150, gap: 2 },
  hover: { backgroundColor: C.soft },
  pressed: { opacity: 0.75 },
});
