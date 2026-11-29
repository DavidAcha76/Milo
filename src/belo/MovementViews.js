import { useContext, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, View } from 'react-native';
import { Button, C, T } from '../ui';
import {
  amountParts,
  category,
  displayAmount,
  decimalMinor,
  fromMinor,
  labels,
  merchantCategoryKey,
  movementNetwork,
  inCategories,
  outCategories,
  pixAmount,
  plainAmount,
  splitPix,
} from '../../shared/belo-finance.mjs';
import { Panel, Entry, Choices, Note, line, displayAsset, shareText, statusText } from './components';
import { TravelTracking } from './TravelTracking';
import { saveTravel } from '../../shared/praxis-plans.mjs';
import { networkName } from '../../shared/belo-receive.mjs';
import { Reveal, ScrollContext } from '../scroll';

export const moneyText = (amount, currency) =>
  [displayAmount(amount) ?? 'Importe sin confirmar', displayAsset(currency)].filter(Boolean).join(' ');
export const bucket = (items) =>
  Object.entries(items)
    .map(([currency, amount]) => moneyText(amount, currency))
    .join(' · ');
export function Receipt({ movement }) {
  const { receipt, metadata, who, approval } = movement;
  const debits = Array.isArray(receipt.debits) ? receipt.debits : [];
  const [feeCurrency, fee] = amountParts(receipt.fee, receipt.feeCurrency ?? movement.currency);
  const [taxCurrency, taxAmount] = amountParts(receipt.taxes, movement.currency);
  const hash = receipt.transactionHash ?? metadata.transactionHash;
  const ref = receipt.bankReference ?? receipt.reference;
  const network = movementNetwork(movement);
  return (
    <View style={{ gap: 5 }}>
      <T weight="bold">
        {who || 'Movimiento de belo'} · {statusText(movement.status, approval)}
      </T>
      <T>
        {moneyText(movement.amount, movement.currency)} ·{' '}
        {movement.date ? new Date(movement.date).toLocaleString('es') : 'Sin fecha'}
      </T>
      {debits.map((value, i) => {
        const [currency, amount] = amountParts(value);
        return <Note key={i}>Débito {moneyText(amount, currency)}</Note>;
      })}
      {typeof fee === 'string' && <Note>Comisión {moneyText(fee, feeCurrency)}</Note>}
      {typeof taxAmount === 'string' && <Note>Impuestos {moneyText(taxAmount, taxCurrency)}</Note>}
      {network ? <Note>Red {networkName(network)}</Note> : null}
      {hash ? (
        <T selectable size={13}>
          Hash {hash}
        </T>
      ) : null}
      {ref ? (
        <T selectable size={13}>
          Referencia {ref}
        </T>
      ) : null}
    </View>
  );
}

export function Summary({ value }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <View style={{ gap: 8 }}>
      <View style={{ alignSelf: 'flex-start' }}>
        <Button small tone="outline" expanded={expanded} onPress={() => setExpanded(!expanded)}>
          {expanded ? 'Ocultar resumen del período' : 'Ver resumen del período'}
        </Button>
      </View>
      {value.truncated && <Note>Vista parcial. Acotá las fechas para obtener un total completo.</Note>}
      {expanded && (
        <Panel title="Resumen del período">
          <T>Entradas registradas · {bucket(value.income) || 'Sin entradas identificadas'}</T>
          <T>Salidas registradas · {bucket(value.sent) || 'Sin salidas identificadas'}</T>
          <T>Comisiones informadas · {bucket(value.fees) || 'Sin comisiones informadas'}</T>
          {Object.entries(value.categories).map(([code, amounts]) => (
            <Note key={code}>
              {labels[code]} · {bucket(amounts)}
            </Note>
          ))}
          {value.pending > 0 && <Note>{value.pending} movimientos en proceso o esperando aprobación.</Note>}
          {value.unknown > 0 && <Note>{value.unknown} movimientos sin dirección verificable.</Note>}
          {value.debitFallback > 0 && (
            <Note>
              En {value.debitFallback} salidas se usó el importe del movimiento porque faltan los débitos del
              comprobante.
            </Note>
          )}
          <Note>
            Consultado {new Date(value.checkedAt).toLocaleString('es')}. El historial del MCP cubre movimientos de la
            cuenta y omite consumos de tarjeta.
          </Note>
        </Panel>
      )}
    </View>
  );
}

export function MovementList({
  matches,
  tags,
  open,
  selected,
  saveTag,
  mode,
  onClose,
  opening = null,
  loaded = true,
  busy = false,
}) {
  const [visible, setVisible] = useState(12);
  const [remember, setRemember] = useState(false);
  const { scroll, content } = useContext(ScrollContext);
  const returnTo = useRef(null);
  const buttons = useRef(new Map());
  const listHeading = useRef(null);
  const detailHeading = useRef(null);
  const focusedReceipt = useRef(null);
  const choosing = mode === 'split' || mode === 'repeat';
  useEffect(() => setRemember(false), [selected?.id]);
  useEffect(() => {
    if (!selected) focusedReceipt.current = null;
    if (selected && (choosing || selected.id === focusedReceipt.current)) return;
    if (!selected && (!returnTo.current || !loaded)) return;
    const frame = requestAnimationFrame(() => {
      const target = selected ? detailHeading.current : (buttons.current.get(returnTo.current) ?? listHeading.current);
      if (!target) return;
      focusedReceipt.current = selected?.id ?? null;
      if (Platform.OS === 'web') target.focus({ preventScroll: !!selected });
      else {
        AccessibilityInfo.sendAccessibilityEvent(target, 'focus');
        if (!selected && content.current) {
          target.measureLayout(
            content.current,
            (_x, y) => scroll.current?.scrollTo({ y: Math.max(0, y - 12), animated: false }),
            () => {},
          );
        }
      }
      returnTo.current = null;
    });
    return () => cancelAnimationFrame(frame);
  }, [selected?.id, choosing, loaded, content, scroll]);

  function closeReceipt() {
    returnTo.current = selected.id;
    onClose();
  }

  const action = mode === 'split' ? 'Usar este Pix' : mode === 'repeat' ? 'Usar este pago' : 'Ver comprobante';
  const title = mode === 'verify' ? 'Ingresos encontrados' : 'Movimientos';
  const headingFocus = Platform.OS === 'web' ? { tabIndex: -1 } : { accessible: true };
  return (
    <View style={{ gap: 12 }}>
      <Reveal on={!choosing && selected?.id}>
        {selected && (
          <Panel>
            <T {...headingFocus} ref={detailHeading} size={20} weight="bold" accessibilityRole="header">
              Detalle del movimiento
            </T>
            <Receipt movement={selected} />
            {onClose && !choosing && (
              <Button small tone="outline" disabled={busy} onPress={closeReceipt}>
                Volver a los resultados
              </Button>
            )}
            {saveTag && !['exchange', 'own', 'unknown'].includes(selected.kind) ? (
              <>
                <T weight="bold">Categoría en Milo</T>
                {merchantCategoryKey(selected) && (
                  <Button
                    small
                    tone={remember ? 'light' : 'outline'}
                    selected={remember}
                    onPress={() => setRemember(!remember)}
                  >
                    Recordar para esta contraparte
                  </Button>
                )}
                <Choices
                  items={['unknown', ...(selected.kind === 'in' ? inCategories : outCategories)].map((id) => [
                    id,
                    labels[id],
                  ])}
                  value={category(selected, tags)}
                  onChange={(id) => saveTag(selected, id, remember)}
                />
                {!Object.hasOwn(tags, selected.id) && category(selected, tags) !== 'unknown' && (
                  <Note>Sugerencia de Milo. Tocá una categoría para confirmarla.</Note>
                )}
              </>
            ) : null}
          </Panel>
        )}
      </Reveal>
      {loaded && (
        <Panel>
          <T
            {...headingFocus}
            ref={listHeading}
            size={20}
            weight="bold"
            accessibilityRole="header"
            accessibilityLiveRegion="polite"
          >
            {title} · {matches.length}
          </T>
          {!matches.length && <Note>Probá con otro período, importe o referencia.</Note>}
          {matches.length > 1 && mode === 'verify' && (
            <Note>Hay {matches.length} coincidencias. Compará remitente, referencia y fecha en cada comprobante.</Note>
          )}
          {matches.slice(0, visible).map((m) => (
            <View key={m.id} style={{ gap: 4 }}>
              <T weight="bold">
                {m.who || 'Movimiento de belo'} · {moneyText(m.amount, m.currency)}
              </T>
              <Note>
                {statusText(m.status, m.approval)}
                {m.date ? ' · ' + new Date(m.date).toLocaleDateString('es') : ''}
                {movementNetwork(m) ? ' · ' + networkName(movementNetwork(m)) : ''}
              </Note>
              <Button
                small
                tone={m.id === selected?.id ? 'light' : 'outline'}
                onPress={() => open(m)}
                accessibilityLabel={[
                  action,
                  m.who,
                  moneyText(m.amount, m.currency),
                  m.date && new Date(m.date).toLocaleDateString('es'),
                ]
                  .filter(Boolean)
                  .join(', ')}
                ref={(node) => {
                  if (node) buttons.current.set(m.id, node);
                  else buttons.current.delete(m.id);
                }}
              >
                {m.id === opening ? 'Abriendo…' : action}
              </Button>
            </View>
          ))}
          {matches.length > visible && (
            <Button tone="outline" onPress={() => setVisible(visible + 12)}>
              Ver más movimientos
            </Button>
          )}
        </Panel>
      )}
    </View>
  );
}

export function Search({ fields, submitted = fields, setFields, submit, busy, mode }) {
  const [expanded, setExpanded] = useState(false);
  const invalid = !!fields.amount && !plainAmount(fields.amount);
  const activeFilters = [
    submitted.text && '«' + submitted.text + '»',
    submitted.currency,
    submitted.amount && 'Importe ' + displayAmount(submitted.amount),
    submitted.network && 'Red ' + networkName(submitted.network),
  ].filter(Boolean);
  function search(next) {
    if (busy || (next.amount && !plainAmount(next.amount))) return;
    setFields(next);
    submit(next);
  }
  const searchDraft = () => search(fields);
  const hasOptionalFilters =
    fields.amount || fields.currency || fields.network || submitted.amount || submitted.currency || submitted.network;
  return (
    <Panel title={mode === 'verify' ? 'Buscar un ingreso' : 'Buscar en el historial'}>
      <Entry
        label="Nombre, referencia o hash"
        value={fields.text}
        onChange={(text) => setFields({ ...fields, text })}
        onSubmit={searchDraft}
      />
      <View style={line}>
        {[7, 30, 90, 180].map((days) => (
          <Button
            key={days}
            tone={!fields.period && fields.days === days ? 'light' : 'outline'}
            selected={!fields.period && fields.days === days}
            disabled={busy || invalid}
            small
            onPress={() => search({ ...fields, days, period: undefined })}
          >
            {days} días
          </Button>
        ))}
        <Button small expanded={expanded} tone="ghost" onPress={() => setExpanded(!expanded)}>
          {expanded ? 'Ocultar filtros' : 'Más filtros'}
        </Button>
      </View>
      {fields.period && <Note>Período de la consulta · {fields.period === 'month' ? 'Este mes' : 'Hoy'}</Note>}
      {activeFilters.length > 0 && (
        <T size={13} color={C.muted}>
          Filtros aplicados · {activeFilters.join(' · ')}
        </T>
      )}
      {expanded && (
        <>
          {fields.network ? (
            <View style={line}>
              <Note>Red del depósito · {networkName(fields.network)}</Note>
              <Button
                small
                tone="outline"
                disabled={busy || invalid}
                onPress={() => search({ ...fields, network: '' })}
              >
                Quitar filtro de red
              </Button>
            </View>
          ) : null}
          <Entry
            label="Moneda del movimiento (opcional)"
            value={fields.currency}
            onChange={(currency) => setFields({ ...fields, currency })}
            onSubmit={searchDraft}
            placeholder="Ej. USDC"
          />
          <Entry
            label="Importe exacto (opcional)"
            keyboardType="decimal-pad"
            value={fields.amount}
            onChange={(amount) => setFields({ ...fields, amount })}
            onSubmit={searchDraft}
          />
        </>
      )}
      {invalid && (
        <T size={13} color={C.danger} accessibilityLiveRegion="polite">
          Ingresá un importe mayor que cero o borrá el filtro de importe.
        </T>
      )}
      <View style={line}>
        <Button small disabled={busy || invalid} onPress={searchDraft}>
          {mode === 'verify' ? 'Buscar ingresos' : 'Buscar movimientos'}
        </Button>
        {hasOptionalFilters ? (
          <Button
            small
            tone="ghost"
            disabled={busy}
            onPress={() => search({ ...fields, currency: '', amount: '', network: '' })}
          >
            Quitar filtros opcionales
          </Button>
        ) : null}
      </View>
    </Panel>
  );
}

export function Split({
  movement,
  live,
  run,
  verify,
  book,
  mutate,
  onMovement,
  inspectMovement,
  movements,
  ready,
  busy,
}) {
  const record = book.travel.find((row) => row.id === movement?.id);
  const [count, setCount] = useState(record?.configuration.count ?? '3');
  const [unequal, setUnequal] = useState(record?.configuration.unequal ?? false);
  const [weights, setWeights] = useState(record?.configuration.weights ?? '');
  const [notice, setNotice] = useState('');
  if (!movement) return null;
  const brl = pixAmount(movement);
  const amounts = brl ? splitPix(brl, Number(count), unequal ? weights.trim().split(/\s+/).filter(Boolean) : []) : null;
  const split = record?.payments.length
    ? {
        shares: record.expected,
        refundable: fromMinor(
          record.expected.slice(1).reduce((total, value) => total + (decimalMinor(value, 2) || 0n), 0n),
          2,
        ),
      }
    : unequal && !weights.trim()
      ? null
      : amounts;
  const debits = Array.isArray(movement.receipt.debits) ? movement.receipt.debits : [];
  const [debitCode, debitAmount] = amountParts(debits.length === 1 ? debits[0] : null);
  const totalBrl = decimalMinor(brl, 2);
  const equivalent =
    split && debitCode === 'USDC' && totalBrl > 0n && decimalMinor(debitAmount, 2) > 0n
      ? fromMinor((decimalMinor(split.refundable, 2) * decimalMinor(debitAmount, 2)) / totalBrl, 2)
      : null;
  const text = split
    ? [
        live ? 'Reparto de un Pix en Milo' : 'Reparto de ejemplo en Milo',
        'Total ' + brl + ' BRL',
        ...split.shares.map((share, i) => (i === 0 ? 'Quien pagó' : 'Persona ' + (i + 1)) + ' · ' + share + ' BRL'),
        'Total por recuperar ' + split.refundable + ' BRL',
      ].join('\n')
    : '';
  return (
    <View style={{ gap: 14 }}>
      <Panel title="Repartir el Pix" hint="La persona que pagó figura primero y ya cubrió su parte.">
        {!brl ? (
          <Note>El comprobante no identifica el total entregado en BRL.</Note>
        ) : (
          <>
            <T weight="bold">Total pagado · {brl} BRL</T>
            <Entry
              label="Personas, incluida quien pagó"
              value={count}
              onChange={setCount}
              editable={!record?.payments.length}
              keyboardType="number-pad"
            />
            <Choices
              items={[
                [false, 'Partes iguales'],
                [true, 'Partes distintas'],
              ]}
              value={unequal}
              onChange={(value) => {
                if (!record?.payments.length) setUnequal(value);
              }}
            />
            {unequal && (
              <Entry
                label="Un peso por persona, separado por espacios"
                value={weights}
                onChange={setWeights}
                editable={!record?.payments.length}
                placeholder="Ej. 2 1 1"
              />
            )}
            {split ? (
              <>
                <T selectable>{text}</T>
                {equivalent && (
                  <Note>
                    Equivalente del costo original para las demás personas · {equivalent} USDC. Para pagar hoy hace
                    falta una cotización nueva en belo.
                  </Note>
                )}
                <View style={line}>
                  <Button
                    small
                    onPress={() =>
                      run(async () => {
                        await shareText(text);
                        setNotice('Resumen compartido o copiado.');
                      })
                    }
                  >
                    Compartir reparto
                  </Button>
                  <Button small tone="outline" onPress={() => verify({ mode: 'in' })}>
                    Buscar reintegros
                  </Button>
                  {!record?.payments.length && (
                    <Button
                      small
                      tone="outline"
                      disabled={!ready || busy}
                      onPress={() =>
                        mutate((current) => saveTravel(current, movement.id, { count, unequal, weights }, split.shares))
                      }
                    >
                      Guardar reparto
                    </Button>
                  )}
                </View>
                {notice ? <Note>{notice}</Note> : null}
              </>
            ) : (
              <Note>Indicá entre 2 y 20 personas. Para un reparto distinto, escribí un peso positivo por persona.</Note>
            )}
          </>
        )}
      </Panel>
      {record && (
        <TravelTracking
          record={record}
          movement={movement}
          movements={movements}
          mutate={mutate}
          onMovement={onMovement}
          inspectMovement={inspectMovement}
          ready={ready}
          busy={busy}
        />
      )}
    </View>
  );
}
