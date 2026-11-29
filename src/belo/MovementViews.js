import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Button, T } from '../ui';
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
import { Reveal } from '../scroll';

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
  return (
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
          En {value.debitFallback} salidas se usó el importe del movimiento porque faltan los débitos del comprobante.
        </Note>
      )}
      {value.truncated && <Note>Vista parcial. Acotá las fechas para obtener un total completo.</Note>}
      <Note>
        Consultado {new Date(value.checkedAt).toLocaleString('es')}. El historial del MCP cubre movimientos de la cuenta
        y omite consumos de tarjeta.
      </Note>
    </Panel>
  );
}

export function MovementList({ matches, tags, open, selected, saveTag, mode, opening = null }) {
  const [visible, setVisible] = useState(12);
  const [remember, setRemember] = useState(false);
  useEffect(() => setRemember(false), [selected?.id]);
  return (
    <View style={{ gap: 12 }}>
      <Reveal on={!['split', 'repeat'].includes(mode) && selected?.id}>
        {selected && (
          <Panel title="Detalle del movimiento">
            <Receipt movement={selected} />
            {saveTag && !['exchange', 'own', 'unknown'].includes(selected.kind) ? (
              <>
                <T weight="bold">Categoría en Praxis</T>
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
                  <Note>Sugerencia de Praxis. Tocá una categoría para confirmarla.</Note>
                )}
              </>
            ) : null}
          </Panel>
        )}
      </Reveal>
      <Panel title={mode === 'verify' ? 'Ingresos encontrados' : 'Movimientos'}>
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
            <Button small tone={m.id === selected?.id ? 'light' : 'outline'} onPress={() => open(m)}>
              {m.id === opening
                ? 'Abriendo…'
                : mode === 'split'
                  ? 'Usar este Pix'
                  : mode === 'repeat'
                    ? 'Usar este pago'
                    : 'Ver comprobante'}
            </Button>
          </View>
        ))}
        {matches.length > visible && (
          <Button tone="outline" onPress={() => setVisible(visible + 12)}>
            Ver más movimientos
          </Button>
        )}
      </Panel>
    </View>
  );
}

export function Search({ fields, setFields, submit, busy, mode }) {
  return (
    <Panel title={mode === 'verify' ? 'Buscar un ingreso' : 'Buscar en el historial'}>
      <Entry
        label="Nombre, referencia o hash"
        value={fields.text}
        onChange={(text) => setFields({ ...fields, text })}
      />
      <View style={line}>
        {[7, 30, 90, 180].map((days) => (
          <Button
            key={days}
            tone={!fields.period && fields.days === days ? 'light' : 'outline'}
            small
            onPress={() => setFields({ ...fields, days, period: undefined })}
          >
            {days} días
          </Button>
        ))}
      </View>
      {fields.period && <Note>Período de la consulta · {fields.period === 'month' ? 'Este mes' : 'Hoy'}</Note>}
      {fields.network ? (
        <View style={line}>
          <Note>Red del depósito · {networkName(fields.network)}</Note>
          <Button small tone="outline" disabled={busy} onPress={() => setFields({ ...fields, network: '' })}>
            Quitar filtro de red
          </Button>
        </View>
      ) : null}
      <Entry
        label="Moneda del movimiento (opcional)"
        value={fields.currency}
        onChange={(currency) => setFields({ ...fields, currency })}
        placeholder="Ej. USDC"
      />
      <Entry
        label="Importe exacto (opcional)"
        keyboardType="decimal-pad"
        value={fields.amount}
        onChange={(amount) => setFields({ ...fields, amount })}
      />
      <Button disabled={busy || (!!fields.amount && !plainAmount(fields.amount))} onPress={submit}>
        Consultar movimientos
      </Button>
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
        live ? 'Reparto de un Pix en Praxis' : 'Reparto de ejemplo en Praxis',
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
