import { useState } from 'react';
import { View } from 'react-native';
import { Button, T } from '../ui';
import { Choices, Entry, Note, Panel, line } from './components';
import { moneyText, Receipt } from './MovementViews';
import { MovementPicker } from './MovementPicker';
import {
  balanceCode,
  movementValue,
  profilePreview,
  profileTypes,
  recommendProfile,
  replaceEntry,
  validateProfile,
} from '../../shared/praxis-plans.mjs';
import { decimalMinor, plainAmount } from '../../shared/belo-finance.mjs';

const blankProfile = { type: '', save: '30', invest: '0', target: '', cushion: '', vaultId: '' };
const namedVault = (v) => v.name ?? v.details?.name ?? 'Alcancía';
const entryValue = (value) => (value == null ? '' : String(value));

export function Remittance({ movements, inspectMovement, pay, busy, book }) {
  const [source, setSource] = useState(null);
  const [protectedAmount, setProtected] = useState('');
  const [previous, setPrevious] = useState(null);
  const [showReceipt, setShowReceipt] = useState(false);
  const settled = movements.filter((row) => row.status === 'success');
  const floor = plainAmount(protectedAmount) || '0';
  const invalidFloor = !!protectedAmount.trim() && decimalMinor(protectedAmount.trim().replace(',', '.')) == null;
  const blocked = book.payments.find(
    (v) => v.ref.type === 'remittance' && v.ref.id === source?.id && ['requested', 'review', 'paid'].includes(v.status),
  );
  const choose = (row) =>
    inspectMovement(row).then((result) => {
      if (result?.status === 'success') {
        setPrevious(result);
        setShowReceipt(true);
      }
    });
  const prepare = () => {
    const { amount, currency } = previous ? movementValue(previous) : {};
    const context =
      previous && amount && currency
        ? { ref: { type: 'remittance', id: source.id }, amount, currency, label: previous.who || 'Remesa familiar' }
        : null;
    pay({
      kind: previous?.pix ? 'pix' : 'transfer',
      amount,
      currency,
      sourceCurrency: source.currency,
      protectedAmount: floor,
      incomingAmount: source.amount,
      movement: previous,
      label: previous?.who || 'Pago familiar',
      context,
      contextRef: !context ? { type: 'remittance', id: source.id } : null,
    });
  };
  return (
    <View style={{ gap: 14 }}>
      <MovementPicker
        title="Elegir un aporte familiar acreditado"
        rows={settled.filter((row) => row.kind === 'in')}
        selected={source?.id}
        onPick={(row) =>
          inspectMovement(row).then((latest) => {
            if (latest?.kind === 'in' && latest.status === 'success') {
              setSource(latest);
              setPrevious(null);
              setShowReceipt(false);
            }
          })
        }
        label="Usar este abono"
      />
      {source && (
        <>
          <Panel title="Plan de la remesa">
            <T weight="bold">Abono recibido · {moneyText(source.amount, source.currency)}</T>
            <Entry
              label={'Quiero conservar en ' + source.currency}
              value={protectedAmount}
              onChange={setProtected}
              keyboardType="decimal-pad"
            />
            <Note>
              La revisión usa el saldo actual y los débitos de la nueva cotización. Elegí un pago anterior o prepará un
              primer pago.
            </Note>
            {blocked && <Note>Este abono tiene un pago asociado. Su estado aparece en Pendientes.</Note>}
            {previous && showReceipt && <Receipt movement={previous} />}
            <View style={line}>
              <Button disabled={busy || !!blocked || invalidFloor} onPress={prepare}>
                {previous ? 'Cotizar el pago anterior' : 'Preparar el primer pago'}
              </Button>
              {previous && (
                <Button small tone="outline" onPress={() => setPrevious(null)}>
                  Elegir otro destino
                </Button>
              )}
            </View>
          </Panel>
          <MovementPicker
            title="Pagos anteriores"
            rows={settled.filter((row) => row.kind === 'out')}
            selected={previous?.id}
            onPick={choose}
            label="Elegir este pago"
          />
        </>
      )}
    </View>
  );
}

export function FinancialProfiles({ book, movements, vaults, mutate, inspectMovement, busy, ready, goals, projects }) {
  const [description, setDescription] = useState('');
  const [suggestion, setSuggestion] = useState('');
  const [draft, setDraft] = useState(() => ({ ...blankProfile, ...book.profile }));
  const [source, setSource] = useState(null);
  const [incomeType, setIncomeType] = useState('salary');
  const [linksOpen, setLinksOpen] = useState(false);
  const [fundedBy, setFundedBy] = useState('commission');
  const saved = book.profile;
  const preview = saved && source ? profilePreview(saved, source, vaults, incomeType) : null;
  const set = (fields) => setDraft({ ...draft, ...fields });
  const associate = (row) =>
    inspectMovement(row).then((movement) => {
      if (!movement?.who || movement.kind !== 'out' || movement.status !== 'success') return;
      return mutate((current) => {
        const links = current.profile?.links ?? [];
        const key = movement.who.trim().toLowerCase();
        return {
          ...current,
          profile: {
            ...current.profile,
            links: [
              ...links.filter((link) => link.id !== movement.id),
              {
                id: movement.id,
                key,
                label: movement.who,
                currency: movement.currency,
                source: fundedBy,
                date: movement.date,
              },
            ].slice(-80),
          },
        };
      });
    });
  const shifts = (saved?.links ?? []).filter(
    (entry, _, links) =>
      entry.source === 'salary' &&
      links.some(
        (prior) =>
          prior.source === 'commission' &&
          prior.key === entry.key &&
          prior.currency === entry.currency &&
          prior.date &&
          entry.date &&
          prior.date < entry.date,
      ),
  );
  return (
    <View style={{ gap: 14 }}>
      <Panel
        title="Mi perfil financiero"
        hint="El perfil define un reparto para revisar. Las asignaciones se ven como un plan hasta que las confirmes en belo."
      >
        <Entry
          label="Cómo recibo y uso mis ingresos"
          value={description}
          onChange={setDescription}
          multiline
          placeholder="Tengo sueldo fijo y cobro comisiones algunos meses"
        />
        <Button
          small
          tone="outline"
          disabled={!description.trim()}
          onPress={() => {
            const result = recommendProfile(description);
            setSuggestion(result ? profileTypes[result] : 'Elegí el perfil que mejor describa tus ingresos.');
            if (result) set({ type: result });
          }}
        >
          Sugerir perfil
        </Button>
        {suggestion ? <Note>{suggestion}</Note> : null}
        <Choices items={Object.entries(profileTypes)} value={draft.type} onChange={(type) => set({ type })} />
        {['commissions', 'shop'].includes(draft.type) && (
          <Entry
            label={draft.type === 'shop' ? 'Porcentaje para reposición' : 'Porcentaje de la comisión para ahorro'}
            value={entryValue(draft.save)}
            onChange={(save) => set({ save })}
            keyboardType="number-pad"
          />
        )}
        {['commissions', 'variable', 'business'].includes(draft.type) && (
          <Entry
            label="Porcentaje para capital de inversión"
            value={entryValue(draft.invest)}
            onChange={(invest) => set({ invest })}
            keyboardType="number-pad"
          />
        )}
        {['variable', 'business'].includes(draft.type) && (
          <>
            <Entry
              label={draft.type === 'variable' ? 'Ingreso objetivo por abono' : 'Reserva operativa objetivo'}
              value={entryValue(draft.target)}
              onChange={(target) => set({ target })}
              keyboardType="decimal-pad"
            />
            {draft.type === 'variable' && (
              <Entry
                label="Meta del colchón"
                value={entryValue(draft.cushion)}
                onChange={(cushion) => set({ cushion })}
                keyboardType="decimal-pad"
              />
            )}
            <T weight="bold">Alcancía que querés observar</T>
            <Choices
              items={[
                ['', 'Por vincular'],
                ...vaults.map((vault) => [vault.id, namedVault(vault) + ' · ' + balanceCode(vault)]),
              ]}
              value={draft.vaultId}
              onChange={(vaultId) => set({ vaultId })}
            />
            {draft.type === 'business' && (
              <Note>
                Las aprobaciones de una cuenta de empresa se gestionan en belo con los permisos de la cuenta conectada.
              </Note>
            )}
          </>
        )}
        <Button
          disabled={busy || !ready || !draft.type}
          onPress={() =>
            mutate((current) => ({
              ...current,
              profile: { ...validateProfile(draft), links: current.profile?.links ?? [] },
            }))
          }
        >
          Confirmar perfil
        </Button>
        {saved && <Note>Perfil confirmado · {profileTypes[saved.type]}</Note>}
      </Panel>
      {saved && (
        <MovementPicker
          title="Aplicar perfil a un abono"
          rows={movements.filter((m) => m.kind === 'in' && m.status === 'success')}
          selected={source?.id}
          label="Revisar este abono"
          onPick={(row) => inspectMovement(row).then(setSource)}
        />
      )}
      {preview && (
        <Panel title="Reparto previsto del ingreso">
          <T weight="bold">
            Ingreso de {source.who || 'belo'} · {moneyText(preview.amount, preview.currency)}
          </T>
          {saved.type === 'commissions' && (
            <Choices
              items={[
                ['salary', 'Sueldo'],
                ['commission', 'Comisión'],
              ]}
              value={incomeType}
              onChange={setIncomeType}
            />
          )}
          {preview.parts.map((part) => (
            <Note key={part.label}>
              {part.label} · {moneyText(part.amount, preview.currency)}
            </Note>
          ))}
          {preview.explanation && <Note>{preview.explanation}</Note>}
          <Button
            small
            tone="outline"
            disabled={!ready || busy}
            onPress={() =>
              mutate((current) => ({
                ...current,
                profileReviews: [
                  {
                    id: source.id,
                    type: saved.type,
                    incomeType,
                    ...preview,
                    at: new Date().toISOString(),
                  },
                  ...current.profileReviews.filter((row) => row.id !== source.id),
                ].slice(0, 100),
              }))
            }
          >
            {book.profileReviews.some((row) => row.id === source.id)
              ? 'Actualizar reparto guardado'
              : 'Guardar reparto del ingreso'}
          </Button>
          {preview.parts
            .filter(
              (part) =>
                Number(part.amount) > 0 &&
                [
                  'Ahorro',
                  'Capital para invertir',
                  'Próxima reposición',
                  'Completar el colchón',
                  'Reserva operativa',
                ].includes(part.label),
            )
            .map((part) => (
              <Button
                key={part.label}
                small
                tone="outline"
                disabled={!ready || busy}
                onPress={() =>
                  mutate((current) =>
                    replaceEntry(current, 'reserves', {
                      id: 'profile:' + source.id + ':' + part.label,
                      label: part.label + ' · ' + (source.who || 'Abono'),
                      amount: part.amount,
                      currency: preview.currency,
                    }),
                  )
                }
              >
                Anotar reserva de {part.label.toLowerCase()}
              </Button>
            ))}
          {saved.type === 'studio' ? (
            <Button small tone="outline" onPress={projects}>
              Abrir acuerdos de proyecto
            </Button>
          ) : (
            <Button small tone="outline" onPress={goals}>
              Consultar metas y alcancías
            </Button>
          )}
        </Panel>
      )}
      {book.profileReviews.length > 0 && (
        <Panel title="Repartos guardados">
          {book.profileReviews.slice(0, 6).map((item) => (
            <View key={item.id} style={{ gap: 5 }}>
              <T weight="bold">
                {profileTypes[item.type]} · {moneyText(item.amount, item.currency)}
              </T>
              <Note>{item.parts.map((part) => part.label + ' ' + part.amount).join(' · ')}</Note>
            </View>
          ))}
        </Panel>
      )}
      {saved?.type === 'commissions' && (
        <Panel title="Gastos cubiertos por sueldo o comisión">
          {shifts.map((entry) => (
            <T key={entry.id}>{entry.label} antes estaba asociado a una comisión y ahora lo vinculaste al sueldo.</T>
          ))}
          <Button small tone="outline" onPress={() => setLinksOpen(!linksOpen)}>
            {linksOpen ? 'Cerrar selección' : 'Vincular fuente a un gasto'}
          </Button>
          {linksOpen && (
            <>
              <Choices
                items={[
                  ['commission', 'Comisión'],
                  ['salary', 'Sueldo'],
                ]}
                value={fundedBy}
                onChange={setFundedBy}
              />
              <MovementPicker
                title="Gasto liquidado"
                rows={movements.filter((m) => m.kind === 'out' && m.status === 'success' && m.who)}
                onPick={associate}
                label="Confirmar la fuente elegida"
              />
            </>
          )}
        </Panel>
      )}
    </View>
  );
}
