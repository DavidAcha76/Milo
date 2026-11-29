import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useBeloConnection } from './src/useBeloConnection';
import { createMcpClient } from './src/belo/rpc';
import { demoBelo } from './src/belo/demo';
import BeloWorkspace from './src/BeloWorkspace';
import { WorkspaceIntro } from './src/ui';

const colors = {
  paper: '#F5F5EE', surface: '#FFFFFF', ink: '#192325', muted: '#4E5C55',
  line: '#D9DED4', forest: '#132B28', mint: '#DEF5AA', soft: '#E9EEE4',
};

const guide = [
  ['Saldos y depósitos', 'Consultá tus saldos por moneda y copiá la dirección de depósito de la red que vas a usar.'],
  ['Movimientos, contactos y alcancías', 'Buscá movimientos por moneda o fecha, encontrá un contacto y revisá el saldo y el rendimiento de una alcancía.'],
  ['Transferencias', 'Cotizá un envío a un belotag o mail, a un CVU, CBU o alias, o a una dirección cripto. Revisá el destino y los costos antes de aprobar.'],
  ['Conversión de monedas', 'Elegí el par de monedas y cotizá el cambio. Revisá cuánto sale de tu cuenta y cuánto vas a recibir.'],
  ['Retiros por Pix', 'Verificá a quién pertenece la clave Pix y cotizá el retiro en reales antes de aprobarlo en belo.'],
];

function PraxisMark({ light = false }: { light?: boolean }) {
  return (
    <View style={[styles.mark, light && styles.markLight]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[styles.markLine, light && styles.markLineDark]} />
      <View style={[styles.markLine, styles.markLineShort, light && styles.markLineDark]} />
    </View>
  );
}

type Page = 'connection' | 'consultor' | 'guide';

function initialPage(): Page {
  if (Platform.OS !== 'web') return 'connection';
  const params = new URLSearchParams(window.location.search);
  return params.get('vista') === 'consultor' || (params.has('state') && params.has('code')) ? 'consultor' : 'connection';
}

function ConnectionScreen() {
  const connection = useBeloConnection();
  const [tab, setTab] = useState<Page>(initialPage);
  const [demo, setDemo] = useState(false);
  const [showTools, setShowTools] = useState(false);
  const { connected, busy, loadingSession, notice, catalog, catalogError, session } = connection;
  const liveClient = useMemo(() => session ? createMcpClient(session) : null, [session]);
  const demoClient = useMemo(() => demo ? demoBelo() : null, [demo]);
  const client = liveClient ?? demoClient;
  useEffect(() => () => liveClient?.close(), [liveClient]);

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={[styles.page, tab === 'consultor' && styles.workspace]}>
          <View style={styles.header}>
            <View style={styles.brand}>
              <PraxisMark />
              <Text style={styles.brandName}>Praxis</Text>
            </View>
            <View style={styles.tabs} accessibilityRole="tablist">
              <Pressable
                accessibilityRole="tab" accessibilityState={{ selected: tab === 'connection' }}
                onPress={() => setTab('connection')} style={[styles.tab, tab === 'connection' && styles.activeTab]}
              >
                <Text style={[styles.tabText, tab === 'connection' && styles.activeTabText]}>Conexión</Text>
              </Pressable>
              <Pressable
                accessibilityRole="tab" accessibilityState={{ selected: tab === 'consultor' }}
                onPress={() => setTab('consultor')} style={[styles.tab, tab === 'consultor' && styles.activeTab]}
              >
                <Text style={[styles.tabText, tab === 'consultor' && styles.activeTabText]}>Consultor</Text>
              </Pressable>
              <Pressable
                accessibilityRole="tab" accessibilityState={{ selected: tab === 'guide' }}
                onPress={() => setTab('guide')} style={[styles.tab, tab === 'guide' && styles.activeTab]}
              >
                <Text style={[styles.tabText, tab === 'guide' && styles.activeTabText]}>Guía</Text>
              </Pressable>
            </View>
          </View>

          {tab === 'connection' ? (
            <>
              <View style={styles.hero}>
                <View style={styles.bridge} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                  <PraxisMark light />
                  <View style={styles.bridgeLine}><View style={[styles.bridgeDot, connected && styles.bridgeDotActive]} /></View>
                  <View style={styles.beloMark}><Text style={styles.beloMarkText}>belo</Text></View>
                </View>
                <Text style={styles.heroTitle} accessibilityRole="header">
                  {connected ? 'Tu cuenta está conectada' : 'Conectá tu cuenta de belo'}
                </Text>
                <Text style={styles.heroBody}>
                  {connected ? 'Abrí el consultor para ver tus movimientos, recibir fondos y revisar tus metas.'
                    : 'Usá el mail de tu cuenta de belo para vincularla con Praxis.'}
                </Text>
              </View>

              <View style={styles.card}>
                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionTitle} accessibilityRole="header">Cuenta belo</Text>
                  <View style={[styles.status, connected && styles.connectedStatus]}>
                    <View style={[styles.statusDot, connected && styles.connectedDot]} />
                    <Text style={styles.statusText} accessibilityLiveRegion="polite">
                      {loadingSession ? 'Cargando' : connected ? 'Conectada' : 'Sin conectar'}
                    </Text>
                  </View>
                </View>
                <Text style={styles.body}>
                  {connected ? 'Podés cerrar la sesión de belo en este dispositivo cuando quieras.'
                    : 'Iniciá sesión en el sitio oficial de belo con Google o con un código por correo.'}
                </Text>
                <Pressable
                  accessibilityRole="button" accessibilityState={{ disabled: busy || loadingSession, busy }}
                  disabled={busy || loadingSession}
                  onPress={() => void connection.toggleConnection()}
                  style={({ pressed }) => [styles.button, connected && styles.secondaryButton, pressed && styles.pressed,
                    (busy || loadingSession) && styles.disabled]}
                >
                  <Text style={styles.buttonText}>
                    {busy ? (connected ? 'Desconectando…' : 'Conectando…') : connected ? 'Desconectar cuenta' : 'Continuar con belo'}
                  </Text>
                  {busy || loadingSession ? <ActivityIndicator color={colors.ink} size="small" />
                    : <Text style={styles.arrow} accessibilityElementsHidden importantForAccessibility="no">{connected ? '×' : '↗'}</Text>}
                </Pressable>
                {!connected && (
                  <Pressable accessibilityRole="button" accessibilityState={{disabled:busy || loadingSession}}
                    disabled={busy || loadingSession} onPress={() => void connection.toggleConnection(true)}
                    style={[styles.button, styles.secondaryButton, (busy || loadingSession) && styles.disabled]}>
                    <Text style={styles.buttonText}>Conectar con permisos para operar</Text>
                  </Pressable>
                )}
                {connected && (
                  <Pressable accessibilityRole="button" onPress={() => setTab('consultor')} style={styles.button}>
                    <Text style={styles.buttonText}>Abrir consultor</Text>
                  </Pressable>
                )}
                {notice && <Text style={styles.notice} accessibilityLiveRegion="polite">{notice}</Text>}
              </View>

              {connected ? (
                <View style={styles.card}>
                  <View style={styles.sectionHeader}>
                    <Text style={styles.sectionTitle} accessibilityRole="header">Herramientas</Text>
                    {!catalog && !catalogError && <ActivityIndicator color={colors.forest} size="small" />}
                  </View>
                  <Text style={styles.body} accessibilityLiveRegion="polite">
                    {catalogError ?? (catalog ? `${catalog.length} ${catalog.length === 1 ? 'herramienta disponible' : 'herramientas disponibles'} en el conector.`
                      : 'Consultando las herramientas habilitadas…')}
                  </Text>
                  {catalogError && (
                    <Pressable accessibilityRole="button" onPress={connection.reloadCatalog} style={styles.textButton}>
                      <Text style={styles.textButtonLabel}>Actualizar catálogo</Text>
                    </Pressable>
                  )}
                  {!!catalog?.length && (
                    <>
                      <Pressable accessibilityRole="button" accessibilityState={{ expanded: showTools }} onPress={() => setShowTools(!showTools)} style={styles.textButton}>
                        <Text style={styles.textButtonLabel}>{showTools ? 'Ocultar catálogo' : 'Ver catálogo'}</Text>
                      </Pressable>
                      {showTools && catalog.map(tool => <Text key={tool.name} style={styles.tool}>{tool.name}</Text>)}
                    </>
                  )}
                </View>
              ) : (
                <View style={styles.requirement}>
                  <View style={styles.requirementIcon} accessibilityElementsHidden importantForAccessibility="no">
                    <Text style={styles.requirementIconText}>i</Text>
                  </View>
                  <Text style={styles.requirementText}>Necesitás una cuenta verificada y habilitada por belo para el acceso al MCP.</Text>
                </View>
              )}
            </>
          ) : tab === 'consultor' ? (
            <>
              <WorkspaceIntro title={liveClient ? 'Tu plata en belo' : demoClient ? 'Cuenta de ejemplo' : 'Consultor de Praxis'}>
                {liveClient ? 'Consultá tu cuenta y revisá las operaciones que querés aprobar en belo.'
                  : demoClient ? 'Estás usando movimientos y direcciones ficticias.'
                    : 'Consultá tus movimientos, prepará un pago o hacé seguimiento de tus metas.'}
              </WorkspaceIntro>
              {loadingSession ? <ActivityIndicator color={colors.forest} /> : client ? (
                <>
                  {!liveClient && (
                    <Pressable accessibilityRole="button" onPress={() => setDemo(false)} style={styles.textButton}>
                      <Text style={styles.textButtonLabel}>Salir de la demo</Text>
                    </Pressable>
                  )}
                  <BeloWorkspace key={liveClient ? 'live' : 'demo'} client={client} />
                </>
              ) : (
                <View style={styles.card}>
                  <Pressable accessibilityRole="button" onPress={() => setTab('connection')} style={styles.button}>
                    <Text style={styles.buttonText}>Conectar mi cuenta de belo</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" onPress={() => setDemo(true)} style={[styles.button, styles.secondaryButton]}>
                    <Text style={styles.buttonText}>Probar con datos de ejemplo</Text>
                  </Pressable>
                  {notice && <Text style={styles.notice} accessibilityLiveRegion="polite">{notice}</Text>}
                </View>
              )}
            </>
          ) : (
            <>
              <View style={styles.guideHeader}>
                <Text style={styles.guideTitle} accessibilityRole="header">Qué podés hacer con belo</Text>
                <Text style={styles.body}>Encontrá estos recorridos en el consultor de Praxis. Las operaciones que mueven plata requieren tu aprobación en belo.</Text>
              </View>
              {guide.map(([title, description]) => (
                <View key={title} style={styles.card}>
                  <Text style={styles.sectionTitle} accessibilityRole="header">{title}</Text>
                  <Text style={styles.body}>{description}</Text>
                </View>
              ))}
            </>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <ConnectionScreen />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.paper },
  scroll: { paddingHorizontal: 22, paddingTop: 14, paddingBottom: 26, alignItems: 'center' },
  page: { width: '100%', maxWidth: 520, gap: 14 },
  workspace: { maxWidth: 720 },
  header: { minHeight: 48, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 6 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  brandName: { color: colors.ink, fontSize: 23, fontWeight: '800', letterSpacing: -0.8 },
  mark: { width: 32, height: 32, borderRadius: 10, backgroundColor: colors.forest, alignItems: 'center', justifyContent: 'center', gap: 4 },
  markLight: { height: 48, width: 48, borderRadius: 15, backgroundColor: colors.mint },
  markLine: { width: 16, height: 3, borderRadius: 2, backgroundColor: colors.mint, transform: [{ rotate: '-36deg' }] },
  markLineShort: { width: 11, marginLeft: 6 },
  markLineDark: { backgroundColor: colors.forest },
  tabs: { flexDirection: 'row', gap: 3, backgroundColor: colors.soft, padding: 4, borderRadius: 99 },
  tab: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 99 },
  activeTab: { backgroundColor: colors.surface },
  tabText: { color: colors.muted, fontWeight: '600', fontSize: 13 },
  activeTabText: { color: colors.ink, fontWeight: '800' },
  hero: { padding: 25, paddingTop: 26, paddingBottom: 30, gap: 12, borderRadius: 27, backgroundColor: colors.forest },
  bridge: { flexDirection: 'row', alignItems: 'center', marginBottom: 15 },
  bridgeLine: { height: 1, width: 44, backgroundColor: '#769180', alignItems: 'center', justifyContent: 'center' },
  bridgeDot: { width: 7, height: 7, borderRadius: 7, borderWidth: 1, borderColor: '#A9C1AD', backgroundColor: colors.forest },
  bridgeDotActive: { backgroundColor: colors.mint, borderColor: colors.mint },
  beloMark: { minWidth: 54, height: 48, paddingHorizontal: 7, borderRadius: 15, borderWidth: 1, borderColor: '#769180', alignItems: 'center', justifyContent: 'center' },
  beloMarkText: { color: '#FCFFF7', fontSize: 17, fontWeight: '700' },
  heroTitle: { color: '#FCFFF7', fontSize: 36, fontWeight: '800', letterSpacing: -1.2 },
  heroBody: { color: '#CBDBCF', fontSize: 16, lineHeight: 23, maxWidth: 320 },
  card: { padding: 18, borderWidth: 1, borderColor: colors.line, borderRadius: 20, backgroundColor: colors.surface, gap: 11 },
  sectionHeader: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  sectionTitle: { color: colors.ink, fontSize: 20, fontWeight: '800', letterSpacing: -0.3 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.paper, borderRadius: 99, paddingVertical: 6, paddingHorizontal: 9 },
  connectedStatus: { backgroundColor: colors.mint },
  statusDot: { width: 7, height: 7, borderRadius: 7, backgroundColor: '#7B8176' },
  connectedDot: { backgroundColor: '#365A20' },
  statusText: { color: colors.ink, fontWeight: '700', fontSize: 12 },
  body: { color: colors.muted, fontSize: 15, lineHeight: 22 },
  button: { marginTop: 3, minHeight: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: colors.mint, borderRadius: 13, paddingHorizontal: 16, paddingVertical: 11, gap: 10 },
  secondaryButton: { backgroundColor: colors.soft },
  buttonText: { flexShrink: 1, color: colors.ink, fontSize: 16, fontWeight: '800' },
  arrow: { color: colors.ink, fontSize: 21, fontWeight: '600' },
  pressed: { opacity: 0.72 },
  disabled: { opacity: 0.65 },
  notice: { color: '#695012', backgroundColor: '#FBF2D7', borderRadius: 10, padding: 10, fontSize: 14, lineHeight: 20 },
  requirement: { flexDirection: 'row', alignItems: 'flex-start', gap: 9, marginHorizontal: 5, marginTop: 4 },
  requirementIcon: { width: 18, height: 18, borderRadius: 9, borderColor: '#7B8176', borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  requirementIconText: { color: colors.muted, fontSize: 11, fontWeight: '800' },
  requirementText: { color: colors.muted, flex: 1, fontSize: 13, lineHeight: 19 },
  guideHeader: { paddingVertical: 10, gap: 11 },
  guideTitle: { color: colors.ink, fontSize: 33, fontWeight: '800', letterSpacing: -1 },
  textButton: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  textButtonLabel: { color: colors.forest, fontSize: 14, fontWeight: '800', textDecorationLine: 'underline' },
  tool: { paddingBottom: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.line, color: colors.ink, fontSize: 13 },
});
