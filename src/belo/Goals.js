import { useState } from 'react';
import { View } from 'react-native';
import { Button, C, T } from '../ui';
import { goalProgress, goalSuggestions, unwrap } from '../../shared/belo-consultor.mjs';
import { plainAmount } from '../../shared/belo-finance.mjs';
import { Choices, Entry, line, Note, Panel } from './components';
import { moneyText } from './MovementViews';

const newGoal = { name: '', type: 'savings', amount: '', currency: '', vaultId: '', observeBalance: false, due: '' };
const nameOf = (vault) => vault.name ?? vault.details?.name ?? vault.details?.goal ?? 'Alcancía';
export const codeOf = (v) => v.currencyCode ?? v.currency;
const kindLabel = { savings: 'Ahorro', investment: 'Capital para inversión' };
function dateValid(value) {
  if (!value) return true;
  if (!/^\d{4}-\d\d-\d\d$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}
function goalId() {
  return 'goal-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
}
export default function Goals({
  balances,
  vaults,
  client,
  history,
  tags,
  settings,
  onSave,
  loadHistory,
  run,
  busy,
  ready,
}) {
  const [draft, setDraft] = useState(newGoal);
  const [vaultDetail, setDetail] = useState(null);
  const [currency, setCurrency] = useState('');
  const [looking, setLooking] = useState(false);
  const { goals, incomePattern, coverageConfirmed } = settings;
  const currencies = [...new Set([...balances, ...vaults].map(codeOf).filter(Boolean))];
  const selectedCurrency = currency || (currencies.length === 1 ? currencies[0] : '');
  const suggestions = goalSuggestions({
    history,
    tags,
    goals,
    currency: selectedCurrency,
    incomePattern,
    coverageConfirmed,
  });
  const set = (values) => setDraft((current) => ({ ...current, ...values }));
  const target = plainAmount(draft.amount);
  const tracked = new Set(goals.filter((goal) => goal.id !== draft.id && goal.vaultId).map((goal) => goal.vaultId));
  const available = vaults.filter((v) => v.id && codeOf(v) === draft.currency && !tracked.has(v.id));
  const save = () =>
    onSave((s) => {
      const id = draft.id || goalId();
      const value = { ...draft, id, name: draft.name.trim(), amount: target };
      return {
        ...s,
        goals: s.goals.some((item) => item.id === id)
          ? s.goals.map((item) => (item.id === id ? value : item))
          : [...s.goals, value],
      };
    }).then((ok) => {
      if (ok) setDraft(newGoal);
    });
  return (
    <View style={{ gap: 14 }}>
      <Panel
        title="Alcancías de belo"
        hint="Consultá el saldo y lo que ya rindió cada alcancía. Los movimientos de una alcancía se hacen en belo."
      >
        {vaults.length === 0 && <Note>La conexión no devolvió alcancías disponibles.</Note>}
        {vaults.map((vault) => (
          <View key={vault.id} style={line}>
            <T weight="bold">
              {nameOf(vault)} · {moneyText(vault.balance, codeOf(vault))}
            </T>
            <Button
              small
              tone="outline"
              disabled={busy}
              onPress={() =>
                run(async () => {
                  const data = unwrap(await client.call('get_vault', { vaultId: vault.id }));
                  if (!data) throw new Error('belo no devolvió el detalle de la alcancía.');
                  setDetail({ ...vault, ...data });
                })
              }
            >
              Ver rendimiento
            </Button>
          </View>
        ))}
        {vaultDetail && (
          <View style={{ gap: 5 }}>
            <T weight="bold">{nameOf(vaultDetail)}</T>
            {vaultDetail.isYieldActive && vaultDetail.rate ? (
              <Note>Tasa anual informada · {vaultDetail.rate}</Note>
            ) : null}
            <T>Este mes · {moneyText(vaultDetail.earned?.month, codeOf(vaultDetail))}</T>
            <T>Acumulado · {moneyText(vaultDetail.earned?.total, codeOf(vaultDetail))}</T>
          </View>
        )}
      </Panel>
      <Panel
        title="Mis metas"
        hint="Una meta registra el objetivo y su avance. Podés vincular una alcancía o seguir un saldo de belo."
      >
        {!goals.length && <Note>Creá una meta de ahorro o de capital que quieras reunir para invertir.</Note>}
        {goals.map((goal) => {
          const progress = goalProgress(goal, vaults, balances);
          return (
            <View key={goal.id} style={{ gap: 6, borderBottomWidth: 1, borderColor: C.line, paddingBottom: 11 }}>
              <T weight="bold">
                {goal.name} · {kindLabel[goal.type]}
              </T>
              <T>
                Objetivo {moneyText(goal.amount, goal.currency)}
                {goal.due ? ' · ' + goal.due : ''}
              </T>
              {progress ? (
                <>
                  <View style={{ height: 7, borderRadius: 4, backgroundColor: C.track, overflow: 'hidden' }}>
                    <View style={{ width: progress.percent + '%', height: '100%', backgroundColor: C.green }} />
                  </View>
                  <Note>
                    {progress.percent}% ·{' '}
                    {progress.reached ? 'Meta alcanzada' : 'Faltan ' + moneyText(progress.remaining, goal.currency)}
                    {goal.observeBalance ? ' · Saldo observado' : ' · Saldo de alcancía'}.
                  </Note>
                </>
              ) : (
                <Note>Vinculá una fuente de la misma moneda para consultar el avance.</Note>
              )}
              <View style={line}>
                <Button small tone="outline" disabled={busy} onPress={() => setDraft(goal)}>
                  Editar
                </Button>
                <Button
                  small
                  tone="ghost"
                  disabled={busy}
                  onPress={() =>
                    onSave((s) => ({ ...s, goals: s.goals.filter((g) => g.id !== goal.id) })).then((ok) => {
                      if (ok && draft.id === goal.id) setDraft(newGoal);
                    })
                  }
                >
                  Eliminar meta
                </Button>
              </View>
            </View>
          );
        })}
        <T weight="bold">{draft.id ? 'Editar objetivo' : 'Nuevo objetivo'}</T>
        <Choices items={Object.entries(kindLabel)} value={draft.type} onChange={(type) => set({ type })} />
        {draft.type === 'investment' && (
          <Note>
            Esta meta sigue el capital que querés reunir en belo. Las cifras de rendimiento son históricas y provienen
            de la alcancía.
          </Note>
        )}
        <Entry label="Nombre de la meta" value={draft.name} onChange={(name) => set({ name })} />
        <Choices
          items={currencies.map((code) => [code, code])}
          value={draft.currency}
          onChange={(code) => set({ currency: code, vaultId: '', observeBalance: false })}
        />
        <Entry
          label="Importe objetivo"
          value={draft.amount}
          onChange={(amount) => set({ amount })}
          keyboardType="decimal-pad"
        />
        <Entry
          label="Fecha objetivo (opcional)"
          value={draft.due}
          onChange={(due) => set({ due })}
          placeholder="AAAA-MM-DD"
        />
        <T weight="bold">Consultar avance con</T>
        <Choices
          items={[['', 'Sin vincular'], ['balance', 'Saldo de belo'], ...available.map((v) => [v.id, nameOf(v)])]}
          value={draft.observeBalance ? 'balance' : draft.vaultId}
          onChange={(id) => set({ vaultId: id === 'balance' ? '' : id, observeBalance: id === 'balance' })}
        />
        {(draft.observeBalance || !dateValid(draft.due)) && (
          <Note>
            {!dateValid(draft.due)
              ? 'Ingresá una fecha válida.'
              : 'El saldo observado puede incluir plata destinada a otros gastos.'}
          </Note>
        )}
        <Button
          disabled={
            !ready ||
            busy ||
            !target ||
            !draft.name.trim() ||
            draft.name.length > 80 ||
            !draft.currency ||
            !dateValid(draft.due) ||
            (goals.length >= 50 && !draft.id)
          }
          onPress={save}
        >
          Guardar meta
        </Button>
      </Panel>
      <Panel title="Sugerir una primera meta">
        <T weight="bold">¿Cómo varían tus ingresos?</T>
        <Choices
          items={[
            ['regular', 'Regulares'],
            ['variable', 'Variables'],
            ['', 'Prefiero omitirlo'],
          ]}
          value={incomePattern}
          onChange={(incomePattern) => onSave((s) => ({ ...s, incomePattern }))}
        />
        <Button
          small
          tone={coverageConfirmed ? 'light' : 'outline'}
          disabled={busy || !ready}
          onPress={() => onSave((s) => ({ ...s, coverageConfirmed: !s.coverageConfirmed }))}
        >
          {coverageConfirmed
            ? 'Cobertura confirmada · cambiar'
            : 'Mis ingresos y gastos esenciales aparecen en este historial'}
        </Button>
        <Choices items={currencies.map((code) => [code, code])} value={selectedCurrency} onChange={setCurrency} />
        <Button
          small
          tone="outline"
          disabled={busy || !selectedCurrency || !coverageConfirmed}
          onPress={() => {
            setLooking(true);
            loadHistory(180);
          }}
        >
          Analizar mis gastos en esa moneda
        </Button>
        {looking ? (
          <>
            <T>{suggestions.text}</T>
            {suggestions.amount && (
              <>
                <Note>
                  {moneyText(suggestions.amount, selectedCurrency)} · Períodos observados{' '}
                  {suggestions.months.join(', ')}
                </Note>
                <Button
                  small
                  tone="outline"
                  onPress={() =>
                    setDraft({
                      ...newGoal,
                      name: suggestions.name,
                      type: suggestions.type,
                      amount: suggestions.amount,
                      currency: selectedCurrency,
                    })
                  }
                >
                  Usar como borrador
                </Button>
              </>
            )}
          </>
        ) : (
          <Note>
            La sugerencia se basa en gastos esenciales clasificados dentro de belo. Elegí la moneda en la que querés
            medirla.
          </Note>
        )}
      </Panel>
    </View>
  );
}
