import { useEffect, useRef, useState } from 'react';
import { Linking, View } from 'react-native';
import { Button, C, T } from '../ui';
import { approvalLink } from '../../shared/belo-actions.mjs';
import {
  amountParts,
  currencyCode,
  decimalMinor,
  fromMinor,
  getMovement,
  pixAmount,
  plainAmount,
} from '../../shared/belo-finance.mjs';
import { quoteFrom, requestApproval, reviewStatus, rows, unwrap } from '../../shared/belo-consultor.mjs';
import { Panel, Choices, Entry, Note, displayAsset, line, statusText } from './components';
import { moneyText, Receipt } from './MovementViews';
import { cashPlan, quoteImpact } from '../../shared/praxis-plans.mjs';
import { describeDecision } from '../../shared/praxis-rules.mjs';

const currencyInput = currencyCode;
const openBelo = async (link) => {
  if (link) await Linking.openURL(link);
};
const closed = new Set(['success', 'failed', 'expired', 'rejected']);
function rateText(rate) {
  if (typeof rate === 'string') return rate;
  if (typeof rate?.rate === 'string')
    return [rate.baseCurrency ?? rate.base, rate.rate, rate.quoteCurrency ?? rate.quote]
      .filter((x) => typeof x === 'string')
      .join(' · ');
  return null;
}
function PayReview({ quote, debitRequired, live }) {
  const currency =
    quote.kind === 'pix' ? 'BRL' : quote.kind === 'transfer' ? quote.args.currency : quote.args.pairCode.split('/')[0];
  const fallbackFee =
    quote.kind === 'pix'
      ? (quote.data.currencyCode ?? quote.data.currency)
      : quote.kind === 'swap'
        ? quote.args.quoteCurrency
        : currency;
  const [feeCurrency, fee] = amountParts(quote.data.fee, quote.data.feeCurrency ?? fallbackFee);
  const rate = rateText(quote.data.exchangeRate ?? quote.data.price);
  return (
    <View style={{ gap: 5 }}>
      <T weight="bold">
        {quote.kind === 'swap' ? 'Recibís' : 'Vas a pagar'} {moneyText(quote.amount, currency)}
      </T>
      <T>{quote.title}</T>
      {quote.args.address ? (
        <T selectable size={14}>
          {quote.args.address}
        </T>
      ) : null}
      <T weight="bold">Descontaremos de tu saldo</T>
      {quote.debits.map((debit, i) => {
        const [code, value] = amountParts(debit);
        return <Note key={i}>{moneyText(value, code)}</Note>;
      })}
      {!quote.debits.length && quote.kind === 'swap' && quote.data.quoteAmount && (
        <Note>{moneyText(quote.data.quoteAmount, quote.args.quoteCurrency)}</Note>
      )}
      {debitRequired && <Note>belo debe identificar los saldos a debitar antes de pasar a aprobación.</Note>}
      {typeof fee === 'string' && <Note>Comisión {moneyText(fee, feeCurrency)}</Note>}
      {rate ? <Note>Tipo de cambio {rate}</Note> : null}
      <Note>Vence {new Date(quote.expiresAt).toLocaleString('es')}</Note>
      {!live && <Note>Cotización de ejemplo.</Note>}
    </View>
  );
}

export function Payment({ client, movement, mode, run, load = run, busy, tracker, setTracker, draft }) {
  const repeatPix = movement?.pix || draft?.kind === 'pix';
  const party = movement?.receipt?.counterparty;
  const bankFields = [
    ['CVU', party?.cvu],
    ['CBU', party?.cbu],
    ['ALIAS', party?.alias],
  ];
  const bankDestination = bankFields.find(([, value]) => typeof value === 'string' && value.length);
  const originalDestination = repeatPix
    ? (movement?.receipt.counterparty?.pixKey ??
      (/^PIX(?:_KEY)?$/.test(movement?.metadata.addressType ?? '') && movement?.metadata.address?.length <= 126
        ? movement.metadata.address
        : ''))
    : (movement?.metadata.address ?? party?.belotag ?? bankDestination?.[1] ?? '');
  const originalType = movement?.metadata.addressType ?? (party?.belotag ? 'BELOTAG' : (bankDestination?.[0] ?? ''));
  const [address, setAddress] = useState(draft?.address ?? originalDestination);
  const [addressType, setAddressType] = useState(draft?.addressType ?? originalType);
  const [currency, setCurrency] = useState(mode === 'swap' ? '' : (draft?.currency ?? movement?.currency ?? ''));
  const [target, setTarget] = useState(draft?.target ?? '');
  const [amount, setAmount] = useState(
    draft?.amount ?? (movement?.pix ? (pixAmount(movement) ?? '') : (movement?.amount ?? '')),
  );
  const [contactName, setContactName] = useState(draft?.contactName ?? movement?.who ?? '');
  const [contacts, setContacts] = useState([]);
  const [destinations, setDestinations] = useState([]);
  const [addressLabel, setAddressLabel] = useState(originalDestination ? (movement?.who ?? '') : '');
  const [quote, setQuote] = useState(null);
  const [price, setPrice] = useState(null);
  const [recipient, setRecipient] = useState('');
  const [terms, setTerms] = useState(null);
  const [accepted, setAccepted] = useState(false);
  const [balanceNote, setBalanceNote] = useState('');
  const [impact, setImpact] = useState([]);
  const [verdict, setVerdict] = useState(null);
  const [networkOptions, setNetworkOptions] = useState([]);
  const lookedUp = useRef(new Map());
  const attempt = useRef(null);
  const kind = mode === 'swap' ? 'swap' : repeatPix ? 'pix' : 'transfer';
  const allowed = client.scopes.includes(
    { pix: 'pix:write', transfer: 'transfers:initiate', swap: 'swaps:execute' }[kind],
  );
  const cleanAmount = plainAmount(amount, kind === 'pix' ? 2 : 18);
  const edit = (setter) => (value) => {
    setter(value);
    setQuote(null);
  };
  const debitRequired =
    quote &&
    (!quote.debits.length
      ? quote.kind !== 'swap' || !plainAmount(quote.data.quoteAmount)
      : quote.debits.some((debit) => {
          const [code, value] = amountParts(debit);
          return !code || !plainAmount(value);
        }));
  const changeAddress = (value) => {
    edit(setAddress)(value);
    setAddressLabel('');
    setRecipient('');
  };
  const busySettlement = tracker && !closed.has(tracker.status);

  if (mode === 'repeat' && !movement) return null;
  const prepare = () =>
    run(async () => {
      setQuote(null);
      setVerdict(null);
      setTracker(null);
      const balances = rows(
        await client.call('get_balances'),
        ['balances', 'currencies', 'items'],
        'belo devolvió saldos que Praxis no pudo leer. Volvé a consultar.',
      );
      setBalanceNote(
        balances.map((b) => moneyText(b.balance ?? b.available ?? b.amount, b.currencyCode ?? b.currency)).join(' · '),
      );
      let args;
      let title;
      if (kind === 'pix') {
        args = { address: address.trim(), amount: cleanAmount };
      } else if (kind === 'transfer') {
        const code = currencyInput(currency);
        args = { address: address.trim(), addressType: addressType.trim(), quoteAmount: cleanAmount, currency: code };
        if (code !== 'ARGt' || !['CBU', 'CVU', 'ALIAS'].includes(args.addressType)) {
          const networks = rows(
            await client.call('get_transfer_networks', { currency: code }),
            ['networks', 'items'],
            'belo devolvió redes que Praxis no pudo leer. Volvé a consultar.',
          );
          const route = networks.find((row) => row.addressType === args.addressType && row.available === true);
          const units = decimalMinor(cleanAmount);
          const min = decimalMinor(route?.minAmount);
          const max = decimalMinor(route?.maxAmount);
          if (!route || (min != null && units < min) || (max != null && units > max)) {
            throw new Error('belo no ofrece esa red para la moneda o el importe queda fuera de sus límites.');
          }
        }
        title = [addressLabel, args.addressType].filter(Boolean).join(' · ');
      } else {
        args = {
          pairCode: currencyInput(target) + '/' + currencyInput(currency),
          type: 'BUY',
          quoteCurrency: currencyInput(currency),
          quoteAmount: cleanAmount,
        };
        title = 'Conversión ' + displayAsset(args.quoteCurrency) + ' a ' + displayAsset(currencyInput(target));
      }
      const result = await client.call(
        { pix: 'preview_pix_payout', transfer: 'preview_transfer', swap: 'preview_swap' }[kind],
        args,
      );
      const next = quoteFrom(result, kind, args, title);
      if (kind === 'pix') next.title = next.data.recipientName;
      const purposeLabel = draft?.context?.label ?? draft?.label;
      next.purpose = purposeLabel
        ? 'pago asociado a ' + purposeLabel
        : mode === 'repeat'
          ? 'repetir el pago anterior' + (movement?.who ? ' a ' + movement.who : '')
          : '';
      const protectedAmounts =
        draft?.sourceCurrency && draft.protectedAmount ? { [draft.sourceCurrency]: draft.protectedAmount } : {};
      if (draft?.planBook && draft.context?.ref.type === 'commitment') {
        const current = cashPlan(
          {
            ...draft.planBook,
            commitments: draft.planBook.commitments.filter((row) => row.id !== draft.context.ref.id),
          },
          balances,
        );
        for (const row of current.breakdown)
          protectedAmounts[row.currency] = fromMinor(decimalMinor(row.reserved) + decimalMinor(row.due));
      }
      setImpact(quoteImpact(balances, next.debits, protectedAmounts));
      const context =
        draft?.context ??
        (draft?.contextRef
          ? {
              ref: draft.contextRef,
              label: draft.label,
              amount: next.amount,
              currency: next.kind === 'pix' ? 'BRL' : next.args.currency,
            }
          : null);
      setVerdict(await client.check(next, { balances, reserved: protectedAmounts, context }));
      attempt.current = null;
      setQuote(next);
    });
  const send = () =>
    run(async () => {
      if (attempt.current === quote.id) return;
      if (Date.parse(quote.expiresAt) <= Date.now()) throw new Error('La cotización venció. Prepará una nueva.');
      attempt.current = quote.id;
      try {
        await setTracker(await requestApproval(client, quote, true));
      } catch (err) {
        if (err?.name === 'PraxisBlocked') {
          attempt.current = null;
          throw err;
        }
        await setTracker({ id: quote.id, status: 'unknown' });
        throw new Error(
          'El resultado de la solicitud quedó sin confirmar. Consultá el estado con la referencia de belo.',
          { cause: err },
        );
      }
    });
  const checkTerms = () =>
    run(async () => {
      const args = {
        acceptedTerms: true,
        ...(terms?.requestId ? { requestId: terms.requestId, waitForApproval: true } : {}),
      };
      const result = unwrap(await client.call('accept_pix_payout_terms', args));
      setTerms({
        ...terms,
        ...result,
        link: approvalLink(result?.approvalUrl ?? result?.approvalLink ?? result?.url ?? result?.link),
      });
    });
  return (
    <Panel
      title={mode === 'swap' ? 'Cotizar una conversión' : 'Preparar un pago nuevo'}
      hint={
        mode === 'repeat'
          ? 'Revisá el destinatario. Praxis pide una cotización nueva para este pago.'
          : mode === 'swap'
            ? 'Elegí la moneda que querés usar, la que querés recibir y el importe de origen.'
            : 'Elegí el destino, la moneda y el importe. Praxis pide una cotización antes de solicitar la aprobación en belo.'
      }
    >
      {mode === 'repeat' && (
        <Note>
          Pago anterior · {movement.who || 'Destino guardado en el comprobante'} ·{' '}
          {moneyText(repeatPix ? pixAmount(movement) : movement.amount, repeatPix ? 'BRL' : movement.currency)}
        </Note>
      )}
      {draft?.incomingAmount && <Note>Abono recibido · {moneyText(draft.incomingAmount, draft.sourceCurrency)}</Note>}
      {draft?.context && <Note>Pago asociado a {draft.context.label}.</Note>}
      {!allowed && <Note>Conectá belo con permisos de operación para poder cotizar.</Note>}
      {kind === 'transfer' && (
        <>
          <Entry label="Buscar destinatario guardado" value={contactName} onChange={setContactName} />
          <Button
            small
            tone="outline"
            disabled={busy || !contactName.trim() || busySettlement}
            onPress={() =>
              load(async () => {
                const result = await client.call('list_contacts', { search: contactName.trim() });
                const matches = rows(
                  result,
                  ['contacts', 'items'],
                  'belo devolvió contactos que Praxis no pudo leer. Volvé a buscar.',
                );
                setContacts(matches);
                setDestinations([]);
                if (!matches.length) throw new Error('belo no encontró contactos con ese nombre.');
              })
            }
          >
            Buscar contactos
          </Button>
          <Choices
            items={contacts.filter((c) => c.id).map((c) => [c.id, c.name ?? c.nickname ?? 'Contacto'])}
            onChange={(id) =>
              load(async () => {
                const result = unwrap(await client.call('get_contact', { contactId: id }));
                setDestinations(
                  rows(result, ['addresses', 'accounts', 'items'])
                    .filter((d) => d.address && d.addressType)
                    .map((d, i) => ({ ...d, key: String(i), name: result.name ?? contactName })),
                );
              })
            }
          />
          <Choices
            items={destinations.map((d) => [d.key, d.addressType + ' · ' + d.address])}
            onChange={(id) => {
              const d = destinations.find((entry) => entry.key === id);
              edit(setAddress)(d.address);
              setAddressType(d.addressType);
              setAddressLabel(d.name);
            }}
          />
          <Entry label="Destino" value={address} onChange={changeAddress} />
          <Entry
            label="Tipo de destino informado por belo"
            value={addressType}
            onChange={edit(setAddressType)}
            placeholder="Ej. BELOTAG, CBU, CVU, ALIAS"
          />
          <Button
            small
            tone="outline"
            disabled={busy || !currency.trim()}
            onPress={() =>
              load(async () => {
                const result = await client.call('get_transfer_networks', { currency: currencyInput(currency) });
                setNetworkOptions(
                  rows(
                    result,
                    ['networks', 'items'],
                    'belo devolvió redes que Praxis no pudo leer. Volvé a consultar.',
                  ).filter((item) => item.available === true),
                );
              })
            }
          >
            Comparar redes y límites
          </Button>
          <Choices
            items={networkOptions.map((item) => [
              item.addressType,
              [
                item.addressType,
                item.fee != null ? 'comisión de referencia ' + item.fee : null,
                item.minAmount != null ? 'mín. ' + item.minAmount : null,
              ]
                .filter(Boolean)
                .join(' · '),
            ])}
            value={addressType}
            onChange={edit(setAddressType)}
          />
        </>
      )}
      {kind === 'pix' && (
        <>
          <Entry label="Clave Pix o código Pix copia y pega" value={address} onChange={changeAddress} />
          {recipient ? <Note>Titular informado por Pix · {recipient}</Note> : null}
          <View style={line}>
            <Button
              small
              tone="outline"
              disabled={
                busy ||
                !address.trim() ||
                /^000201/.test(address.trim()) ||
                address.length > 126 ||
                busySettlement ||
                !client.scopes.includes('pix:read')
              }
              onPress={() =>
                load(async () => {
                  const key = address.trim();
                  if (!lookedUp.current.has(key)) {
                    const value = unwrap(await client.call('find_pix_recipient', { address: key }));
                    lookedUp.current.set(key, value?.name ?? '');
                  }
                  const name = lookedUp.current.get(key);
                  setRecipient(name);
                  if (!name)
                    throw new Error('El directorio Pix no encontró esa clave. Confirmala con el destinatario.');
                })
              }
            >
              Verificar titular
            </Button>
            <Button
              small
              tone="outline"
              disabled={busy || !cleanAmount || !client.scopes.includes('pix:read')}
              onPress={() =>
                load(async () => {
                  const d = unwrap(await client.call('get_pix_payout_price', { brlAmount: cleanAmount }));
                  setPrice(
                    [d?.pairCode, rateText(d?.price ?? d?.rate)].filter(Boolean).join(' · ') ||
                      'Referencia consultada. Consultá la cotización para ver el débito.',
                  );
                })
              }
            >
              Consultar referencia Pix
            </Button>
          </View>
          {price ? <Note>Referencia · {price}</Note> : null}
          {allowed && (
            <>
              <Button
                small
                tone={accepted ? 'light' : 'outline'}
                disabled={busy || !!terms?.requestId}
                onPress={() => setAccepted(!accepted)}
              >
                {accepted ? 'Aceptación indicada' : 'Ya leí y acepto los términos Pix de belo'}
              </Button>
              {accepted && !terms?.requestId && (
                <Button small tone="outline" disabled={busy} onPress={checkTerms}>
                  Registrar aceptación en belo
                </Button>
              )}
              {terms?.link && !closed.has(terms.status) && (
                <Button small tone="outline" onPress={() => run(() => openBelo(terms.link))}>
                  Revisar en belo
                </Button>
              )}
              {terms?.requestId && !closed.has(terms.status) && (
                <Button small tone="outline" disabled={busy} onPress={checkTerms}>
                  Consultar aceptación
                </Button>
              )}
              {terms && <Note>Términos Pix · {statusText(terms.status)}</Note>}
            </>
          )}
        </>
      )}
      {kind !== 'pix' && (
        <Entry
          label={kind === 'swap' ? 'Moneda de origen' : 'Moneda del pago'}
          value={currency}
          onChange={edit(setCurrency)}
          editable={!draft?.context}
          placeholder="Ej. USDC"
        />
      )}
      {kind === 'swap' && (
        <Entry label="Moneda a recibir" value={target} onChange={edit(setTarget)} placeholder="Ej. ARGt" />
      )}
      <Entry
        label={kind === 'pix' ? 'Importe en BRL' : 'Importe'}
        value={amount}
        onChange={edit(setAmount)}
        editable={!draft?.context}
        keyboardType="decimal-pad"
      />
      <Button
        disabled={
          busy ||
          !allowed ||
          busySettlement ||
          !cleanAmount ||
          (kind !== 'pix' && !currency.trim()) ||
          (kind === 'swap'
            ? !target.trim() || currencyInput(target) === currencyInput(currency)
            : !address.trim() || (kind === 'transfer' && !addressType.trim()))
        }
        onPress={prepare}
      >
        Obtener cotización
      </Button>
      {balanceNote ? <Note>Saldos consultados · {balanceNote}</Note> : null}
      {quote && <PayReview quote={quote} debitRequired={debitRequired} live={client.live} />}
      {quote &&
        impact.map((row) => (
          <Note key={row.currency}>
            Saldo después del pago · {moneyText(row.after, row.currency)}
            {Number(row.protect) > 0 ? ' · Reservado para otros usos ' + moneyText(row.protect, row.currency) : ''}
            {Number(row.gap) > 0 ? ' · Faltarían ' + moneyText(row.gap, row.currency) + ' para ese monto' : ''}
          </Note>
        ))}
      {quote &&
        verdict?.reasons.map((reason) => (
          <T key={reason.rule + ':' + reason.currency} color={C.danger} accessibilityLiveRegion="polite">
            {reason.message}
          </T>
        ))}
      {quote && !tracker && (
        <Button disabled={busy || debitRequired || !verdict?.allowed} onPress={send}>
          {client.live ? 'Revisé la cotización · solicitar aprobación en belo' : 'Confirmar en la demo'}
        </Button>
      )}
    </Panel>
  );
}

export function OperationStatus({ client, tracker, setTracker, run, load = run, busy, decision }) {
  useEffect(() => {
    if (!tracker?.id || tracker.link || closed.has(tracker.status)) return;
    let remaining = 8;
    let active = true;
    let working = false;
    const timer = setInterval(async () => {
      if (!active || working || remaining <= 0) return;
      remaining--;
      working = true;
      try {
        const result = await reviewStatus(client, tracker);
        if (active) setTracker(result);
      } catch {
      } finally {
        working = false;
      }
    }, 3500);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [client, tracker?.id, tracker?.link, tracker?.status]);
  if (!tracker) return null;
  return (
    <Panel title="Estado de la operación">
      <T weight="bold">{statusText(tracker.status, tracker.approval)}</T>
      {decision && <T accessibilityLiveRegion="polite">{describeDecision(decision, moneyText)}</T>}
      {tracker.link && !closed.has(tracker.status) && (
        <Button onPress={() => run(() => openBelo(tracker.link))}>Abrir aprobación en belo</Button>
      )}
      {tracker.status === 'awaiting_approval' &&
        !tracker.link &&
        (client.approve ? (
          <Button
            disabled={busy}
            onPress={() =>
              load(async () => {
                await client.approve(tracker.id);
                setTracker(await reviewStatus(client, tracker));
              }, 'status')
            }
          >
            Aprobar en la demo
          </Button>
        ) : (
          <Note>Revisá la notificación de aprobación en la app de belo.</Note>
        ))}
      <Button
        small
        tone="outline"
        disabled={busy}
        onPress={() => load(async () => setTracker(await reviewStatus(client, tracker)), 'status')}
      >
        Consultar estado y comprobante
      </Button>
      {tracker.receipt && <Receipt movement={getMovement(tracker)} />}
    </Panel>
  );
}
