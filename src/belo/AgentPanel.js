import { useRef, useState } from 'react';
import { Button, T } from '../ui';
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
import { Choices, Entry, Note, Panel, statusText } from './components';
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
  log: 'Cada operación que Praxis comprueba queda acá con su explicación.',
};
const fallback =
  'Puedo ayudarte a consultar la cuenta conectada, recibir cripto, revisar un Pix, preparar un pago y seguir metas con los datos de belo.';

async function freshAccount(account) {
  const next = await account.refresh();
  if (next?.balanceError) throw next.balanceError;
  return next;
}

export default function AgentPanel({ client, account, settingsRef, load, busy, openTab, pay, memory }) {
  const [state, setState] = useState(memory.current);
  const request = useRef(0);
  const update = (patch) =>
    setState((previous) => {
      const next = { ...previous, ...patch };
      memory.current = next;
      return next;
    });

  function ask(value = state.question) {
    const action = intent(value);
    const profile = settingsRef.current.book.profile;
    const message =
      action === 'profiles'
        ? profile
          ? 'Tu perfil confirmado es ' + profileTypes[profile.type] + '. Elegí un ingreso para ver su reparto.'
          : 'Confirmá cómo recibís tus ingresos para calcular un reparto.'
        : action
          ? guidance[action]
          : fallback;
    update({ question: value, intentAction: action, evidence: null, answer: message });
    const ticket = ++request.current;
    const answer = (task) =>
      void load(async () => {
        const result = await task();
        if (result && ticket === request.current) update(result);
      });
    const parsed = questionFilters(value);
    if (!parsed.currency && ['balances', 'verify'].includes(action))
      parsed.currency = settingsRef.current.book.preferences.currency || '';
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
          evidence: { ...parsed, ...read, found },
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
          evidence: { ...parsed, ...read },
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
    const filter = questionFilters(state.question);
    if (!filter.currency && state.intentAction === 'verify')
      filter.currency = settingsRef.current.book.preferences.currency || '';
    if (!/mes|hoy|días/i.test(state.question)) delete filter.days;
    if (state.intentAction === 'pay') {
      return pay({
        kind: /pix/i.test(state.question) ? 'pix' : 'transfer',
        amount: filter.amount || undefined,
        currency: filter.currency || undefined,
      });
    }
    return openTab(state.intentAction, filter);
  }

  const { question, answer, intentAction, evidence } = state;
  return (
    <Panel title="Consultor de finanzas" hint="Preguntá por tu cuenta de belo o elegí un recorrido.">
      <Entry
        label="Tu consulta"
        value={question}
        onChange={(value) => update({ question: value })}
        placeholder="¿Me llegó un cobro?"
      />
      <Button disabled={busy || !question.trim()} onPress={() => ask()}>
        Consultar
      </Button>
      <Choices
        items={['verify', 'cash', 'projects', 'pending'].map((key) => [key, CAPABILITIES[key].prompt])}
        onChange={(id) => ask(CAPABILITIES[id].prompt)}
      />
      {answer ? <T accessibilityLiveRegion="polite">{answer}</T> : null}
      {evidence?.found?.slice(0, 3).map((m) => (
        <Note key={m.id}>
          {moneyText(m.amount, m.currency)} · {m.who || 'Remitente sin identificar'} ·{' '}
          {statusText(m.status, m.approval)} · {m.date ? new Date(m.date).toLocaleDateString('es') : ''}
        </Note>
      ))}
      {evidence && (
        <Note>
          Consultado {new Date(evidence.checkedAt).toLocaleString('es')}.
          {evidence.truncated ? ' La búsqueda cubre parte del período.' : ''}
        </Note>
      )}
      {intentAction && (
        <Button small tone="outline" disabled={busy} onPress={openIntent}>
          Abrir {CAPABILITIES[intentAction].title.toLowerCase()}
        </Button>
      )}
    </Panel>
  );
}

export const emptyConversation = { question: '', answer: '', intentAction: null, evidence: null };
