import { useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Platform, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { rows } from './shared/belo-consultor.mjs';
import { currencyCode } from './shared/belo-finance.mjs';
import { useBeloConnection } from './src/useBeloConnection';
import { createMcpClient } from './src/belo/rpc';
import { demoBelo } from './src/belo/demo';
import { codeOf } from './src/belo/Goals';
import BeloWorkspace from './src/BeloWorkspace';
import PraxisNavigation, { PraxisTabBar, type Page } from './src/PraxisNavigation';
import { ConsultorDashboard, HomeDashboard, ScreenHeading, ScreenIntro } from './src/belo/PraxisDashboard';
import { Button, C, T, card } from './src/ui';
import { ScrollContext } from './src/scroll';

const guide = [
  ['Saldos y depósitos', 'Consultá tus saldos por moneda y copiá la dirección de depósito de la red que vas a usar.'],
  ['Movimientos, contactos y alcancías', 'Buscá movimientos por moneda o fecha, encontrá un contacto y revisá el saldo y el rendimiento de una alcancía.'],
  ['Transferencias', 'Cotizá un envío a un belotag o mail, a un CVU, CBU o alias, o a una dirección cripto. Revisá el destino y los costos antes de aprobar.'],
  ['Conversión de monedas', 'Elegí el par de monedas y cotizá el cambio. Revisá cuánto sale de tu cuenta y cuánto vas a recibir.'],
  ['Retiros por Pix', 'Verificá a quién pertenece la clave Pix y cotizá el retiro en reales antes de aprobarlo en belo.'],
];

type Client = ReturnType<typeof createMcpClient> | ReturnType<typeof demoBelo>;
type AccountSummary = {
  client: Client;
  balances: ReturnType<typeof rows>;
  vaults: ReturnType<typeof rows> | null;
  error: boolean;
};

function initialPage(): Page {
  if (Platform.OS !== 'web') return 'home';
  const params = new URLSearchParams(window.location.search);
  if (params.get('vista') === 'consultor' || (params.has('state') && (params.has('code') || params.has('error')))) return 'consultor';
  return 'home';
}

function ConnectionPage({
  connection, onConsultor, desktop,
}: {
  connection: ReturnType<typeof useBeloConnection>;
  onConsultor: () => void;
  desktop: boolean;
}) {
  const [showTools, setShowTools] = useState(false);
  const { connected, busy, loadingSession, notice, catalog, catalogError } = connection;
  return <>
    <ScreenHeading title="Conexión" eyebrow={desktop ? null : 'Praxis'} onBack={null} desktop={desktop} />
    <ScreenIntro icon="connection" title={connected ? 'Tu cuenta está conectada' : 'Conectá tu cuenta de belo'}>
      {connected ? 'Abrí el consultor para ver tus movimientos, recibir fondos y revisar tus metas.'
        : 'Usá el mail de tu cuenta de belo para vincularla con Praxis.'}
    </ScreenIntro>
    <View style={[card, styles.panel]}>
      <View style={styles.sectionHeader}>
        <T accessibilityRole="header" size={16} weight="bold">Cuenta belo</T>
        <T size={12} weight="bold" color={connected ? C.darkInk : C.muted}
          style={[styles.status, connected && styles.statusConnected]} accessibilityLiveRegion="polite">
          {loadingSession ? 'Cargando' : connected ? 'Conectada' : 'Sin conectar'}
        </T>
      </View>
      <T color={C.muted} size={14}>{connected ? 'Podés cerrar la sesión de belo en este dispositivo cuando quieras.'
        : 'Iniciá sesión en belo con Google o con un código por correo.'}</T>
      <Button disabled={busy || loadingSession} onPress={() => void connection.toggleConnection()}>
        {busy ? (connected ? 'Desconectando…' : 'Conectando…') : connected ? 'Desconectar cuenta' : 'Continuar con belo'}
      </Button>
      {connected ? <Button tone="secondary" onPress={onConsultor}>Abrir consultor</Button>
        : <Button tone="outline" disabled={busy || loadingSession} onPress={() => void connection.toggleConnection(true)}>
          Conectar con permisos para operar
        </Button>}
      {notice && <T color={C.danger} size={14} accessibilityLiveRegion="polite">{notice}</T>}
    </View>
    {connected ? <View style={[card, styles.panel]}>
      <T accessibilityRole="header" size={16} weight="bold">Herramientas</T>
      <T color={C.muted} size={14} accessibilityLiveRegion="polite">
        {catalogError ?? (catalog ? `${catalog.length} ${catalog.length === 1 ? 'herramienta disponible' : 'herramientas disponibles'} en el conector.`
          : 'Consultando las herramientas habilitadas…')}
      </T>
      {catalogError && <Button small tone="outline" onPress={connection.reloadCatalog}>Actualizar catálogo</Button>}
      {!!catalog?.length && <>
        <Button small tone="outline" onPress={() => setShowTools(!showTools)}>{showTools ? 'Ocultar catálogo' : 'Ver catálogo'}</Button>
        {showTools && catalog.map(tool => <T key={tool.name} size={13}>{tool.name}</T>)}
      </>}
    </View> : <T color={C.muted} size={13}>
      Necesitás una cuenta verificada y habilitada por belo para acceder al MCP.
    </T>}
  </>;
}

function PraxisScreen() {
  const connection = useBeloConnection();
  const { width } = useWindowDimensions();
  const desktop = Platform.OS === 'web' && width >= 1024;
  const [page, setPage] = useState<Page>(initialPage);
  const [workspaceEntry, setWorkspaceEntry] = useState(0);
  const [demo, setDemo] = useState(false);
  const [requested, setRequested] = useState<string | null>(null);
  const [currency, setCurrency] = useState('');
  const [hidden, setHidden] = useState(false);
  const [summary, setSummary] = useState<AccountSummary | null>(null);
  const [revision, setRevision] = useState(0);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const content = useRef<ComponentRef<typeof View>>(null);
  const scrollContext = useMemo(() => ({ scroll, content }), []);
  const scrollY = useRef(0);
  const dashboardY = useRef(0);
  const openTool = useRef('dashboard');
  const accessOffset = useRef(0);
  const liveClient = useMemo(() => connection.session ? createMcpClient(connection.session) : null, [connection.session]);
  const demoClient = useMemo(() => demo ? demoBelo() : null, [demo]);
  const client = liveClient ?? demoClient;
  useEffect(() => () => liveClient?.close(), [liveClient]);

  const refresh = () => setRevision((value) => value + 1);
  useEffect(() => {
    if (!client || (page !== 'consultor' && page !== 'home')) return;
    let active = true;
    Promise.allSettled([
      client.call('get_balances').then((value) => rows(value, ['balances', 'currencies', 'items'], 'unreadable').filter(codeOf)),
      client.call('list_vaults').then((value) => rows(value, ['vaults', 'items'], 'unreadable').filter((vault) => vault.id && codeOf(vault))),
    ]).then(([balances, vaults]) => {
      if (!active) return;
      setSummary({
        client,
        balances: balances.status === 'fulfilled' ? balances.value : [],
        vaults: vaults.status === 'fulfilled' ? vaults.value : null,
        error: balances.status === 'rejected',
      });
    });
    return () => { active = false; };
  }, [client, page, revision]);

  const current = client && summary?.client === client ? summary : null;
  const balances = current?.balances ?? [];
  const currencies = balances.map((balance) => currencyCode(codeOf(balance))).filter(Boolean);
  const account = {
    balances, vaults: current?.vaults ?? null,
    connected: connection.connected, demo: !!demoClient && !liveClient,
    error: !!current?.error, notice: connection.notice, loading: connection.loadingSession || (!!client && !current),
    currency: currencies.includes(currency) ? currency : currencies.includes('BOLt') ? 'BOLt' : currencies[0] ?? 'BOLt',
    hidden, onCurrency: setCurrency, onVisibility: () => setHidden((value) => !value), onRefresh: refresh,
  };

  function toTop() { scroll.current?.scrollTo({ y: 0, animated: false }); }
  function toolOpened(tool: string) {
    if (tool === 'dashboard') {
      const y = dashboardY.current;
      requestAnimationFrame(() => scroll.current?.scrollTo({ y, animated: false }));
      refresh();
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
    if (page === 'consultor' && next === 'consultor') setWorkspaceEntry((entry) => entry + 1);
    setRequested(tool);
    setPage(next);
    toTop();
  }
  function requestAccess(tool: string) {
    setRequested(tool);
    if (!desktop) scroll.current?.scrollTo({ y: accessOffset.current, animated: true });
  }
  const home = () => show('home');
  const consultor = () => show('consultor');
  const connect = () => show('connection');
  const guidePage = () => show('guide');

  function dashboard(onTool: (tool: string) => void, busy: boolean, status: ReactNode = null, activity: string | null = null) {
    return <ConsultorDashboard account={account} onTool={onTool} onBack={home} onConnect={connect} status={status} activity={activity}
      onDemo={() => { setDemo(true); toTop(); }} onExitDemo={() => { setDemo(false); setRequested(null); toTop(); }}
      busy={busy || connection.loadingSession} requested={requested} desktop={desktop}
      onAccessLayout={(position: number) => { accessOffset.current = position; }} />;
  }

  return (
    <SafeAreaView style={styles.safe} edges={desktop ? undefined : ['top', 'left', 'right']}>
      <StatusBar style="light" />
      <View style={[styles.shell, desktop && styles.desktopShell]}>
        {desktop && <PraxisNavigation page={page} onPage={show} connected={account.connected}
          demo={account.demo} loading={connection.loadingSession} />}
        <ScrollContext.Provider value={scrollContext}>
        <ScrollView ref={scroll} style={styles.main} contentContainerStyle={[styles.scroll, desktop && styles.desktopScroll]}
          keyboardShouldPersistTaps="handled" scrollEventThrottle={32}
          onScroll={(event) => { scrollY.current = event.nativeEvent.contentOffset.y; }}>
          <View ref={content} collapsable={false} style={[styles.page, desktop && styles.desktopPage, desktop && page === 'connection' && styles.desktopConnection]}>
            {page === 'home' && <HomeDashboard account={account} onConsultor={consultor} desktop={desktop}
              onTool={(tool: string) => show('consultor', tool)} onConnection={connect} onGuide={guidePage}
              onDemo={() => { setDemo(true); show('consultor'); }} />}
            {page === 'connection' && <ConnectionPage connection={connection} onConsultor={consultor} desktop={desktop} />}
            {page === 'guide' && <>
              <ScreenHeading title="Guía" eyebrow={desktop ? null : 'Praxis'} onBack={null} desktop={desktop} />
              <ScreenIntro icon="log" title="¿Qué podés hacer con belo?">Encontrá estos recorridos en el consultor de Praxis.</ScreenIntro>
              <View style={[styles.guideCards, desktop && styles.desktopGuideCards]}>
                {guide.map(([title, description], index) => <View key={title} style={[card, styles.guideCard, desktop && styles.desktopGuideCard]}>
                  <View style={styles.guideTitle}>
                    <View style={styles.guideNumber}><T size={12} weight="bold" color={C.green}>{index + 1}</T></View>
                    <T accessibilityRole="header" size={15} weight="bold" style={styles.guideTitleText}>{title}</T>
                  </View>
                  <T color={C.muted} size={14}>{description}</T>
                </View>)}
              </View>
              <View style={desktop ? styles.guideAction : undefined}>
                <Button tone="secondary" onPress={consultor}>Ir al consultor</Button>
              </View>
            </>}
            {page === 'consultor' && (client
              ? <BeloWorkspace key={(liveClient ? 'live:' : 'demo:') + workspaceEntry} client={client} initialTool={requested} desktop={desktop}
                  dashboard={dashboard} onToolOpened={toolOpened} />
              : dashboard(requestAccess, false))}
          </View>
        </ScrollView>
        </ScrollContext.Provider>
        {!desktop && <PraxisTabBar page={page} onPage={show} connected={account.connected}
          demo={account.demo} loading={connection.loadingSession} />}
      </View>
    </SafeAreaView>
  );
}

export default function App() {
  return <SafeAreaProvider><PraxisScreen /></SafeAreaProvider>;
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
  panel: { gap: 11, borderRadius: 17 },
  sectionHeader: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  status: { backgroundColor: C.soft, borderRadius: 7, paddingHorizontal: 8, paddingVertical: 3 },
  statusConnected: { backgroundColor: C.mint },
  guideCards: { gap: 15 },
  desktopGuideCards: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  guideCard: { gap: 7, padding: 16, borderRadius: 17 },
  guideTitle: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  guideTitleText: { flex: 1 },
  guideNumber: { width: 24, height: 24, borderRadius: 12, backgroundColor: C.mintSoft, alignItems: 'center', justifyContent: 'center' },
  guideAction: { alignSelf: 'flex-start', minWidth: 240 },
  desktopGuideCard: { flexBasis: '48%', flexGrow: 1, padding: 20 },
});
