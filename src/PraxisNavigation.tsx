import { Pressable, StyleSheet, View, type PressableStateCallbackType } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BrandMark, Glyph } from './belo/PraxisDashboard';
import { C, T, focusRing } from './ui';

const pages = [
  { id: 'home', label: 'Cuenta', icon: 'home' },
  { id: 'consultor', label: 'Consultor', icon: 'grid' },
  { id: 'connection', label: 'Conexión', icon: 'connection' },
  { id: 'guide', label: 'Guía', icon: 'book' },
] as const;

export type Page = (typeof pages)[number]['id'];
type WebState = PressableStateCallbackType & { hovered?: boolean; focused?: boolean };
type Props = {
  page: Page;
  onPage: (page: Page) => void;
  connected: boolean;
  demo: boolean;
  loading: boolean;
  desktop: boolean;
};

export default function PraxisNavigation({ page, onPage, connected, demo, loading, desktop }: Props) {
  const insets = useSafeAreaInsets();
  const status = loading ? 'Cargando' : connected ? 'Conectada' : demo ? 'Demo activa' : 'Sin conectar';
  return (
    <View style={desktop ? styles.header : [styles.dock, { paddingBottom: Math.max(insets.bottom, 8) }]}>
      <View style={desktop ? styles.headerInner : undefined}>
        {desktop && (
          <View style={styles.brand}>
            <BrandMark />
            <T size={24} weight="bold" style={styles.wordmark}>
              Milo
            </T>
          </View>
        )}
        <View accessibilityRole="tablist" accessibilityLabel="Navegación principal" style={styles.track}>
          {pages.map(({ id, label, icon }) => {
            const selected = id === page;
            return (
              <Pressable
                key={id}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                accessibilityLabel={id === 'connection' ? label + ', ' + status : label}
                onPress={() => onPage(id)}
                style={({ pressed, hovered, focused }: WebState) => [
                  styles.tab,
                  desktop ? styles.wideTab : styles.touchTab,
                  selected && styles.active,
                  hovered && !selected && styles.hover,
                  pressed && styles.pressed,
                  focused && focusRing,
                ]}
              >
                <View>
                  <Glyph name={icon} size={desktop ? 18 : 21} color={selected ? C.green : C.muted} />
                  {!desktop && id === 'connection' && !connected && !demo && !loading && <View style={styles.badge} />}
                </View>
                <T size={desktop ? 14 : 11} weight={selected ? 'bold' : 'medium'} color={selected ? C.green : C.muted}>
                  {label}
                </T>
              </Pressable>
            );
          })}
        </View>
        {desktop && (
          <View style={styles.statusSlot}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={'Cuenta belo, ' + status}
              onPress={() => onPage('connection')}
              style={({ pressed, hovered, focused }: WebState) => [
                styles.status,
                hovered && styles.hover,
                pressed && styles.pressed,
                focused && focusRing,
              ]}
            >
              <View style={[styles.dot, { backgroundColor: connected ? C.green : demo ? C.violet : C.faint }]} />
              <T size={13} color={C.muted} accessibilityLiveRegion="polite">
                belo · {status}
              </T>
              <Glyph name="next" size={13} color={C.faint} />
            </Pressable>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { backgroundColor: C.chrome, borderBottomWidth: 1, borderColor: C.line, paddingHorizontal: 36 },
  headerInner: {
    width: '100%',
    maxWidth: 1256,
    alignSelf: 'center',
    minHeight: 76,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 24,
  },
  brand: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 11 },
  wordmark: { letterSpacing: -1 },
  track: {
    flexDirection: 'row',
    alignItems: 'stretch',
    padding: 4,
    gap: 3,
    borderRadius: 19,
    backgroundColor: '#141416',
    borderColor: C.line,
    borderWidth: 1,
  },
  tab: { alignItems: 'center', justifyContent: 'center', borderRadius: 14 },
  wideTab: { minHeight: 44, paddingHorizontal: 18, flexDirection: 'row', gap: 8 },
  touchTab: { flex: 1, minWidth: 0, minHeight: 48, gap: 1 },
  active: { backgroundColor: C.mintSoft },
  hover: { backgroundColor: C.surface },
  pressed: { opacity: 0.74 },
  dock: { backgroundColor: C.paper, paddingHorizontal: 10, paddingTop: 5 },
  statusSlot: { flex: 1, alignItems: 'flex-end' },
  status: {
    minHeight: 44,
    borderRadius: 14,
    paddingHorizontal: 10,
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  badge: { position: 'absolute', top: 0, right: -3, height: 7, width: 7, borderRadius: 4, backgroundColor: C.danger },
  dot: { width: 7, height: 7, borderRadius: 4 },
});
