import { useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { BackHandler, Platform, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { currencyCode } from './shared/belo-finance.mjs';
import { useBeloConnection } from './src/useBeloConnection';
import { useAccountActivity, useAccountData } from './src/useAccountData';
import { createMcpClient } from './src/belo/rpc';
import { demoBelo } from './src/belo/demo';
import { forgetDemoData } from './src/belo/localData';
import { codeOf } from './src/belo/Goals';
import BeloWorkspace from './src/BeloWorkspace';
import ConnectionPage from './src/ConnectionPage';
import ErrorBoundary from './src/ErrorBoundary';
import GuidePage from './src/GuidePage';
import PraxisNavigation, { PraxisTabBar, type Page } from './src/PraxisNavigation';
import { ConsultorDashboard, HomeDashboard, toolTitle } from './src/belo/PraxisDashboard';
import {
  backToOrigin,
  onRouteChange,
  readConnectionReturn,
  readRoute,
  saveConnectionReturn,
  writeRoute,
} from './src/router';
import { ScrollContext } from './src/scroll';
import { C } from './src/ui';

type Origin = 'home' | 'guide';
type Route = { page: Page; tool: string | null; movementId?: string; origin?: Origin; pix?: boolean };

type ConnectionReturn = { target: string; origin?: Origin };

function resumeRoute({ target, origin }: ConnectionReturn): Route {
  if (target === 'home') return { page: 'home', tool: null };
  return { page: 'consultor', tool: target === 'pix' ? 'pay' : target, pix: target === 'pix', origin };
}

function PraxisScreen() {
  const connection = useBeloConnection();
  const { width } = useWindowDimensions();
  const desktop = Platform.OS === 'web' && width >= 1024;
  const [route, setRoute] = useState<Route>(() => readRoute() as Route);
  const [workspaceEntry, setWorkspaceEntry] = useState(0);
  const [demo, setDemo] = useState(false);
  const [toolsExpanded, setToolsExpanded] = useState(false);
  const [catalog, setCatalog] = useState({ query: '', group: '' });
  const [currency, setCurrency] = useState('');
  const [hidden, setHidden] = useState(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const content = useRef<ComponentRef<typeof View>>(null);
  const scrollContext = useMemo(() => ({ scroll, content }), []);
  const scrollY = useRef(0);
  const offsets = useRef({ home: 0, guide: 0 });
  const returnOffset = useRef<number | null>(null);
  const dashboardY = useRef(0);
  const openTool = useRef('dashboard');
  const connectionReturn = useRef<ConnectionReturn | null>(null);
  const liveClient = useMemo(
    () => (connection.session ? createMcpClient(connection.session) : null),
    [connection.session],
  );
  const demoClient = useMemo(() => (demo && !liveClient ? demoBelo() : null), [demo, liveClient]);
  const client = liveClient ?? demoClient;
  const data = useAccountData(client);
  const { page } = route;
  const recent = useAccountActivity(page === 'home' ? client : null);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const section = { home: 'Cuenta', connection: 'Conexión', consultor: 'Consultor', guide: 'Guía' }[page];
    document.title = (route.tool ? toolTitle(route.tool) : section) + ' · Milo';
  }, [page, route.tool]);

  useEffect(() => () => liveClient?.close(), [liveClient]);
  useEffect(
    () =>
      onRouteChange((next: Route) => {
        clearConnectionReturn();
        returnOffset.current = next.page === 'home' || next.page === 'guide' ? offsets.current[next.page] : null;
        setRoute(next);
        toTop();
      }),
    [],
  );
  useEffect(() => {
    if (!connection.connected) return;
    setDemo(false);
    const pending = connectionReturn.current ?? (readConnectionReturn() as ConnectionReturn | null);
    if (!pending) return;
    clearConnectionReturn();
    // Web OAuth returns to the consultant. Native and pasted logins finish on Conexión.
    if (page !== 'connection' && (page !== 'consultor' || route.tool)) return;
    const next = resumeRoute(pending);
    writeRoute(next.page, next.tool, { replace: true, pix: next.pix, origin: next.origin });
    setRoute(next);
    toTop();
  }, [connection.connected]);
  useEffect(() => {
    if (page === 'home' || page === 'consultor') void data.refresh();
  }, [page]);
  useEffect(() => {
    if (returnOffset.current == null || (page === 'home' && recent.movementsLoading)) return;
    const frame = requestAnimationFrame(() => {
      const y = returnOffset.current;
      if (y != null) scroll.current?.scrollTo({ y, animated: false });
      returnOffset.current = null;
    });
    return () => cancelAnimationFrame(frame);
  }, [page, recent.movementsLoading]);

  useEffect(() => {
    if (Platform.OS !== 'android' || page === 'home' || (page === 'consultor' && route.tool && client)) return;
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      if (page === 'consultor' && route.tool) backFromTool();
      else if (page === 'connection' && connectionReturn.current) {
        const next = resumeRoute(connectionReturn.current);
        clearConnectionReturn();
        setRoute(next);
        toTop();
      } else show('home');
      return true;
    });
    return () => listener.remove();
  }, [route, client]);

  const currencies = data.balances.map((balance: object) => currencyCode(codeOf(balance))).filter(Boolean);
  const account = {
    ...recent,
    balances: data.balances,
    vaults: data.vaults,
    connected: connection.connected,
    demo: !!demoClient,
    error: data.error,
    notice: connection.notice,
    loading: connection.loadingSession || data.loading,
    currency: currencies.includes(currency)
      ? currency
      : currencies.includes('BOLt')
        ? 'BOLt'
        : (currencies[0] ?? 'BOLt'),
    hidden,
    onCurrency: setCurrency,
    onVisibility: () => setHidden((value) => !value),
    onRefresh: () => void data.refresh(),
    refresh: data.refresh,
    onExitDemo: exitDemo,
  };

  function toTop() {
    scroll.current?.scrollTo({ y: 0, animated: false });
  }
  function clearConnectionReturn() {
    connectionReturn.current = null;
    saveConnectionReturn(null);
  }
  function toolOpened(tool: string) {
    const opened = tool === 'dashboard' ? null : tool;
    if (route.page === 'consultor' && route.tool !== opened) {
      writeRoute('consultor', opened, { origin: opened ? route.origin : undefined });
      setRoute({ ...route, tool: opened });
    }
    if (tool === 'dashboard') {
      const y = dashboardY.current;
      requestAnimationFrame(() => scroll.current?.scrollTo({ y, animated: false }));
      void data.refresh();
    } else {
      if (openTool.current === 'dashboard') dashboardY.current = scrollY.current;
      toTop();
    }
    openTool.current = tool;
  }
  function show(next: Page, tool: string | null = null, movementId?: string, pix = false) {
    if (next !== 'connection') clearConnectionReturn();
    const origin = next === 'consultor' && tool && (page === 'home' || page === 'guide') ? page : undefined;
    if (origin) offsets.current[origin] = scrollY.current;
    returnOffset.current = null;
    dashboardY.current = 0;
    scrollY.current = 0;
    openTool.current = 'dashboard';
    writeRoute(next, tool, { origin, pix });
    setRoute({ page: next, tool, movementId, origin, pix });
    toTop();
  }
  function backFromTool() {
    const origin = route.origin;
    if (backToOrigin(origin)) return;
    show(origin ?? 'consultor');
    if (origin) returnOffset.current = offsets.current[origin];
  }
  function exitDemo() {
    setDemo(false);
    void forgetDemoData().catch(() => {});
    show('home');
  }
  const home = () => show('home');
  const consultor = () => show('consultor');
  const connect = () => {
    if (!connection.connected) {
      const target = route.page === 'home' ? 'home' : route.pix ? 'pix' : route.tool;
      connectionReturn.current = target ? { target, origin: route.origin } : null;
      saveConnectionReturn(connectionReturn.current);
    }
    show('connection');
  };
  const originLabel = route.origin === 'guide' ? 'Guía' : route.origin === 'home' ? 'Cuenta' : null;

  function dashboard(
    onTool: (tool: string) => void,
    busy: boolean,
    status: ReactNode = null,
    activity: string | null = null,
    consultation: ReactNode = null,
  ) {
    return (
      <ConsultorDashboard
        account={account}
        onTool={onTool}
        onConnect={connect}
        status={status}
        activity={activity}
        consultation={consultation}
        onBack={backFromTool}
        backLabel={originLabel ? 'Volver a ' + originLabel : 'Volver al consultor'}
        catalog={catalog}
        onCatalogChange={setCatalog}
        initialToolsExpanded={toolsExpanded}
        onToolsExpandedChange={(expanded) => {
          setToolsExpanded(expanded);
          if (expanded) requestAnimationFrame(toTop);
        }}
        onDemo={() => {
          setDemo(true);
          toTop();
        }}
        onExitDemo={exitDemo}
        busy={busy || connection.loadingSession}
        requested={route.tool}
        desktop={desktop}
      />
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={desktop ? undefined : ['top', 'left', 'right']}>
      <StatusBar style="light" />
      <View style={[styles.shell, desktop && styles.desktopShell]}>
        {desktop && (
          <PraxisNavigation
            page={page}
            onPage={show}
            connected={account.connected}
            demo={account.demo}
            loading={connection.loadingSession}
          />
        )}
        <ScrollContext.Provider value={scrollContext}>
          <ScrollView
            ref={scroll}
            style={styles.main}
            contentContainerStyle={[styles.scroll, desktop && styles.desktopScroll]}
            keyboardShouldPersistTaps="handled"
            scrollEventThrottle={32}
            onScroll={(event) => {
              scrollY.current = event.nativeEvent.contentOffset.y;
            }}
          >
            <View
              ref={content}
              collapsable={false}
              style={[
                styles.page,
                desktop && styles.desktopPage,
                desktop && page === 'connection' && styles.desktopConnection,
              ]}
            >
              <ErrorBoundary resetKey={page + ':' + workspaceEntry} onHome={home}>
                {page === 'home' && (
                  <HomeDashboard
                    account={account}
                    onConsultor={() => {
                      setToolsExpanded(true);
                      consultor();
                    }}
                    desktop={desktop}
                    onTool={(tool: string, movementId?: string) => show('consultor', tool, movementId)}
                    onConnection={connect}
                    onDemo={() => {
                      setDemo(true);
                      toTop();
                    }}
                  />
                )}
                {page === 'connection' && (
                  <ConnectionPage
                    connection={connection}
                    onConsultor={consultor}
                    onForgotten={() => setWorkspaceEntry((entry) => entry + 1)}
                    desktop={desktop}
                  />
                )}
                {page === 'guide' && (
                  <GuidePage
                    desktop={desktop}
                    onConsultor={consultor}
                    onTool={(tool, pix) => show('consultor', tool, undefined, pix)}
                  />
                )}
                {page === 'consultor' &&
                  (client ? (
                    <BeloWorkspace
                      key={(liveClient ? 'live:' : 'demo:') + workspaceEntry}
                      client={client}
                      account={account}
                      route={route.tool}
                      initialMovementId={route.movementId ?? null}
                      onReturnToOrigin={route.origin ? backFromTool : null}
                      originLabel={originLabel}
                      initialChannel={route.pix ? 'pix' : null}
                      desktop={desktop}
                      dashboard={dashboard}
                      onToolOpened={toolOpened}
                    />
                  ) : (
                    dashboard((tool) => show('consultor', tool), false)
                  ))}
              </ErrorBoundary>
            </View>
          </ScrollView>
        </ScrollContext.Provider>
        {!desktop && (
          <PraxisTabBar
            page={page}
            onPage={show}
            connected={account.connected}
            demo={account.demo}
            loading={connection.loadingSession}
          />
        )}
      </View>
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <PraxisScreen />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.paper },
  shell: { flex: 1, minHeight: 0 },
  desktopShell: { flexDirection: 'row' },
  main: { flex: 1, minWidth: 0 },
  scroll: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 36, alignItems: 'center' },
  desktopScroll: { paddingHorizontal: 36, paddingTop: 30, paddingBottom: 48 },
  page: { width: '100%', maxWidth: 460, gap: 15 },
  desktopPage: { maxWidth: 1360, gap: 22 },
  desktopConnection: { maxWidth: 760, alignSelf: 'flex-start' },
});
