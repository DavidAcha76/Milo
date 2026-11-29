import { useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Platform, StyleSheet, View } from 'react-native';
import { C, T } from './ui';
import { evidenceFor, range, readHistory, review, unwrap } from '../shared/belo-consultor.mjs';
import {
  currencyCode,
  getMovement,
  merchantCategoryKey,
  movementNetwork,
  plainAmount,
  tagsFor,
} from '../shared/belo-finance.mjs';
import { depositRows, networkName } from '../shared/belo-receive.mjs';
import { bookFrom, linkReceipt, reconcileOperation } from '../shared/praxis-plans.mjs';
import { guardClient } from '../shared/praxis-guard.mjs';
import Receive from './belo/Receive';
import Goals, { codeOf } from './belo/Goals';
import AgentPanel, { emptyConversation } from './belo/AgentPanel';
import { MovementList, Search, Split, Summary, moneyText } from './belo/MovementViews';
import { OperationStatus, Payment } from './belo/Payments';
import { Panel, Choices, Note } from './belo/components';
import CashPlanning from './belo/Plans';
import ProjectPlans from './belo/ProjectPlans';
import { FinancialProfiles, Remittance } from './belo/IncomePlans';
import { MonthReview, Pending, Preferences } from './belo/ReviewTools';
import { DecisionLog, RulesPanel } from './belo/Rules';
import { ScreenHeading, toolTitle } from './belo/PraxisDashboard';
import { Reveal } from './scroll';
import { useSettings } from './useSettings';

const initialFields = { text: '', days: 7, currency: '', amount: '', network: '', mode: 'all' };
const historyKey = (filter) => (filter.period || filter.days) + '|' + (currencyCode(filter.currency) || '');
const closed = ['success', 'failed', 'expired', 'rejected'];
const settlingTools = new Set(['confirm_transfer', 'confirm_pix_payout', 'confirm_swap', 'get_transaction']);
const longerTools = ['cash', 'pending', 'projects', 'profiles', 'remittance'];

function BalanceList({ balances }) {
  return (
    <Panel title="Saldos disponibles en belo">
      {balances.length === 0 && <Note>La conexión no devolvió saldos disponibles.</Note>}
      {balances.map((balance) => (
        <View key={codeOf(balance)} style={styles.balance}>
          <T weight="bold">{moneyText(balance.balance ?? balance.available ?? balance.amount, codeOf(balance))}</T>
          {balance.yield?.rate && <Note>Tasa anual informada · {balance.yield.rate}</Note>}
          {balance.earned?.month && (
            <Note>Rendimiento acreditado del mes · {moneyText(balance.earned.month, codeOf(balance))}</Note>
          )}
        </View>
      ))}
    </Panel>
  );
}

export default function BeloWorkspace({
  client: baseClient,
  account,
  route,
  initialMovementId,
  onReturnToOrigin,
  originLabel,
  initialChannel,
  dashboard,
  onToolOpened,
  desktop = false,
}) {
  const active = useRef(true);
  const [error, setError] = useState('');
  const store = useSettings({ client: baseClient, active, onError: (message) => active.current && setError(message) });
  const client = useMemo(() => {
    if (!baseClient.remote) return guardClient(baseClient, { read: store.read, write: store.persist });
    const settle = (promise) => promise.finally(() => void store.reload());
    return {
      ...baseClient,
      call: (name, args) =>
        settlingTools.has(name) ? settle(baseClient.call(name, args)) : baseClient.call(name, args),
      check: (review, options) => settle(baseClient.check(review, options)),
    };
  }, [baseClient]);
  const settings = store.settings;
  const settingsRef = store.settingsRef;
  const [tab, setTab] = useState('dashboard');
  const [routes, setRoutes] = useState([]);
  const [routeState, setRouteState] = useState('loading');
  const [routeError, setRouteError] = useState('');
  const [history, setHistory] = useState(null);
  const [forGoals, setForGoals] = useState(null);
  const [payDraft, setPayDraft] = useState(null);
  const [channel, setChannel] = useState('transfer');
  const [selected, setSelected] = useState(null);
  const [fields, setFields] = useState(initialFields);
  const [submitted, setSubmitted] = useState(initialFields);
  const [tracker, updateTracker] = useState(null);
  const [busy, setBusy] = useState(false);
  const [loads, setLoads] = useState(0);
  const [opening, setOpening] = useState(null);
  const tracked = useRef(tracker);
  const trackerWrites = useRef(Promise.resolve());
  const routeRequest = useRef(null);
  const running = useRef(false);
  const inflight = useRef(new Set());
  const errorFromLoad = useRef(false);
  const historyCache = useRef(new Map());
  const pendingHistory = useRef(new Map());
  const historyRequest = useRef(0);
  const movementRequest = useRef(0);
  const openedFromAccount = useRef(null);
  const conversation = useRef(emptyConversation);
  const currentTab = useRef('dashboard');

  function setTracker(value, persist = true) {
    const prior = tracked.current;
    if (value?.id && prior?.id === value.id && closed.includes(prior?.status) && !closed.includes(value?.status))
      return;
    tracked.current = value;
    updateTracker(value);
    if (!persist) return;
    const task = trackerWrites.current.then(() => store.saveTracker(value));
    trackerWrites.current = task.catch(() => {
      if (active.current)
        setError('No pudimos guardar el acceso a la aprobación. Dejá esta pestaña abierta para continuar.');
    });
    return trackerWrites.current;
  }

  function fail(err, startedOn, fromLoad) {
    if (!active.current || err?.name === 'AbortError' || currentTab.current !== startedOn) return;
    errorFromLoad.current = fromLoad;
    setError(err?.message || 'No se pudo completar esta consulta.');
  }

  async function run(task) {
    if (running.current) return false;
    running.current = true;
    const startedOn = currentTab.current;
    setError('');
    setBusy(true);
    try {
      await task();
      return true;
    } catch (err) {
      fail(err, startedOn, false);
      return false;
    } finally {
      running.current = false;
      if (active.current) setBusy(false);
    }
  }

  async function load(task, key) {
    if (key && inflight.current.has(key)) return false;
    if (key) inflight.current.add(key);
    const startedOn = currentTab.current;
    if (errorFromLoad.current) setError('');
    setLoads((count) => count + 1);
    try {
      await task();
      return true;
    } catch (err) {
      fail(err, startedOn, true);
      return false;
    } finally {
      if (key) inflight.current.delete(key);
      if (active.current) setLoads((count) => count - 1);
    }
  }

  function fetchRoutes() {
    if (routeRequest.current) return routeRequest.current;
    if (active.current) {
      setRouteState('loading');
      setRouteError('');
    }
    routeRequest.current = (async () => {
      try {
        const data = unwrap(await client.call('get_deposit_addresses'));
        const parsed = depositRows(data);
        const collection = Array.isArray(data)
          ? data
          : (data?.addresses ?? data?.depositAddresses ?? data?.items ?? data?.currencies);
        if (!parsed.length && !(Array.isArray(collection) && collection.length === 0)) {
          throw new Error('belo devolvió datos de depósito que Milo no pudo interpretar. Actualizá las rutas.');
        }
        if (active.current) {
          setRoutes(parsed);
          setRouteState(parsed.length ? 'ready' : 'empty');
        }
        return parsed;
      } catch (err) {
        if (active.current) {
          setRouteState('error');
          setRouteError(err.message);
        }
        return [];
      } finally {
        routeRequest.current = null;
      }
    })();
    return routeRequest.current;
  }

  async function refreshRoutes() {
    await store.identify(await fetchRoutes());
  }

  async function freshBalances() {
    const next = await account.refresh();
    if (next?.balanceError) throw next.balanceError;
    return next;
  }

  useEffect(() => {
    active.current = true;
    (async () => {
      try {
        if (baseClient.live && !baseClient.remote) await refreshRoutes();
      } finally {
        await store.boot();
        const saved = await store.loadTracker();
        if (active.current && saved && !tracked.current) setTracker(saved, false);
      }
    })();
    return () => {
      active.current = false;
    };
  }, [client]);

  useEffect(() => {
    const wanted = route ?? 'dashboard';
    if (wanted !== currentTab.current) {
      openTab(wanted, undefined, wanted === 'pay' && initialChannel === 'pix' ? { kind: 'pix' } : undefined);
    }
  }, [route, busy]);

  useEffect(() => {
    if (!initialMovementId) {
      openedFromAccount.current = null;
      return;
    }
    if (route !== 'review' || tab !== 'review' || openedFromAccount.current === initialMovementId) return;
    openedFromAccount.current = initialMovementId;
    void openMovement({ id: initialMovementId });
  }, [initialMovementId, route, tab]);

  useEffect(() => {
    if (Platform.OS !== 'android' || tab === 'dashboard') return;
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!running.current) {
        if (onReturnToOrigin) onReturnToOrigin();
        else if (selected && ['verify', 'review'].includes(tab)) clearSelection();
        else openTab('dashboard');
      }
      return true;
    });
    return () => listener.remove();
  }, [tab, selected, onReturnToOrigin]);

  function saveSettings(update) {
    if (!store.ready) return Promise.resolve(false);
    return run(() => store.persist(update));
  }
  const mutate = (change) => saveSettings((current) => ({ ...current, book: change(current.book) }));

  async function getFresh(movement) {
    const latest = getMovement(unwrap(await client.call('get_transaction', { transactionId: movement.id })));
    if (!latest || latest.id !== movement.id) throw new Error('belo no devolvió el comprobante solicitado.');
    return latest;
  }

  async function inspectMovement(movement) {
    let latest;
    const ok = await load(async () => {
      latest = await getFresh(movement);
      if (
        settingsRef.current.book.payments.some(
          (row) => row.id === latest.id && ['requested', 'review'].includes(row.status),
        )
      ) {
        await store.persist((current) => ({ ...current, book: reconcileOperation(current.book, latest) }));
      }
    });
    return ok ? latest : null;
  }

  const onMovement = (movement, change) =>
    run(async () => {
      if (!store.ready) throw new Error('Esperá a que se carguen tus planes.');
      const latest = await getFresh(movement);
      await store.persist((current) => ({ ...current, book: change(current.book, latest) }));
    });

  useEffect(() => {
    if (
      !tracker?.id ||
      !closed.includes(tracker.status) ||
      !settingsRef.current.book.payments.some((row) => row.id === tracker.id && row.status === 'requested')
    ) {
      return;
    }
    const movement = getMovement(tracker);
    if (!movement || (tracker.status === 'success' && !movement.currency)) return;
    void store
      .persist((current) => ({ ...current, book: reconcileOperation(current.book, movement) }))
      .catch((err) => active.current && setError(err.message));
  }, [tracker]);

  async function fetchHistory(filter, mode) {
    const code = currencyCode(filter.currency);
    const key = historyKey(filter);
    const ticket = ++historyRequest.current;
    const current = () => active.current && currentTab.current === mode && ticket === historyRequest.current;
    const show = (data) => {
      if (!current()) return;
      setHistory(data);
      setSubmitted({ ...filter, currency: code, amount: plainAmount(filter.amount) || '' });
    };
    show(historyCache.current.get(key) ?? null);
    let pending = pendingHistory.current.get(key);
    if (!pending) {
      pending = readHistory(client, {
        ...range(filter.days, undefined, filter.period),
        ...(code ? { currency: code } : {}),
      }).finally(() => pendingHistory.current.delete(key));
      pendingHistory.current.set(key, pending);
    }
    try {
      const data = await pending;
      historyCache.current.set(key, data);
      show(data);
    } catch (err) {
      historyCache.current.delete(key);
      show(null);
      if (current()) throw err;
    }
  }

  function clearSelection() {
    ++movementRequest.current;
    setOpening(null);
    setSelected(null);
  }

  function openTab(mode, filter, draft) {
    if (running.current) return;
    const longer = longerTools.includes(mode);
    const nextFields = { ...initialFields, ...(longer ? { days: 90 } : {}), ...filter };
    setPayDraft(draft ?? null);
    if (mode === 'pay') setChannel(draft?.kind ?? 'transfer');
    currentTab.current = mode;
    setTab(mode);
    clearSelection();
    setHistory(null);
    setFields(nextFields);
    setSubmitted(nextFields);
    setError('');
    onToolOpened(mode);
    if (mode === 'agent' || mode === 'dashboard') return;
    void load(async () => {
      const jobs = [];
      if (mode === 'receive' && (!client.live || routeState === 'error' || !routes.length)) jobs.push(refreshRoutes());
      if (['balances', 'goals', 'cash', 'pending', 'profiles'].includes(mode)) jobs.push(freshBalances());
      if (longer || ['verify', 'review', 'split', 'repeat'].includes(mode)) jobs.push(fetchHistory(nextFields, mode));
      const failed = (await Promise.allSettled(jobs)).find((result) => result.status === 'rejected');
      if (failed) throw failed.reason;
    });
  }

  const matches = history
    ? evidenceFor(history, { ...submitted, mode: { verify: 'in', split: 'pix', repeat: 'out' }[tab] || 'all' }).filter(
        (m) => !['split', 'repeat'].includes(tab) || m.status === 'success',
      )
    : [];

  function openMovement(movement) {
    const ticket = ++movementRequest.current;
    setOpening(movement.id);
    return load(async () => {
      try {
        const current = getMovement(unwrap(await client.call('get_transaction', { transactionId: movement.id })));
        if (!active.current || ticket !== movementRequest.current) return;
        if (!current || current.id !== movement.id) throw new Error('belo no devolvió el comprobante solicitado.');
        setSelected(current);
      } finally {
        if (ticket === movementRequest.current && active.current) setOpening(null);
      }
    });
  }

  const book = settings.book ?? bookFrom();
  const balances = account.balances;
  const vaults = account.vaults ?? [];
  const movements = history?.movements ?? [];
  const effectiveTags = tagsFor(selected ? [...movements, selected] : movements, settings);
  const pay = (draft) =>
    openTab('pay', undefined, { ...draft, planBook: draft.context?.ref?.type === 'commitment' ? book : null });
  const workflow = {
    book,
    movements,
    mutate,
    onMovement,
    inspectMovement,
    pay,
    ready: store.ready,
    busy,
    demo: !client.live,
  };
  const payment = { client, run, load, busy, tracker, setTracker };
  const status = tracker && (
    <OperationStatus {...payment} decision={settings.decisions.find((entry) => entry.id === tracker.id)} />
  );
  const activity = busy ? 'Procesando…' : loads > 0 ? 'Actualizando…' : null;
  const consultation = (
    <AgentPanel
      client={client}
      account={account}
      settingsRef={settingsRef}
      load={load}
      busy={busy}
      openTab={openTab}
      onOpenReceipt={(id, filter) => {
        if (running.current) return;
        openTab('verify', filter);
        void openMovement({ id });
      }}
      pay={pay}
      memory={conversation}
    />
  );

  return (
    <View style={[styles.workspace, desktop && tab !== 'dashboard' && styles.desktopDetail]}>
      {tab === 'dashboard' ? (
        dashboard(openTab, busy, status, activity, consultation)
      ) : (
        <ScreenHeading
          title={toolTitle(tab)}
          icon={tab}
          eyebrow="Consultor"
          onBack={onReturnToOrigin || (() => openTab('dashboard'))}
          disabled={busy}
          desktop={desktop}
          backLabel={originLabel ? 'Volver a ' + originLabel : 'Volver al consultor'}
          activity={activity}
        />
      )}
      <Reveal on={error}>
        {error ? (
          <View style={styles.error}>
            <T color={C.danger} accessibilityLiveRegion="polite">
              {error}
            </T>
          </View>
        ) : null}
      </Reveal>
      {tab === 'agent' && consultation}
      {tab === 'receive' && (
        <>
          {routeError ? (
            <T color={C.danger} accessibilityLiveRegion="polite">
              {routeError}
            </T>
          ) : null}
          <Receive
            routes={routes}
            live={client.live}
            run={load}
            routeState={routeState}
            onRefresh={() => load(refreshRoutes, 'routes')}
            busy={busy}
            verify={(filter) => openTab('verify', filter)}
          />
        </>
      )}
      {tab === 'balances' && <BalanceList balances={balances} />}
      {['review', 'verify', 'split', 'repeat'].includes(tab) && (
        <>
          <Search
            key={tab}
            fields={fields}
            submitted={submitted}
            setFields={setFields}
            busy={busy}
            mode={tab}
            submit={(next) =>
              load(async () => {
                clearSelection();
                await fetchHistory(next, tab);
              }, 'search')
            }
          />
          {history && tab === 'review' && <Summary value={review(history, effectiveTags)} />}
          {history && submitted.network && (
            <Note>Resultados con red confirmada · {networkName(submitted.network)}.</Note>
          )}
          {history &&
            submitted.network &&
            evidenceFor(history, { ...submitted, network: '', mode: 'in' }).some((item) => !movementNetwork(item)) && (
              <Note>Hay movimientos sin red informada. Quitá el filtro de red para revisar sus comprobantes.</Note>
            )}
          {history?.truncated && tab !== 'review' && (
            <Note>La búsqueda cubre una parte del período. Acotá las fechas o elegí la moneda.</Note>
          )}
          <Reveal on={['split', 'repeat'].includes(tab) && selected?.id}>
            {tab === 'split' && selected ? (
              <Split
                key={selected.id}
                movement={selected}
                live={client.live}
                run={load}
                verify={(filter) => openTab('verify', filter)}
                {...workflow}
              />
            ) : null}
            {tab === 'repeat' && selected ? (
              <Payment key={selected.id} {...payment} movement={selected} mode="repeat" />
            ) : null}
          </Reveal>
          <MovementList
            key={tab}
            loaded={!!history}
            matches={matches}
            tags={effectiveTags}
            selected={selected}
            opening={opening}
            mode={tab}
            open={openMovement}
            busy={busy}
            onClose={clearSelection}
            saveTag={
              store.ready
                ? (movement, tag, remember) =>
                    saveSettings((s) => {
                      const key = merchantCategoryKey(movement);
                      const merchantRules = { ...s.merchantRules };
                      if (remember && key) merchantRules[key] = { label: movement.who, category: tag };
                      return { ...s, tags: { ...s.tags, [movement.id]: tag }, merchantRules };
                    })
                : null
            }
          />
        </>
      )}
      {tab === 'goals' && (
        <Goals
          balances={balances}
          vaults={vaults}
          client={client}
          tags={tagsFor(forGoals?.movements ?? [], settings)}
          settings={settings}
          ready={store.ready}
          onSave={saveSettings}
          run={load}
          busy={busy}
          history={forGoals}
          loadHistory={(days) =>
            load(async () => {
              setForGoals(null);
              setForGoals(await readHistory(client, range(days)));
            }, 'goals-history')
          }
        />
      )}
      {tab === 'swap' && <Payment {...payment} mode="swap" draft={payDraft} />}
      {tab === 'pay' && (
        <>
          {!payDraft?.context && !payDraft?.movement && (
            <Choices
              items={[
                ['transfer', 'Transferencia'],
                ['pix', 'Pix o QR Pix'],
              ]}
              value={channel}
              onChange={setChannel}
            />
          )}
          <Payment
            key={channel + ':' + (payDraft?.context?.label || payDraft?.movement?.id || 'new')}
            {...payment}
            mode={payDraft?.movement ? 'repeat' : 'new'}
            movement={payDraft?.movement}
            draft={{ ...payDraft, kind: channel }}
          />
        </>
      )}
      {tab === 'projects' && <ProjectPlans {...workflow} />}
      {tab === 'remittance' && <Remittance {...workflow} />}
      {tab === 'profiles' && (
        <FinancialProfiles
          {...workflow}
          vaults={vaults}
          goals={() => openTab('goals')}
          projects={() => openTab('projects')}
        />
      )}
      {tab === 'cash' && (
        <CashPlanning {...workflow} balances={balances} convert={(target) => openTab('swap', undefined, { target })} />
      )}
      {tab === 'month' && (
        <MonthReview settings={settings} fetchRange={(filter) => readHistory(client, filter)} run={load} busy={busy} />
      )}
      {tab === 'pending' && (
        <Pending
          {...workflow}
          history={history}
          loading={loads > 0}
          balances={balances}
          settings={settings}
          go={openTab}
          onReconcile={(entry, movement) =>
            onMovement(movement, (current, verified) => linkReceipt(current, 'commitments', entry.id, verified))
          }
        />
      )}
      {tab === 'rules' && (
        <RulesPanel
          key={store.ready ? 'ready' : 'loading'}
          rules={settings.rules}
          decisions={settings.decisions}
          ready={store.ready}
          busy={busy}
          saveable={!client.live || store.known}
          onSave={(rules) => saveSettings((s) => ({ ...s, rules }))}
        />
      )}
      {tab === 'log' && <DecisionLog decisions={settings.decisions} desktop={desktop} />}
      {tab === 'preferences' && (
        <Preferences
          settings={settings}
          mutate={mutate}
          ready={store.ready}
          busy={busy}
          onForget={(key) =>
            saveSettings((s) => ({
              ...s,
              merchantRules: Object.fromEntries(Object.entries(s.merchantRules).filter(([id]) => id !== key)),
            }))
          }
        />
      )}
      {tab !== 'dashboard' && <Reveal on={tracker?.id}>{status}</Reveal>}
    </View>
  );
}

const styles = StyleSheet.create({
  workspace: { gap: 14 },
  balance: { gap: 4 },
  error: { borderRadius: 14, borderWidth: 1, borderColor: '#6B3A35', backgroundColor: '#2E2220', padding: 12 },
  desktopDetail: { width: '100%', maxWidth: 900, gap: 20 },
});
