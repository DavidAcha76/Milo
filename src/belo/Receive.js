import { useState } from 'react';
import { View } from 'react-native';
import { Button, T } from '../ui';
import { networkName, receiveInstructions } from '../../shared/belo-receive.mjs';
import { plainAmount } from '../../shared/belo-finance.mjs';
import { Panel, Entry, Choices, QR, Note, line, shareText } from './components';

export default function Receive({ routes, live, run, verify, routeState, onRefresh, busy }) {
  const [currency, setCurrency] = useState('');
  const [routeId, setRoute] = useState('');
  const [amount, setAmount] = useState('');
  const [qr, setQR] = useState(true);
  const [notice, setNotice] = useState('');
  const currencies = [...new Set(routes.map((route) => route.currency))];
  const options = routes.filter((route) => route.currency === currency);
  const route = options.find((row) => row.key === routeId) ?? (options.length === 1 ? options[0] : null);
  const validAmount = plainAmount(amount, currency?.toUpperCase() === 'USDC' ? 6 : 18);
  const details = route ? receiveInstructions(route, validAmount || '', !live) : null;
  return (
    <Panel
      title="Dirección de depósito"
      hint="Elegí la moneda y la red que usará quien te envía. Podés compartir los datos juntos o copiar la dirección."
    >
      {routeState === 'loading' ? <Note>Consultando monedas y redes de depósito en belo…</Note> : null}
      {routeState === 'empty' ? <Note>belo no devolvió direcciones de depósito para esta cuenta.</Note> : null}
      {routeState === 'error' ? <Note>Falló la consulta de direcciones de depósito.</Note> : null}
      {live && routeState !== 'loading' && (
        <Button small tone="outline" onPress={onRefresh} disabled={busy}>
          Actualizar rutas de belo
        </Button>
      )}
      <Choices
        items={currencies.map((code) => [code, code])}
        value={currency}
        onChange={(code) => {
          setCurrency(code);
          setRoute('');
          setNotice('');
        }}
      />
      {options.length ? (
        <>
          <T weight="bold">Red acordada con quien te envía</T>
          <Choices
            items={options.map((option) => [option.key, networkName(option.network)])}
            value={route?.key}
            onChange={(id) => {
              setRoute(id);
              setNotice('');
            }}
          />
        </>
      ) : null}
      {route ? (
        <>
          <Entry
            label="Importe esperado (opcional)"
            value={amount}
            onChange={setAmount}
            keyboardType="decimal-pad"
            placeholder="Ej. 25.50"
          />
          {amount && !validAmount ? <Note>Ingresá un importe positivo con la precisión de la moneda.</Note> : null}
          <Choices
            items={[
              [true, 'Código QR'],
              [false, 'Datos manuales'],
            ]}
            value={qr}
            onChange={setQR}
          />
          <T weight="bold">
            {route.currency} · {networkName(route.network)}
          </T>
          {qr && (
            <>
              <QR
                payload={details.qr}
                title={details.payment ? 'QR de depósito con token y red' : 'QR con instrucciones de depósito'}
              />
              <Note>
                {details.payment
                  ? 'Escanealo en una billetera compatible con este formato. Antes de enviar, confirmá token, importe, red y dirección.'
                  : 'Escanealo con la cámara para ver las instrucciones completas. Usá la red y la moneda que muestra la ficha.'}
              </Note>
            </>
          )}
          <T selectable>{details.text}</T>
          <View style={line}>
            {live && (
              <Button
                small
                onPress={() =>
                  run(async () => {
                    await shareText(details.text);
                    setNotice('Ficha compartida o copiada.');
                  })
                }
              >
                Compartir ficha
              </Button>
            )}
            {live && (
              <Button
                small
                tone="outline"
                onPress={() =>
                  run(async () => {
                    await shareText(route.address);
                    setNotice('Dirección compartida o copiada. Confirmá también la red y el memo si aplica.');
                  })
                }
              >
                Copiar / compartir dirección
              </Button>
            )}
            <Button
              small
              tone="outline"
              onPress={() =>
                verify({ currency: route.currency, amount: validAmount || '', network: route.network, mode: 'in' })
              }
            >
              Verificar si llegó
            </Button>
          </View>
          {notice ? <Note>{notice}</Note> : null}
        </>
      ) : null}
    </Panel>
  );
}
