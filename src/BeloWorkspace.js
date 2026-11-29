import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';
import * as Crypto from 'expo-crypto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Button, C, T } from './ui';
import { CAPABILITIES, evidenceFor, intent, questionFilters, range, readHistory, review, rows, unwrap } from '../shared/belo-consultor.mjs';
import { currencyCode, getMovement, merchantCategoryKey, movementNetwork, plainAmount, tagsFor } from '../shared/belo-finance.mjs';
import { depositRows, networkName } from '../shared/belo-receive.mjs';
import { loadApproval, saveApproval } from './belo/approval';
import Receive from './belo/Receive';
import Goals, { codeOf } from './belo/Goals';
import { MovementList, Search, Split, Summary, bucket, moneyText } from './belo/MovementViews';
import { OperationStatus, Payment } from './belo/Payments';
import { Panel, Choices, Entry, Note, line, statusText } from './belo/components';
import CashPlanning from './belo/Plans';
import ProjectPlans from './belo/ProjectPlans';
import { FinancialProfiles, Remittance } from './belo/IncomePlans';
import { MonthReview, Pending, Preferences } from './belo/ReviewTools';
import { DecisionLog, RulesPanel } from './belo/Rules';
import { bookFrom, cashPlan, linkReceipt, profileTypes, reconcileOperation, reserveOperation } from '../shared/praxis-plans.mjs';
import { decisionsFrom, rulesFrom } from '../shared/praxis-rules.mjs';
import { guardClient } from '../shared/praxis-guard.mjs';
async function localAccountKey(routes) {
  const anchor = routes.map((route) => JSON.stringify([route.currency, route.network, route.address, route.memo ?? ''])).sort().join('\n');
  return anchor ? 'praxis.belo.annotations.' + await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, anchor) : null;
}

const demoKey = 'praxis.belo.annotations.demo';
const initialSettings = { tags:{}, merchantRules:{}, goals:[], incomePattern:'', coverageConfirmed:false, book:bookFrom(), rules:rulesFrom(), decisions:[] };
const initialFields = { text:'', days:7, currency:'', amount:'', network:'', mode:'all' };
const accountTabs = ['agent','receive','verify','review','pay','repeat','swap','balances'];
const planTabs = ['projects','split','remittance','profiles','cash','pending','month','goals','rules','log','preferences'];

function BalanceList({ balances }) {
  return <Panel title="Saldos disponibles en belo">
    {balances.length === 0 && <Note>La conexión no devolvió saldos disponibles.</Note>}
    {balances.map((balance) => <View key={codeOf(balance)} style={{ gap:4 }}>
      <T weight="bold">{moneyText(balance.balance ?? balance.available ?? balance.amount,codeOf(balance))}</T>
      {balance.yield?.rate && <Note>Tasa anual informada · {balance.yield.rate}</Note>}
      {balance.earned?.month && <Note>Rendimiento acreditado del mes · {moneyText(balance.earned.month,codeOf(balance))}</Note>}
    </View>)}
  </Panel>;
}

export default function BeloWorkspace({ client: baseClient }) {
  const client = useMemo(() => guardClient(baseClient, {
    read: async () => {
      await accountRestore.current;
      // Saved rules live under the account key; without it the defaults would silently allow everything.
      if (baseClient.live && !storeKey.current) {
        const error = new Error('Praxis todavía no identificó tu cuenta para leer tus reglas. Abrí Recibir cripto para reintentar y volvé a cotizar.');
        error.name = 'PraxisBlocked';
        throw error;
      }
      return settingsRef.current;
    },
    write: (update) => persist((current) => ({ ...current, decisions:update(decisionsFrom(current.decisions)) })),
  }), [baseClient]);
  const [tab,setTab] = useState('agent');
  const [routes,setRoutes] = useState([]);
  const [routeState,setRouteState] = useState('loading');
  const [routeError,setRouteError] = useState('');
  const [balances,setBalances] = useState([]);
  const [vaults,setVaults] = useState([]);
  const [history,setHistory] = useState(null);
  const [forGoals,setForGoals] = useState(null);
  const [payDraft,setPayDraft] = useState(null);
  const [channel,setChannel] = useState('transfer');
  const [selected,setSelected] = useState(null);
  const [fields,setFields] = useState(initialFields);
  const [submitted,setSubmitted] = useState(initialFields);
  const [question,setQuestion] = useState('');
  const [tracker, updateTracker] = useState(() => client.session?.tracker ?? null);
  const tracked = useRef(tracker);
  const setTracker = (value, persist = true) => {
    const prior = tracked.current;
    if (value?.id && prior?.id === value.id && ['success','failed','expired','rejected'].includes(prior?.status) &&
        !['success','failed','expired','rejected'].includes(value?.status)) return;
    tracked.current = value;
    if (client.session) client.session.tracker = value;
    updateTracker(value);
    if (client.live && storeKey.current && persist) {
      const accountKey = storeKey.current;
      const task = approvalWrites.current.then(() => saveApproval(accountKey,value));
      approvalWrites.current = task.catch(() => {
        if (active.current) setError('No pudimos guardar el acceso a la aprobación. Dejá esta pestaña abierta para continuar.');
      });
      return approvalWrites.current;
    }
  };
  const [answer,setAnswer] = useState('');
  const [intentAction,setIntentAction] = useState(null);
  const [consultEvidence,setConsultEvidence] = useState(null);
  const [complete,setComplete] = useState(false);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [settings,setSettings] = useState(initialSettings);
  const settingsRef = useRef(initialSettings);
  const storeKey = useRef(null);
  const writes = useRef(Promise.resolve());
  const approvalWrites = useRef(Promise.resolve());
  const routeRequest = useRef(null);
  const accountRestore = useRef(null);
  const running = useRef(false);
  const active = useRef(true);
  const currentTab = useRef('agent');

  async function run(task) {
    if (running.current) return false;
    running.current = true;
    setError(''); setBusy(true);
    try { await task(); return true; }
    catch (err) {
      if (active.current && err?.name !== 'AbortError') setError(err?.message || 'No se pudo completar esta consulta.');
      return false;
    } finally {
      running.current = false;
      if (active.current) setBusy(false);
    }
  }
  function fetchRoutes() {
    if (routeRequest.current) return routeRequest.current;
    if (active.current) { setRouteState('loading'); setRouteError(''); }
    routeRequest.current = (async () => {
      try {
        const data = unwrap(await client.call('get_deposit_addresses'));
        const parsed = depositRows(data);
        const collection = Array.isArray(data) ? data : data?.addresses ?? data?.depositAddresses ?? data?.items ?? data?.currencies;
        if (!parsed.length && !(Array.isArray(collection) && collection.length === 0)) {
          throw new Error('belo devolvió datos de depósito que Praxis no pudo interpretar. Actualizá las rutas.');
        }
        if (active.current) { setRoutes(parsed); setRouteState(parsed.length ? 'ready' : 'empty'); }
        return parsed;
      } catch (error) {
        if (active.current) { setRouteState('error'); setRouteError(error.message); }
        return [];
      } finally {
        routeRequest.current = null;
      }
    })();
    return routeRequest.current;
  }
  function restoreAccount(key) {
    if (!key || storeKey.current) return;
    storeKey.current = key;
    accountRestore.current = (async () => {
      const contents = await AsyncStorage.getItem(key).catch(() => null);
      if (!active.current) return;
      if (contents) {
        try {
          const stored = JSON.parse(contents);
          const next = { ...initialSettings, ...stored, book:bookFrom(stored.book), rules:rulesFrom(stored.rules), decisions:decisionsFrom(stored.decisions) };
          settingsRef.current = next;
          setSettings(next);
        } catch {
          // Invalid local data must not prevent access to the connected account.
        }
      }
      if (client.live && !tracked.current) {
        const approval = await loadApproval(key).catch(() => null);
        if (active.current && approval && !tracked.current) setTracker(approval,false);
      }
    })();
    return accountRestore.current;
  }
  async function refreshRoutes() {
    const data = await fetchRoutes();
    if (client.live && !storeKey.current && data.length) {
      await restoreAccount(await localAccountKey(data));
    }
  }
  useEffect(() => {
    active.current = true;
    async function boot() {
      try {
        if (client.live) await refreshRoutes();
        else await restoreAccount(demoKey);
      } finally {
        if (active.current) setComplete(true);
      }
    }
    void boot();
    return () => { active.current = false; };
  },[client]);
  function persist(update) {
    const operation=writes.current.then(async ()=>{
      await accountRestore.current;
      const key=storeKey.current;
      async function write() {
        const stored=key?await AsyncStorage.getItem(key):null;
        const current=stored?JSON.parse(stored):settingsRef.current;
        const values=update({...initialSettings,...current,book:bookFrom(current.book)});
        if (key) await AsyncStorage.setItem(key,JSON.stringify(values));
        settingsRef.current=values;
        if(active.current)setSettings(values);
      }
      if(key && Platform.OS==='web' && globalThis.navigator?.locks) await navigator.locks.request(key,write);
      else await write();
    });
    writes.current=operation.catch(()=>{});
    return operation;
  }
  async function saveSettings(update) {
    if (!complete) return false;
    return run(()=>persist(update));
  }
  const mutate=(change)=>saveSettings((current)=>({...current,book:change(current.book)}));
  const beforeConfirm=(context,quote)=>{
    if(!complete) throw new Error('Esperá a que se carguen tus planes.');
    return persist((current)=>({...current,book:reserveOperation(current.book,context,quote)}));
  };
  const getFresh=async (movement)=>{
    const latest=getMovement(unwrap(await client.call('get_transaction',{transactionId:movement.id})));
    if(!latest || latest.id!==movement.id) throw new Error('belo no devolvió el comprobante solicitado.');
    return latest;
  };
  async function inspectMovement(movement) {
    let latest;
    const ok=await run(async ()=>{
      latest=await getFresh(movement);
      if(settingsRef.current.book.payments.some((row)=>row.id===latest.id&&['requested','review'].includes(row.status))){
        await persist((current)=>({...current,book:reconcileOperation(current.book,latest)}));
      }
    });
    return ok ? latest : null;
  }
  const onMovement=(movement,change)=>run(async ()=>{
    if(!complete) throw new Error('Esperá a que se carguen tus planes.');
    const latest=await getFresh(movement);
    await persist((current)=>({...current,book:change(current.book,latest)}));
  });
  useEffect(()=>{
    if(!tracker?.id || !['success','failed','rejected','expired'].includes(tracker.status) ||
        !settingsRef.current.book.payments.some((row)=>row.id===tracker.id&&row.status==='requested')) return;
    const movement=getMovement(tracker);
    if(!movement || (tracker.status==='success' && !movement.currency)) return;
    void persist((current)=>({...current,book:reconcileOperation(current.book,movement)}))
      .catch((err)=>{if(active.current)setError(err.message);});
  },[tracker]);
  async function fetchHistory(filter, mode) {
    const code = currencyCode(filter.currency);
    const data = await readHistory(client,{ ...range(filter.days), ...(code ? { currency:code } : {}) });
    if (currentTab.current !== mode) return;
    setHistory(data);
    setSubmitted({ ...filter, currency:code, amount:plainAmount(filter.amount) || '' });
  }
  function openTab(mode, filter, draft) {
    if (running.current) return;
    const longer=['cash','pending','projects','profiles','remittance'].includes(mode);
    const nextFields = { ...initialFields, ...(longer?{days:90}:{}), ...filter };
    setPayDraft(draft??null);
    if(mode==='pay')setChannel(draft?.kind??'transfer');
    currentTab.current = mode;
    setTab(mode); setSelected(null); setHistory(null); setFields(nextFields); setSubmitted(nextFields); setError('');
    if (mode === 'agent') return;
    void run(async () => {
      if (mode === 'receive' && (!client.live || routeState === 'error')) await refreshRoutes();
      if (['balances','goals','cash','pending'].includes(mode)) {
        try { setBalances(rows(await client.call('get_balances'),['balances','currencies','items']).filter((r) => codeOf(r))); }
        catch (err) { if (mode === 'balances') throw err; setBalances([]); setError(err.message); }
      }
      if (['goals','profiles'].includes(mode)) {
        try {setVaults(rows(await client.call('list_vaults'),['vaults','items']).filter((v) => v.id));}
        catch (err) {setVaults([]);setError(err.message);}
      }
      if (longer||['verify','review','split','repeat'].includes(mode)) await fetchHistory(nextFields,mode);
    });
  }
  function ask(value = question) {
    setQuestion(value);
    const action = intent(value);
    setIntentAction(action);
    setConsultEvidence(null);
    setAnswer(action ? {
      receive:'Te muestro las rutas de depósito que belo habilitó para tu cuenta.',
      verify:'Podés buscar en el historial de ingresos por importe, referencia o remitente.',
      review:'Podés ver el resumen del historial y abrir los movimientos que componen cada total.',
      split:'Necesito que elijas el Pix para tomar el importe de su comprobante y calcular las partes.',
      repeat:'Elegí el pago anterior. Podés revisar el destino y pedir una cotización nueva.',
      goals:'Podés vincular una alcancía existente a tu meta o consultar una sugerencia basada en tus gastos registrados.',
      swap:'Elegí el par y el importe para revisar la cotización de belo.',
      balances:'Puedo mostrar tu saldo disponible por moneda y los rendimientos que informe belo.',
      projects:'Elegí un abono liquidado y revisá el acuerdo del proyecto antes de preparar cada parte.',
      remittance:'Elegí el aporte que llegó y revisá cuánto te quedaría después del pago familiar.',
      profiles:settingsRef.current.book.profile?'Tu perfil confirmado es '+profileTypes[settingsRef.current.book.profile.type]+'. Elegí un ingreso para ver su reparto.':'Confirmá cómo recibís tus ingresos para calcular un reparto.',
      cash:'Voy a consultar tu saldo y los compromisos que registraste.',
      pay:'Elegí transferencia o Pix. belo actualiza el costo cuando pedís una cotización.',
      pending:'Podés revisar aprobaciones en curso, cobros por conciliar y reintegros pendientes.',
      month:'Elegí dos meses contiguos para comparar movimientos por moneda.',
      preferences:'Podés guardar la moneda que querés usar al consultar.',
      rules:'Podés elegir qué operaciones habilitar y fijar presupuesto, tope y mínimo por moneda.',
      log:'Cada operación que Praxis comprueba queda acá con su explicación.',
    }[action] : 'Puedo ayudarte a consultar la cuenta conectada, recibir cripto, revisar un Pix, preparar un pago y seguir metas con los datos de belo.');
    const parsed = questionFilters(value);
    if(!parsed.currency&&['balances','verify'].includes(action)) parsed.currency=settingsRef.current.book.preferences.currency||'';
    if(action==='cash') void run(async ()=>{
      const funds=rows(await client.call('get_balances'),['balances','currencies','items']).filter((row)=>codeOf(row));
      const plan=cashPlan(settingsRef.current.book,funds);
      const figures=plan.breakdown.filter((row)=>row.free!==null).map((row)=>moneyText(row.free,row.currency));
      setAnswer(figures.length?'Disponible tras las reservas y compromisos hasta el '+plan.horizon+' · '+figures.join(' · '):
        'belo no devolvió saldos para calcular el disponible.');
      setConsultEvidence({checkedAt:new Date().toISOString()});
    });
    if (action === 'verify' && (parsed.amount || parsed.text)) void run(async () => {
      const filters = { ...range(parsed.days), ...(parsed.currency ? {currency:parsed.currency} : {}) };
      const read = await readHistory(client,filters);
      const found = evidenceFor(read,{ ...parsed,mode:'in' });
      setAnswer(found.length === 1 ? 'Encontré un ingreso que coincide con tu búsqueda.'
        : found.length ? 'Encontré ' + found.length + ' ingresos que coinciden. Compará sus comprobantes.'
          : 'En los movimientos consultados no aparece un ingreso que coincida.');
      setConsultEvidence({ ...parsed, ...read, found });
    });
    if (action === 'review') void run(async () => {
      const read = await readHistory(client,range(parsed.days));
      const summary = review(read,tagsFor(read.movements,settingsRef.current));
      setAnswer('En ' + parsed.days + ' días · entradas ' + (bucket(summary.income) || 'sin entradas identificadas') +
        ' · salidas ' + (bucket(summary.sent) || 'sin salidas identificadas') + '.');
      setConsultEvidence({ ...parsed,...read });
    });
    if (action === 'goals') void run(async () => {
      const list = rows(await client.call('list_vaults'),['vaults','items']);
      setVaults(list.filter((v) => v.id));
      const names = list.slice(0,4).map((v) => [v.name ?? v.details?.name ?? 'Alcancía',moneyText(v.balance,codeOf(v))].join(' · '));
      setAnswer(names.length ? names.join(' | ') : 'belo no devolvió alcancías para esta conexión. Podés registrar una meta y vincular un saldo disponible.');
      setConsultEvidence({ checkedAt:new Date().toISOString() });
    });
    if (action === 'balances') void run(async () => {
      const data = rows(await client.call('get_balances'),['balances','currencies','items']).filter((row) => codeOf(row));
      const matching = parsed.currency ? data.filter((row) => codeOf(row) === parsed.currency) : data;
      setAnswer(matching.length ? 'Disponible · ' + matching.map((row) =>
        moneyText(row.balance ?? row.available ?? row.amount,codeOf(row))).join(' · ')
        : 'belo no devolvió un saldo disponible para esa consulta.');
      setConsultEvidence({ checkedAt:new Date().toISOString() });
    });
  }
  const matches = history ? evidenceFor(history,{
    ...submitted,
    mode: { verify:'in', split:'pix', repeat:'out' }[tab] || 'all',
  }).filter((m) => !['split','repeat'].includes(tab) || m.status === 'success') : [];
  const openMovement = (movement) => run(async () => {
    const current = getMovement(unwrap(await client.call('get_transaction',{transactionId:movement.id})));
    if (!current || current.id !== movement.id) throw new Error('belo no devolvió el comprobante solicitado.');
    setSelected(current);
  });
  const book=settings.book;
  const movements=history?.movements??[];
  const effectiveTags=tagsFor(selected?[...movements,selected]:movements,settings);
  const pay=(draft)=>openTab('pay',undefined,{...draft,planBook:draft.context?.ref?.type==='commitment'?book:null});
  const workflow={book, movements, mutate, onMovement, inspectMovement, pay, ready:complete, busy, demo:!client.live};
  return <View style={{ gap:14 }}>
    <Choices items={accountTabs.map((id) => [id, CAPABILITIES[id]?.title ?? 'Consultor'])} value={tab} onChange={(id) => openTab(id)} />
    <Choices items={planTabs.map((id) => [id, CAPABILITIES[id].title])} value={tab} onChange={(id) => openTab(id)} />
    {busy && <View style={line}><ActivityIndicator color={C.forest} /><Note>Consultando…</Note></View>}
    {error ? <T color={C.danger} accessibilityLiveRegion="polite">{error}</T> : null}
    {tracker && <OperationStatus client={client} tracker={tracker} setTracker={setTracker} run={run} busy={busy}
      decision={settings.decisions.find((entry) => entry.id === tracker.id)} />}
    {tab === 'agent' && <Panel title="Consultor de finanzas" hint="Preguntá por tu cuenta de belo o elegí un recorrido.">
      <Entry label="Tu consulta" value={question} onChange={setQuestion} placeholder="¿Me llegó un cobro?" />
      <Button disabled={busy || !question.trim()} onPress={() => ask()}>Consultar</Button>
      <Choices items={['verify','cash','projects','pending'].map((key) => [key,CAPABILITIES[key].prompt])}
        onChange={(id) => ask(CAPABILITIES[id].prompt)} />
      {answer ? <T accessibilityLiveRegion="polite">{answer}</T> : null}
      {consultEvidence?.found?.slice(0,3).map((m) => <Note key={m.id}>{moneyText(m.amount,m.currency)} · {m.who || 'Remitente sin identificar'} · {statusText(m.status,m.approval)} · {m.date ? new Date(m.date).toLocaleDateString('es') : ''}</Note>)}
      {consultEvidence && <Note>Consultado {new Date(consultEvidence.checkedAt).toLocaleString('es')}.{consultEvidence.truncated ? ' La búsqueda cubre parte del período.' : ''}</Note>}
      {intentAction && <Button small tone="outline" disabled={busy} onPress={() => {
        const filter=questionFilters(question);
        if(!filter.currency&&intentAction==='verify')filter.currency=book.preferences.currency||'';
        if(!/mes|hoy|días/i.test(question))delete filter.days;
        if(intentAction==='pay') return pay({kind:/pix/i.test(question)?'pix':'transfer',amount:filter.amount||undefined,currency:filter.currency||undefined});
        return openTab(intentAction,filter);
      }}>
        Abrir {CAPABILITIES[intentAction].title.toLowerCase()}
      </Button>}
    </Panel>}
    {tab === 'receive' && <>
      {routeError ? <T color={C.danger} accessibilityLiveRegion="polite">{routeError}</T> : null}
      <Receive routes={routes} live={client.live} run={run} routeState={routeState} onRefresh={() => run(refreshRoutes)} busy={busy}
        verify={(filter) => openTab('verify',filter)} />
    </>}
    {tab === 'balances' && <BalanceList balances={balances} />}
    {['review','verify','split','repeat'].includes(tab) && <>
      <Search fields={fields} setFields={setFields} busy={busy} mode={tab}
        submit={() => run(async () => { setSelected(null); await fetchHistory(fields,tab); })} />
      {history && tab === 'review' && <Summary value={review(history,effectiveTags)} />}
      {history && submitted.network && <Note>Resultados con red confirmada · {networkName(submitted.network)}.</Note>}
      {history && submitted.network && evidenceFor(history,{...submitted,network:'',mode:'in'}).some((item) => !movementNetwork(item)) &&
        <Note>Hay movimientos sin red informada. Quitá el filtro de red para revisar sus comprobantes.</Note>}
      {history?.truncated && tab !== 'review' && <Note>La búsqueda cubre una parte del período. Acotá las fechas o elegí la moneda.</Note>}
      {tab === 'split' && <Split key={selected?.id} movement={selected} live={client.live} run={run} verify={(filter) => openTab('verify',filter)} {...workflow} />}
      {tab === 'repeat' && <Payment key={selected?.id} client={client} movement={selected} mode="repeat" run={run} busy={busy} tracker={tracker} setTracker={setTracker} />}
      {history && <MovementList key={tab} matches={matches} tags={effectiveTags} selected={selected} mode={tab}
        open={openMovement} saveTag={complete ? (movement,tag,remember) => saveSettings((s) => {
          const key=merchantCategoryKey(movement);
          const merchantRules={...s.merchantRules};
          if(remember&&key)merchantRules[key]={label:movement.who,category:tag};
          return {...s,tags:{...s.tags,[movement.id]:tag},merchantRules};
        }) : null} />}
    </>}
    {tab === 'goals' && <Goals balances={balances} vaults={vaults} client={client} tags={tagsFor(forGoals?.movements??[],settings)}
      settings={settings} ready={complete} onSave={saveSettings} run={run} busy={busy} history={forGoals}
      loadHistory={(days) => run(async () => setForGoals(await readHistory(client,range(days))))} />}
    {tab === 'swap' && <Payment client={client} mode="swap" draft={payDraft} run={run} busy={busy} tracker={tracker} setTracker={setTracker} beforeConfirm={beforeConfirm} />}
    {tab==='pay'&&<>
      {!payDraft?.context && !payDraft?.movement && <Choices items={ [['transfer','Transferencia'],['pix','Pix o QR Pix']] } value={channel} onChange={setChannel} />}
      <Payment key={channel+':'+(payDraft?.context?.label||payDraft?.movement?.id||'new')} client={client}
        mode={payDraft?.movement?'repeat':'new'} movement={payDraft?.movement} draft={{...payDraft,kind:channel}}
        run={run} busy={busy} tracker={tracker} setTracker={setTracker} beforeConfirm={beforeConfirm} />
    </>}
    {tab==='projects'&&<ProjectPlans {...workflow} />}
    {tab==='remittance'&&<Remittance {...workflow} />}
    {tab==='profiles'&&<FinancialProfiles {...workflow} vaults={vaults} goals={()=>openTab('goals')} projects={()=>openTab('projects')} />}
    {tab==='cash'&&<CashPlanning {...workflow} balances={balances} convert={(target)=>openTab('swap',undefined,{target})} />}
    {tab==='month'&&<MonthReview settings={settings} fetchRange={(filter)=>readHistory(client,filter)} run={run} busy={busy} />}
    {tab==='pending'&&<Pending {...workflow} balances={balances} settings={settings} go={openTab}
      onReconcile={(entry,movement) => onMovement(movement,(current,verified) => linkReceipt(current,'commitments',entry.id,verified))} />}
    {tab==='rules'&&<RulesPanel key={complete?'ready':'loading'} rules={settings.rules} decisions={settings.decisions} ready={complete} busy={busy}
      saveable={!client.live || !!storeKey.current}
      onSave={(rules)=>saveSettings((s)=>({...s,rules}))} />}
    {tab==='log'&&<DecisionLog decisions={settings.decisions} />}
    {tab==='preferences'&&<Preferences settings={settings} mutate={mutate} ready={complete} busy={busy}
      onForget={(key)=>saveSettings((s)=>({...s,merchantRules:Object.fromEntries(Object.entries(s.merchantRules).filter(([id])=>id!==key))}))} />}
  </View>;
}
