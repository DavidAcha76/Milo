import { Pressable, StyleSheet, View, type PressableStateCallbackType } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Glyph } from './belo/PraxisDashboard';
import { C, T, focusRing } from './ui';

const pages = [
  { id: 'home', label: 'Cuenta', icon: 'home' },
  { id: 'consultor', label: 'Consultor', icon: 'grid' },
  { id: 'connection', label: 'Conexión', icon: 'connection' },
  { id: 'guide', label: 'Guía', icon: 'help' },
] as const;

export type Page = (typeof pages)[number]['id'];
type WebState = PressableStateCallbackType & { hovered?: boolean; focused?: boolean };

type Props = {
  page: Page;
  onPage: (page: Page) => void;
  connected: boolean;
  demo: boolean;
  loading: boolean;
};

function statusLabel({ loading, connected, demo }: Pick<Props, 'loading' | 'connected' | 'demo'>) {
  return loading ? 'Cargando' : connected ? 'Conectada' : demo ? 'Demo activa' : 'Sin conectar';
}

export function PraxisTabBar({ page, onPage, connected, demo }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel="Navegación principal"
      style={[styles.tabBar, { paddingBottom: Math.max(insets.bottom, 6) }]}
    >
      {pages.map(({ id, label, icon }) => {
        const selected = id === page;
        const flagged = id === 'connection' && !connected && !demo;
        return (
          <Pressable
            key={id}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={flagged ? label + ', cuenta sin conectar' : label}
            onPress={() => onPage(id)}
            style={({ pressed, focused }: WebState) => [
              styles.bottomTab,
              pressed && styles.pressed,
              focused && focusRing,
            ]}
          >
            <View style={[styles.bottomIcon, selected && styles.bottomIconSelected]}>
              <Glyph name={icon} size={21} color={selected ? C.green : C.muted} />
              {flagged && <View style={styles.badge} />}
            </View>
            <T size={11} color={selected ? C.green : C.muted} weight={selected ? 'bold' : 'regular'}>
              {label}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function PraxisNavigation({ page, onPage, connected, demo, loading }: Props) {
  return (
    <View style={styles.sidebar}>
      <View style={styles.brand}>
        <View style={styles.mark} accessible={false}>
          <T weight="bold" size={21}>
            P
          </T>
        </View>
        <T weight="bold" size={23}>
          Praxis
        </T>
      </View>
      <View accessibilityRole="tablist" accessibilityLabel="Navegación principal" style={styles.nav}>
        {pages.map(({ id, label, icon }) => {
          const selected = id === page;
          return (
            <Pressable
              key={id}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              onPress={() => onPage(id)}
              style={({ pressed, hovered, focused }: WebState) => [
                styles.tab,
                hovered && !selected && styles.hovered,
                pressed && styles.pressed,
                selected && styles.selected,
                focused && focusRing,
              ]}
            >
              <Glyph name={icon} color={selected ? C.green : C.muted} />
              <T color={selected ? C.green : C.ink} weight={selected ? 'bold' : 'regular'} size={14}>
                {label}
              </T>
            </Pressable>
          );
        })}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={'Cuenta belo, ' + statusLabel({ loading, connected, demo })}
        onPress={() => onPage('connection')}
        style={({ pressed, hovered, focused }: WebState) => [
          styles.status,
          hovered && styles.statusHover,
          pressed && styles.pressed,
          focused && focusRing,
        ]}
      >
        <View style={[styles.dot, (connected || demo) && styles.dotActive]} />
        <View style={styles.statusText}>
          <T weight="bold" size={13}>
            Cuenta belo
          </T>
          <T color={C.muted} size={12} accessibilityLiveRegion="polite">
            {statusLabel({ loading, connected, demo })}
          </T>
        </View>
        {!connected && !demo && !loading && (
          <T size={12} weight="bold" color={C.green}>
            Conectar
          </T>
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  sidebar: { width: 218, padding: 16, gap: 30, backgroundColor: C.chrome, borderRightWidth: 1, borderColor: C.line },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 6, marginTop: 10 },
  mark: {
    width: 39,
    height: 39,
    borderRadius: 13,
    backgroundColor: C.brand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nav: { gap: 5, flex: 1 },
  tab: { minHeight: 46, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 11 },
  hovered: { backgroundColor: C.surface },
  pressed: { opacity: 0.72 },
  selected: { backgroundColor: C.mintSoft },
  status: {
    flexDirection: 'row',
    gap: 9,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 12,
    padding: 11,
  },
  statusHover: { borderColor: C.mintLine },
  statusText: { flex: 1, gap: 2 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: C.faint },
  dotActive: { backgroundColor: C.green },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: C.chrome,
    borderTopWidth: 1,
    borderColor: C.line,
    paddingTop: 6,
    paddingHorizontal: 6,
  },
  bottomTab: { flex: 1, minHeight: 54, alignItems: 'center', justifyContent: 'center', gap: 2, borderRadius: 12 },
  bottomIcon: { width: 52, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  bottomIconSelected: { backgroundColor: C.mintSoft },
  badge: {
    position: 'absolute',
    top: 4,
    right: 12,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: C.danger,
    borderWidth: 1.5,
    borderColor: C.chrome,
  },
});
