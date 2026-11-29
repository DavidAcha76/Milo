import { useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Platform, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { currencyCode } from './shared/belo-finance.mjs';
import { useBeloConnection } from './src/useBeloConnection';
import { useAccountData } from './src/useAccountData';
import { createMcpClient } from './src/belo/rpc';
import { demoBelo } from './src/belo/demo';
import { forgetDemoData } from './src/belo/localData';
import { codeOf } from './src/belo/Goals';
import BeloWorkspace from './src/BeloWorkspace';
import ConnectionPage from './src/ConnectionPage';
import ErrorBoundary from './src/ErrorBoundary';
import GuidePage from './src/GuidePage';
import PraxisNavigation, { PraxisTabBar, type Page } from './src/PraxisNavigation';
import { ConsultorDashboard, HomeDashboard } from './src/belo/PraxisDashboard';
import { onRouteChange, readRoute, writeRoute } from './src/router';
import { ScrollContext } from './src/scroll';
import { C } from './src/ui';

type Route = { page: Page; tool: string | null };

function PraxisScreen() {
  const connection = useBeloConnection();
  const { width } = useWindowDimensions();
  const desktop = Platform.OS === 'web' && width >= 1024;
  const [route, setRoute] = useState<Route>(() => readRoute() as Route);
  const [workspaceEntry, setWorkspaceEntry] = useState(0);
  const [demo, setDemo] = useState(false);
  const [currency, setCurrency] = useState('');
  const [hidden, setHidden] = useState(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const content = useRef<ComponentRef<typeof View>>(null);
  const scrollContext = useMemo(() => ({ scroll, content }), []);
  const scrollY = useRef(0);
  const dashboardY = useRef(0);
  const openTool = useRef('dashboard');
  const accessOffset = useRef(0);
  const liveClient = useMemo(
    () => (connection.session ? createMcpClient(connection.session) : null),
    [connection.session],
  );
  const demoClient = useMemo(() => (demo && !liveClient ? demoBelo() : null), [demo, liveClient]);
  const client = liveClient ?? demoClient;
  const data = useAccountData(client);
  const { page } = route;

  useEffect(() => () => liveClient?.close(), [liveClient]);
  useEffect(() => onRouteChange((next: Route) => setRoute(next)), []);
  useEffect(() => {
    if (page === 'home' || page === 'consultor') void data.refresh();
  }, [page]);

  const currencies = data.balances.map((balance: object) => currencyCode(codeOf(balance))).filter(Boolean);
  const account = {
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
  };

  function toTop() {
    scroll.current?.scrollTo({ y: 0, animated: false });
  }
  function toolOpened(tool: string) {
    writeRoute('consultor', tool);
    const opened = tool === 'dashboard' ? null : tool;
    setRoute((current) =>
      current.page === 'consultor' && current.tool !== opened ? { ...current, tool: opened } : current,
    );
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
  function show(next: Page, tool: string | null = null) {
    dashboardY.current = 0;
    scrollY.current = 0;
    openTool.current = 'dashboard';
    writeRoute(next, tool);
    setRoute({ page: next, tool });
    toTop();
  }
  function requestAccess(tool: string) {
    setRoute({ page: 'consultor', tool });
    if (!desktop) scroll.current?.scrollTo({ y: accessOffset.current, animated: true });
  }
  function exitDemo() {
    setDemo(false);
    void forgetDemoData().catch(() => {});
    show('consultor');
  }
  const home = () => show('home');
  const consultor = () => show('consultor');
  const connect = () => show('connection');

  function dashboard(
    onTool: (tool: string) => void,
    busy: boolean,
    status: ReactNode = null,
    activity: string | null = null,
  ) {
    return (
      <ConsultorDashboard
        account={account}
        onTool={onTool}
        onConnect={connect}
        status={status}
        activity={activity}
        onDemo={() => {
          setDemo(true);
          toTop();
        }}
        onExitDemo={exitDemo}
        busy={busy || connection.loadingSession}
        requested={route.tool}
        desktop={desktop}
        onAccessLayout={(position: number) => {
          accessOffset.current = position;
        }}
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
                    onConsultor={consultor}
                    desktop={desktop}
                    onTool={(tool: string) => show('consultor', tool)}
                    onConnection={connect}
                    onDemo={() => {
                      setDemo(true);
                      show('consultor');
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
                {page === 'guide' && <GuidePage desktop={desktop} onConsultor={consultor} />}
                {page === 'consultor' &&
                  (client ? (
                    <BeloWorkspace
                      key={(liveClient ? 'live:' : 'demo:') + workspaceEntry}
                      client={client}
                      account={account}
                      route={route.tool}
                      desktop={desktop}
                      dashboard={dashboard}
                      onToolOpened={toolOpened}
                    />
                  ) : (
                    dashboard(requestAccess, false)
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
