import { useState } from 'react';
import { View } from 'react-native';
import { Button, C, T } from '../ui';
import { Panel, Entry, Note, line } from './components';
import { moneyText } from './MovementViews';
import { StepStrip } from './SafetySteps';
import { currencyCode, decimalMinor } from '../../shared/belo-finance.mjs';
import { describeDecision, monthSpent, rulesFrom } from '../../shared/praxis-rules.mjs';

const operations = [
  ['pix', 'Pix'],
  ['transfer', 'Transferencia'],
  ['swap', 'Conversión'],
];
const fields = [
  ['monthly', 'Presupuesto del mes'],
  ['perOperation', 'Tope por operación'],
  ['keep', 'Mínimo a conservar'],
];
const statusNames = {
  blocked: 'Bloqueada',
  requested: 'Aprobación solicitada',
  success: 'Completada',
  failed: 'Rechazada',
  expired: 'Vencida',
};
const invalid = (value) => !!value.trim() && !(decimalMinor(value.trim().replace(',', '.')) > 0n);

export function RulesPanel({ rules, decisions, onSave, ready, busy, saveable }) {
  const [draft, setDraft] = useState(rules);
  const [currency, setCurrency] = useState('');
  const spent = monthSpent(decisions);
  const toggle = (kind) => setDraft({ ...draft, operations: { ...draft.operations, [kind]: !draft.operations[kind] } });
  const setLimit = (code, key, value) =>
    setDraft({ ...draft, limits: { ...draft.limits, [code]: { ...draft.limits[code], [key]: value } } });
  const addCurrency = () => {
    const code = currencyCode(currency);
    if (code && !draft.limits[code])
      setDraft({ ...draft, limits: { ...draft.limits, [code]: { monthly: '', perOperation: '', keep: '' } } });
    setCurrency('');
  };
  const hasInvalid = Object.values(draft.limits).some((limit) => fields.some(([key]) => invalid(limit[key] ?? '')));
  return (
    <Panel
      title="Reglas de Praxis"
      hint="Praxis comprueba estas reglas antes de pedir la aprobación en belo. Un campo vacío no pone límite."
    >
      <T weight="bold">Operaciones que Praxis puede preparar</T>
      <View style={line}>
        {operations.map(([kind, name]) => (
          <Button
            key={kind}
            small
            selected={draft.operations[kind]}
            tone={draft.operations[kind] ? 'primary' : 'outline'}
            onPress={() => toggle(kind)}
          >
            {name}
            {draft.operations[kind] ? ' · habilitada' : ' · deshabilitada'}
          </Button>
        ))}
      </View>
      {Object.entries(draft.limits).map(([code, limit]) => (
        <View key={code} style={{ gap: 8 }}>
          <T size={17} weight="bold" accessibilityRole="header">
            {code}
          </T>
          {limit.monthly && !invalid(limit.monthly) ? (
            <Note>
              Usado este mes · {moneyText(spent[code] ?? '0', code)} de{' '}
              {moneyText(limit.monthly.replace(',', '.'), code)}
            </Note>
          ) : null}
          {fields.map(([key, label]) => (
            <View key={key} style={{ gap: 4 }}>
              <Entry
                label={label + ' en ' + code}
                value={limit[key] ?? ''}
                onChange={(value) => setLimit(code, key, value)}
                keyboardType="decimal-pad"
              />
              {invalid(limit[key] ?? '') ? (
                <T size={14} color={C.danger}>
                  Escribí un importe mayor que cero, por ejemplo 100 o 100,50.
                </T>
              ) : null}
            </View>
          ))}
        </View>
      ))}
      <Entry label="Agregar límites para otra moneda" value={currency} onChange={setCurrency} placeholder="Ej. USDC" />
      <Button small tone="outline" disabled={!currency.trim()} onPress={addCurrency}>
        Agregar moneda
      </Button>
      {!saveable && (
        <Note>
          Praxis todavía no identificó tu cuenta, así que no puede guardar reglas ni pedir aprobaciones. Abrí Recibir
          cripto para reintentar.
        </Note>
      )}
      <Button disabled={!ready || busy || hasInvalid || !saveable} onPress={() => onSave(rulesFrom(draft))}>
        Guardar reglas
      </Button>
    </Panel>
  );
}

export function DecisionLog({ decisions, desktop = false }) {
  return (
    <Panel title="Registro de decisiones" hint="Cada operación que Praxis comprueba queda acá con su explicación.">
      {decisions.length === 0 && <Note>Todavía no hay decisiones registradas.</Note>}
      {decisions.map((entry, index) => (
        <View
          key={entry.id}
          style={[{ gap: 4 }, index > 0 && { borderTopWidth: 1, borderColor: C.line, paddingTop: 16 }]}
        >
          <T weight="bold" color={entry.status === 'blocked' ? C.danger : C.ink}>
            {statusNames[entry.status]}
          </T>
          <StepStrip key={entry.status} entry={entry} desktop={desktop} />
          <T>{describeDecision(entry, moneyText, { rules: false })}</T>
          <Note>
            {new Date(entry.at).toLocaleString('es')}
            {entry.destination ? ' · ' + entry.destination : ''}
          </Note>
        </View>
      ))}
    </Panel>
  );
}
