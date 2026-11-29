import { useState } from 'react';
import { View } from 'react-native';
import { Button, T } from '../ui';
import { Choices, Entry, Note, Panel, line } from './components';
import { MovementPicker } from './MovementPicker';
import { decimalMinor, fromMinor } from '../../shared/belo-finance.mjs';
import { paidUnits, recordTravelPayment } from '../../shared/praxis-plans.mjs';

export function TravelTracking({ record, movement, movements, mutate, onMovement, inspectMovement, ready, busy }) {
  const [person, setPerson] = useState(1);
  const [amount, setAmount] = useState('');
  const [matching, setMatching] = useState(false);
  const [receipt, setReceipt] = useState(null);
  const [source, setSource] = useState(null);
  const pending = record.expected.map((share, index) => {
    const available = (decimalMinor(share, 2) ?? 0n) - paidUnits(record.payments, index);
    return fromMinor(available, 2);
  });
  const outstanding = pending.slice(1).reduce((a, b) => a + (decimalMinor(b, 2) ?? 0n), 0n);
  const eligible = movements.filter(
    (row) =>
      row.kind === 'in' && row.status === 'success' && !record.payments.some((payment) => payment.receiptId === row.id),
  );
  const reset = (ok) => {
    if (ok) {
      setAmount('');
      setMatching(false);
      setSource(null);
    }
    return ok;
  };
  const save = () => {
    if (source)
      return onMovement(source, (book, latest) => recordTravelPayment(book, movement.id, person, amount, latest)).then(
        reset,
      );
    return mutate((book) => recordTravelPayment(book, movement.id, person, amount, null)).then(reset);
  };
  return (
    <Panel title="Reintegros del viaje">
      <T weight="bold">Quedan {fromMinor(outstanding, 2)} BRL por recuperar</T>
      {pending.slice(1).map((share, i) => (
        <Note key={i}>
          Persona {i + 2} · {share} BRL pendientes
        </Note>
      ))}
      {record.payments.map((row, i) => (
        <View key={i} style={line}>
          <T>
            Persona {row.part + 1} · {row.amount} BRL
          </T>
          {row.receiptId ? (
            <Button small tone="outline" onPress={() => inspectMovement({ id: row.receiptId }).then(setReceipt)}>
              Ver comprobante del reintegro
            </Button>
          ) : (
            <Note>Importe registrado por vos</Note>
          )}
        </View>
      ))}
      {receipt && (
        <Note>
          Comprobante {receipt.receipt?.bankReference ?? receipt.id} · {receipt.amount} {receipt.currency}
        </Note>
      )}
      {outstanding > 0n && (
        <>
          <Choices
            items={pending.slice(1).map((_, i) => [i + 1, 'Persona ' + (i + 2)])}
            value={person}
            onChange={setPerson}
          />
          <Entry label="Importe confirmado en BRL" value={amount} onChange={setAmount} keyboardType="decimal-pad" />
          {source && (
            <Note>
              Comprobante elegido · {source.amount} {source.currency}. Confirmá el equivalente acordado en BRL.
            </Note>
          )}
          <View style={line}>
            <Button
              small
              tone="outline"
              onPress={() => {
                setMatching(!matching);
                if (matching) setSource(null);
              }}
            >
              {matching ? 'Cerrar búsqueda' : 'Buscar comprobante en belo'}
            </Button>
            <Button small disabled={!ready || busy || !(decimalMinor(amount, 2) > 0n)} onPress={save}>
              {source ? 'Confirmar con comprobante' : 'Registrar devolución manual'}
            </Button>
          </View>
          {matching && (
            <MovementPicker
              title="Reintegros recibidos"
              rows={eligible}
              onPick={(row) => {
                setSource(row);
                if (row.currency === 'BRL') setAmount(row.amount);
              }}
              label="Usar para el reintegro"
              selected={source?.id}
            />
          )}
        </>
      )}
    </Panel>
  );
}
