import { useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, TextInput, View, useWindowDimensions } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { Button, C, T, focusRing } from '../ui';
import { CAPABILITIES } from '../../shared/belo-consultor.mjs';
import { currencyCode, decimalMinor, displayAmount, fromMinor, summarize } from '../../shared/belo-finance.mjs';
import { codeOf } from './Goals';
import { moneyText } from './MovementViews';
import { statusText } from './components';

const illustrations = {
  agent: require('../../assets/consultor/agent.png'),
  receive: require('../../assets/consultor/receive.png'),
  verify: require('../../assets/consultor/verify.png'),
  review: require('../../assets/consultor/review.png'),
  pay: require('../../assets/consultor/pay.png'),
  repeat: require('../../assets/consultor/repeat.png'),
  swap: require('../../assets/consultor/swap.png'),
  balances: require('../../assets/consultor/balances.png'),
  projects: require('../../assets/consultor/projects.png'),
  split: require('../../assets/consultor/split.png'),
  remittance: require('../../assets/consultor/remittance.png'),
  profiles: require('../../assets/consultor/profiles.png'),
  cash: require('../../assets/consultor/cash.png'),
  pending: require('../../assets/consultor/pending.png'),
  month: require('../../assets/consultor/month.png'),
  goals: require('../../assets/consultor/goals.png'),
  preferences: require('../../assets/consultor/preferences.png'),
  rules: require('../../assets/consultor/rules.png'),
  log: require('../../assets/consultor/log.png'),
  connection: require('../../assets/consultor/connection.png'),
};

const toolGroups = [
  {
    id: 'cobros',
    title: 'Cobros',
    detail: 'Depósitos, cobros y saldos',
    icon: 'receive',
    color: C.green,
    tint: '#233B32',
    tools: ['receive', 'verify', 'split', 'balances'],
  },
  {
    id: 'pagos',
    title: 'Pagos y envíos',
    detail: 'Transferencias, Pix y cambio',
    icon: 'send',
    color: '#BDA7FF',
    tint: '#342A49',
    tools: ['pay', 'repeat', 'swap', 'remittance'],
  },
  {
    id: 'planes',
    title: 'Planes y metas',
    detail: 'Ahorro, proyectos y reservas',
    icon: 'flag',
    color: '#FFCA87',
    tint: '#403329',
    tools: ['goals', 'cash', 'projects', 'profiles'],
  },
  {
    id: 'actividad',
    title: 'Actividad',
    detail: 'Movimientos y pendientes',
    icon: 'activity',
    color: '#94CDFF',
    tint: '#223745',
    tools: ['review', 'pending', 'month', 'log'],
  },
  {
    id: 'ajustes',
    title: 'Ajustes',
    detail: 'Reglas y preferencias',
    icon: 'sliders',
    color: '#F4AACB',
    tint: '#402B36',
    tools: ['rules', 'preferences'],
  },
];
const homeShortcuts = ['receive', 'verify', 'pay', 'review'];
const quickGroup = { id: '', title: 'Atajos', icon: 'bolt', color: C.green, tint: C.mintSoft, tools: homeShortcuts };
const catalogGroups = [quickGroup, ...toolGroups];
const shortcutLabels = { receive: 'Recibir cripto', verify: 'Verificar cobro', pay: 'Pagar', review: 'Movimientos' };
const toolKeywords = {
  receive: 'depósito dirección billetera',
  verify: 'acreditación ingreso',
  review: 'historial comprobantes',
  pay: 'transferencia retiro alias',
  swap: 'conversión cambio',
  goals: 'ahorro',
  cash: 'planificación vencimientos compromisos',
  preferences: 'configuración',
};

const steps = [
  ['eye', 'Consultá', 'Milo lee tus saldos y movimientos de belo.'],
  ['sliders', 'Prepará', 'Cotizá un pago o una conversión y revisá los costos.'],
  ['lock', 'Aprobá en belo', 'Nada sale de tu cuenta sin tu aprobación en belo.'],
];

const currencyNames = {
  BOLt: 'BOB',
  ARGt: 'ARS',
  BRAt: 'BRL',
  MEXt: 'MXN',
  COLt: 'COP',
  PERt: 'PEN',
  CHLt: 'CLP',
};
const flags = {
  ARGt: '🇦🇷',
  BRAt: '🇧🇷',
  MEXt: '🇲🇽',
  COLt: '🇨🇴',
  PERt: '🇵🇪',
  CHLt: '🇨🇱',
  USDC: '$',
  USDT: '$',
};

export const toolTitle = (tool) => (tool === 'agent' ? 'Preguntale al consultor' : CAPABILITIES[tool]?.title);

const paths = {
  back: 'm14 5-7 7 7 7',
  next: 'm9 5 7 7-7 7',
  down: 'm5 9 7 7 7-7',
  trend: 'm3 17 6-6 4 4 7-8m-5 0h5v5',
  eye: 'M2 12s4-6.5 10-6.5S22 12 22 12s-4 6.5-10 6.5S2 12 2 12Z',
  hidden:
    'M3 3l18 18M10.6 5.6c.5-.1.9-.1 1.4-.1 6 0 10 6.5 10 6.5a17 17 0 0 1-3.3 3.7M6.1 7.5A16 16 0 0 0 2 12s4 6.5 10 6.5c1.3 0 2.5-.3 3.6-.8',
  vault: 'M4 10a7 7 0 0 1 7-5h2l3-2v3l2 2h3v5h-2a7 7 0 0 1-2 3v3h-3v-2H9v2H6v-3a6 6 0 0 1-2-6Zm0 0H2V8m8 0h3',
  help: 'M9 9a3 3 0 1 1 4 2.8c-1 .4-1 1-1 2.2m0 3h.01',
  home: 'm3 11 9-8 9 8v9h-6v-6H9v6H3z',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  connection: 'M8 8V3m8 5V3M6 8h12v3a6 6 0 0 1-6 6 6 6 0 0 1-6-6zm6 9v4',
  chat: 'M4 5h16v11H9l-5 4zM8 9.5h8M8 12.5h5',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  book: 'M12 6c-2-2-6-2.5-9-1.5v14c3-1 7-1 9 1 2-2 6-2 9-1v-14C18 3.5 14 4 12 6Zm0 0v13',
  receive: 'M12 3v11m-4-4 4 4 4-4M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5',
  send: 'm3 10 17-7a1 1 0 0 1 1 1l-6 17-4-8-8-3Zm8 3 9-9',
  flag: 'M5 21V4m0 1c5-4 9 3 15-1l-2 5 2 4c-6 4-10-3-15 1',
  activity: 'M4 19h16M6 15V9m6 6V4m6 11v-5',
  sliders: 'M3 7h4m4 0h10M3 17h10m4 0h4M7 4h4v6H7zM13 14h4v6h-4z',
  bolt: 'm13 2-9 12h7l-1 8 10-13h-8l1-7Z',
  search: 'M16 16l5 5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z',
  close: 'm6 6 12 12M18 6 6 18',
  diagonal: 'M6 18 18 6M6 6h12v12',
  milo: 'M3 17V8q0-3 3-1l6 7 6-7q3-2 3 1v9',
};
export function Glyph({ name, size = 20, color = C.ink }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <Path
        d={paths[name]}
        fill="none"
        stroke={color}
        strokeWidth={name === 'milo' ? 3.5 : name === 'back' ? 2.5 : 1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {name === 'eye' && <Circle cx={12} cy={12} r={3} fill="none" stroke={color} strokeWidth={1.65} />}
      {name === 'help' && <Circle cx={12} cy={12} r={10} fill="none" stroke={color} strokeWidth={1.65} />}
    </Svg>
  );
}

export function BrandMark() {
  return (
    <View style={styles.praxisMark} accessible={false}>
      <Glyph name="milo" size={26} color="#FFF" />
    </View>
  );
}

export function ToolArt({ name, size = 44 }) {
  return (
    <Image source={illustrations[name]} style={{ width: size, height: size }} resizeMode="contain" accessible={false} />
  );
}

/** @param {{ title: string, icon?: string | null, onBack?: (() => void) | null, backLabel?: string, disabled?: boolean, desktop?: boolean, eyebrow?: string | null, activity?: string | null }} props */
export function ScreenHeading({
  title,
  icon = null,
  onBack,
  backLabel = 'Volver a Cuenta',
  disabled = false,
  desktop = false,
  eyebrow = null,
  activity = null,
}) {
  return (
    <View style={[styles.heading, desktop && styles.desktopHeading]}>
      {onBack && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={backLabel}
          disabled={disabled}
          onPress={onBack}
          style={({ pressed, hovered, focused }) => [
            styles.iconButton,
            styles.backButton,
            hovered && styles.backHover,
            pressed && styles.pressed,
            focused && focusRing,
          ]}
        >
          <Glyph name="back" size={22} />
        </Pressable>
      )}
      {icon && <ToolArt name={icon} size={desktop ? 46 : 34} />}
      <View style={styles.headingText}>
        {eyebrow ? (
          <T size={12} weight="bold" color={C.green}>
            {eyebrow}
          </T>
        ) : null}
        <T accessibilityRole="header" size={desktop ? 30 : 24} weight="bold">
          {title}
        </T>
      </View>
      <View
        style={[styles.busySlot, desktop && styles.desktopBusySlot]}
        pointerEvents="none"
        accessibilityLiveRegion="polite"
      >
        {activity && (
          <View style={styles.busyPill}>
            <ActivityIndicator size="small" color={C.green} />
            <T size={11} color={C.muted}>
              {activity}
            </T>
          </View>
        )}
      </View>
    </View>
  );
}

function HowItWorks({ desktop }) {
  return (
    <View style={styles.section}>
      <View style={styles.inline}>
        <Glyph name="lock" size={17} color={C.green} />
        <T size={16} weight="bold" accessibilityRole="header">
          Cómo funciona
        </T>
      </View>
      <View style={[styles.steps, desktop && styles.desktopSteps]}>
        {steps.map(([icon, title, text]) => (
          <View key={title} style={[styles.step, desktop && styles.desktopStep]}>
            <View style={styles.stepIcon}>
              <Glyph name={icon} size={20} color={C.green} />
            </View>
            <View style={styles.stepCopy}>
              <T size={14} weight="bold">
                {title}
              </T>
              <T size={13} color={C.muted}>
                {text}
              </T>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

export function ScreenIntro({ title, children, icon }) {
  return (
    <View style={styles.intro}>
      {icon && <Image source={illustrations[icon]} style={styles.introImage} resizeMode="contain" accessible={false} />}
      <View style={styles.introCopy}>
        <T accessibilityRole="header" weight="bold" size={18}>
          {title}
        </T>
        {children ? (
          <T color={C.muted} size={14}>
            {children}
          </T>
        ) : null}
      </View>
    </View>
  );
}

function CurrencyMark({ code, compact }) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.currencyMark, compact && styles.markSmall]}
    >
      {code === 'BOLt' || code === 'BOB' ? (
        <>
          <View style={[styles.flagStripe, { backgroundColor: '#E12639' }]} />
          <View style={[styles.flagStripe, { backgroundColor: '#FCD145' }]} />
          <View style={[styles.flagStripe, { backgroundColor: '#61A24B' }]} />
        </>
      ) : (
        <T weight="bold" size={compact ? 11 : 16} color={C.green}>
          {flags[code] ?? code.charAt(0)}
        </T>
      )}
    </View>
  );
}

function BalanceCard({
  balances,
  vaults,
  loading,
  currency,
  onCurrency,
  hidden,
  onVisibility,
  connected,
  demo,
  total = false,
}) {
  const [selecting, setSelecting] = useState(false);
  if (!loading && !connected && !demo)
    return (
      <View style={[styles.balanceCard, styles.balanceEmpty]}>
        <T color={C.muted}>Saldo disponible</T>
        <T size={15} color={C.faint}>
          Conectá tu cuenta de belo para ver tu saldo acá.
        </T>
      </View>
    );
  const includeVaults = total && vaults !== null;
  const balance = balances.find((item) => currencyCode(codeOf(item)) === currency);
  const available = decimalMinor(balance?.balance ?? balance?.available ?? balance?.amount);
  const reserves = includeVaults ? vaults.filter((vault) => currencyCode(codeOf(vault)) === currency) : [];
  const amounts = reserves.map((vault) => decimalMinor(vault.balance));
  const valid = available !== null && amounts.every((amount) => amount !== null);
  const formatted = valid ? displayAmount(fromMinor(amounts.reduce((sum, amount) => sum + amount, available))) : '—';
  const currencies = [...new Set(balances.map((item) => currencyCode(codeOf(item))).filter(Boolean))];
  return (
    <View style={[styles.balanceCard, !total && styles.featuredBalance]}>
      <View style={styles.horizontal}>
        <View style={styles.inline}>
          {!total && <ToolArt name="balances" size={34} />}
          <T color={C.muted}>{includeVaults && valid ? 'Saldo total' : 'Saldo disponible'}</T>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={'Moneda del saldo: ' + (currencyNames[currency] ?? currency)}
          accessibilityState={{ expanded: selecting, disabled: currencies.length < 2 }}
          disabled={currencies.length < 2}
          onPress={() => setSelecting(!selecting)}
          style={styles.currencyPicker}
        >
          <CurrencyMark code={currency} compact />
          <T size={14} color={C.muted}>
            {currencyNames[currency] ?? currency}
          </T>
          {currencies.length > 1 && <Glyph name="down" size={14} color={C.muted} />}
        </Pressable>
      </View>
      <View style={[styles.horizontal, styles.amountRow]}>
        {loading ? (
          <View style={styles.amount}>
            <ActivityIndicator color={C.green} style={styles.alignStart} />
          </View>
        ) : (
          <T accessibilityLabel={hidden ? 'Saldo oculto' : undefined} weight="bold" size={34} style={styles.amount}>
            {hidden ? '••••' : formatted}
          </T>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={hidden ? 'Mostrar saldo' : 'Ocultar saldo'}
          onPress={onVisibility}
          style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
        >
          <Glyph name={hidden ? 'hidden' : 'eye'} size={23} />
        </Pressable>
      </View>
      {selecting && currencies.length > 1 && (
        <View style={styles.currencyOptions}>
          {currencies.map((code) => (
            <Pressable
              key={code}
              accessibilityRole="button"
              accessibilityState={{ selected: code === currency }}
              style={styles.currencyOption}
              onPress={() => {
                onCurrency(code);
                setSelecting(false);
              }}
            >
              <CurrencyMark code={code} compact />
              <T size={14} color={code === currency ? C.green : C.ink}>
                {currencyNames[code] ?? code}
              </T>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

function BalanceError({ error, onRefresh }) {
  return error ? (
    <View style={styles.inlineError}>
      <T color={C.danger} size={13} accessibilityLiveRegion="polite">
        No pudimos consultar el saldo.
      </T>
      <Button small tone="outline" onPress={onRefresh}>
        Reintentar
      </Button>
    </View>
  ) : null;
}

function ShortcutGrid({ tools, onTool, disabled = false, quick = false }) {
  const { width, fontScale } = useWindowDimensions();
  const stacked = width < 400 || fontScale > 1.3;
  return (
    <View style={styles.tileGrid}>
      {tools.map((tool) => (
        <View key={tool} style={styles.halfCell}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={toolTitle(tool)}
            accessibilityState={{ disabled }}
            disabled={disabled}
            onPress={() => onTool(tool)}
            style={({ pressed, hovered, focused }) => [
              styles.shortcut,
              stacked && styles.stackedShortcut,
              hovered && styles.shortcutHover,
              pressed && styles.pressed,
              focused && focusRing,
              disabled && styles.disabled,
            ]}
          >
            <ToolArt name={tool} size={quick ? 38 : 44} />
            <T size={quick ? 14 : 15} weight="medium" style={stacked ? styles.centerText : styles.headingText}>
              {quick ? shortcutLabels[tool] : toolTitle(tool)}
            </T>
          </Pressable>
        </View>
      ))}
    </View>
  );
}

function CategoryGrid({ onSelect, selected, desktop }) {
  const filtering = selected !== undefined;
  const groups = filtering ? catalogGroups : toolGroups;
  return (
    <View style={styles.tileGrid}>
      {groups.map(({ id, title, detail, icon, color, tint }, index) => {
        const active = selected === id;
        const wide = !desktop && !filtering && index === groups.length - 1;
        return (
          <View
            key={id}
            style={[styles.cell, filtering ? styles.third : desktop ? styles.fifth : styles.half, wide && styles.full]}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={title}
              accessibilityState={filtering ? { selected: active } : undefined}
              aria-pressed={filtering ? active : undefined}
              onPress={() => onSelect(id)}
              style={({ pressed, hovered, focused }) => [
                styles.category,
                filtering && styles.filter,
                wide && styles.wideCategory,
                (active || hovered) && { borderColor: color, backgroundColor: tint },
                pressed && styles.pressed,
                focused && focusRing,
              ]}
            >
              <View style={[styles.categorySymbol, { backgroundColor: tint }, filtering && styles.filterSymbol]}>
                <Glyph name={icon} color={color} size={filtering ? 22 : 25} />
              </View>
              <View style={[styles.categoryCopy, wide && styles.headingText]}>
                <T
                  size={filtering ? 13 : 16}
                  weight="bold"
                  color={active ? color : C.ink}
                  style={filtering && styles.centerText}
                >
                  {title}
                </T>
                {!filtering && (
                  <T size={13} color={C.muted}>
                    {detail}
                  </T>
                )}
              </View>
              {!filtering && (
                <View style={wide ? undefined : styles.cornerArrow}>
                  <Glyph name="next" size={15} color={C.faint} />
                </View>
              )}
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

function ToolGroups({ onTool, disabled, desktop, catalog, onCatalogChange }) {
  const { query, group } = catalog;
  const selected = catalogGroups.find(({ id }) => id === group) ?? quickGroup;
  const words = searchWords(query).split(' ').filter(Boolean);
  const visible = words.length
    ? toolGroups
        .map((section) => ({
          ...section,
          tools: section.tools.filter((id) => {
            const text = searchWords(
              [section.title, toolTitle(id), CAPABILITIES[id].prompt, toolKeywords[id]].join(' '),
            );
            return words.every((word) => text.includes(word));
          }),
        }))
        .filter(({ tools }) => tools.length)
    : [selected];
  return (
    <View style={styles.catalog}>
      <T size={20} weight="bold" accessibilityRole="header">
        Herramientas
      </T>
      <View style={styles.search}>
        <Glyph name="search" size={18} color={C.muted} />
        <TextInput
          accessibilityLabel="Buscar herramienta"
          value={query}
          onChangeText={(value) => onCatalogChange({ ...catalog, query: value })}
          placeholder="Buscar por herramienta o tarea"
          placeholderTextColor={C.faint}
          autoCapitalize="none"
          returnKeyType="search"
          style={styles.searchInput}
        />
        {!!query && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Limpiar búsqueda"
            onPress={() => onCatalogChange({ ...catalog, query: '' })}
            style={({ focused, pressed }) => [styles.iconButton, focused && focusRing, pressed && styles.pressed]}
          >
            <Glyph name="close" size={18} />
          </Pressable>
        )}
      </View>
      {words.length === 0 ? (
        <CategoryGrid
          selected={selected.id}
          onSelect={(id) => onCatalogChange({ group: id, query: '' })}
          desktop={desktop}
        />
      ) : (
        <T size={14} color={C.muted} accessibilityLiveRegion="polite">
          {visible.length
            ? 'Coincidencias: ' + visible.reduce((count, section) => count + section.tools.length, 0)
            : 'Sin coincidencias. Probá con otra palabra.'}
        </T>
      )}
      {visible.map(({ title, tools }) => (
        <View key={title} style={styles.toolSection}>
          <T size={16} weight="bold" accessibilityRole="header">
            {title}
          </T>
          <ShortcutGrid tools={tools} onTool={onTool} disabled={disabled} />
        </View>
      ))}
    </View>
  );
}

function searchWords(value) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function AskCard({ onPress, disabled, expanded }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={expanded ? 'Ocultar consulta' : 'Preguntale al consultor'}
      accessibilityState={expanded == null ? undefined : { expanded }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed, hovered, focused }) => [
        styles.ask,
        hovered && !disabled && styles.askHover,
        pressed && styles.pressed,
        focused && focusRing,
        disabled && styles.disabled,
      ]}
    >
      <Image source={illustrations.agent} style={styles.askImage} resizeMode="contain" accessible={false} />
      <View style={styles.askCopy}>
        <T size={16} weight="bold">
          Preguntale al consultor
        </T>
        <T size={13} color={C.muted}>
          “¿Me llegó un cobro?” · “¿Qué tengo pendiente?”
        </T>
      </View>
      <View style={styles.askArrow}>
        <Glyph name="chat" size={20} color={C.darkInk} />
      </View>
    </Pressable>
  );
}

/** @param {{ status?: import('react').ReactNode, consultation?: import('react').ReactNode, activity?: string | null, desktop?: boolean, [prop: string]: any }} props */
export function ConsultorDashboard({
  account,
  onTool,
  onConnect,
  onDemo,
  onExitDemo,
  busy,
  requested,
  onBack,
  backLabel = 'Volver al consultor',
  desktop = false,
  status = null,
  activity = null,
  consultation = null,
  catalog,
  onCatalogChange,
}) {
  const [asking, setAsking] = useState(false);
  const groups = (
    <ToolGroups onTool={onTool} disabled={busy} desktop={desktop} catalog={catalog} onCatalogChange={onCatalogChange} />
  );
  const { currency, balances, vaults, hidden, loading, connected, demo } = account;
  const balance = balances.find((item) => currencyCode(codeOf(item)) === currency);
  const earned = balance?.earned?.month;
  const gated = !connected && !demo && !!requested;
  const access = !connected && !demo && !loading && (
    <View style={styles.access}>
      {gated && (
        <T size={14} color={C.muted}>
          Conectá tu cuenta o probá con datos de ejemplo para continuar.
        </T>
      )}
      <Button onPress={onConnect}>Conectar mi cuenta de belo</Button>
      <Button tone="outline" onPress={onDemo}>
        Probar con datos de ejemplo
      </Button>
    </View>
  );
  const ask = (
    <>
      <AskCard
        onPress={consultation ? () => setAsking(!asking) : () => onTool('agent')}
        expanded={consultation ? asking : undefined}
        disabled={busy}
      />
      {asking && consultation}
    </>
  );
  const overview = (
    <>
      <BalanceCard {...account} total />
      <BalanceError error={account.error} onRefresh={account.onRefresh} />
      <View style={styles.section}>
        <T size={11} color={C.muted} style={styles.sectionLabel}>
          Disponible
        </T>
        <View style={styles.borderedCard}>
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => onTool('balances')}
            style={({ pressed }) => [styles.yieldRow, pressed && styles.pressed]}
          >
            <View style={styles.inline}>
              <Glyph name="trend" size={15} color={C.green} />
              <T color={C.green} size={14}>
                Rendimientos
              </T>
            </View>
            <View style={styles.inline}>
              <T color={C.green} size={13}>
                {hidden
                  ? '••••'
                  : earned == null
                    ? '—'
                    : displayAmount(earned) + ' ' + (currencyNames[currency] ?? currency)}
              </T>
              <Glyph name="next" color={C.green} size={14} />
            </View>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={'Ingresar dinero'}
            disabled={busy}
            onPress={() => onTool('receive')}
            style={({ pressed }) => [styles.accountRow, pressed && styles.pressed]}
          >
            <View style={styles.inline}>
              <CurrencyMark code={currency} />
              <View style={styles.assetDetails}>
                <T size={14} weight="bold">
                  {currency}
                </T>
                {balance?.yield?.rate && !hidden ? (
                  <T size={12} color={C.green}>
                    {balance.yield.rate}
                  </T>
                ) : null}
              </View>
            </View>
            <View style={styles.inline}>
              <T color={C.green} size={14}>
                Ingresar
              </T>
              <Glyph name="next" color={C.green} size={16} />
            </View>
          </Pressable>
        </View>
      </View>
      <View style={styles.section}>
        <T size={11} color={C.muted} style={styles.sectionLabel}>
          Reservado
        </T>
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => onTool('goals')}
          style={({ pressed }) => [styles.borderedCard, styles.accountRow, pressed && styles.pressed]}
        >
          <View style={styles.inline}>
            <View style={styles.currencyMark}>
              <Glyph name="vault" size={21} />
            </View>
            <T size={16}>Alcancías</T>
          </View>
          <View style={styles.inline}>
            <T color={C.green} size={14}>
              {vaults?.length ? 'Ver alcancías' : 'Ver metas'}
            </T>
            <Glyph name="next" color={C.green} size={16} />
          </View>
        </Pressable>
      </View>
    </>
  );
  const demoBanner = demo && (
    <View style={styles.demoBanner} accessibilityLiveRegion="polite">
      <View style={styles.demoCopy}>
        <T size={14} weight="bold" color={C.violet}>
          Modo demo
        </T>
        <T size={13} color={C.muted}>
          Saldos, movimientos y direcciones ficticias. Nada se envía a belo.
        </T>
      </View>
      <Button small tone="outline" onPress={onExitDemo}>
        Salir
      </Button>
    </View>
  );
  return (
    <View style={styles.screen}>
      <ScreenHeading
        title={gated ? toolTitle(requested) : 'Consultor'}
        icon={gated ? requested : null}
        eyebrow={gated ? 'Consultor' : desktop ? null : 'Milo'}
        onBack={gated ? onBack : null}
        backLabel={backLabel}
        desktop={desktop}
        activity={activity ?? (busy ? 'Cargando…' : null)}
      />
      {!demo && !gated && (
        <T color={C.muted} size={14} style={styles.lede}>
          Consultá tu cuenta y prepará las operaciones que después aprobás en belo.
        </T>
      )}
      {demoBanner}
      {account.notice && (
        <T color={C.danger} size={14} accessibilityLiveRegion="polite">
          {account.notice}
        </T>
      )}
      {status}
      {gated ? (
        access
      ) : desktop ? (
        <View style={styles.columns}>
          <View style={styles.toolsColumn}>{groups}</View>
          <View style={styles.accountColumn}>
            {ask}
            {access}
            {(connected || demo) && overview}
          </View>
        </View>
      ) : (
        <>
          {ask}
          {groups}
          {access}
          {(connected || demo) && overview}
        </>
      )}
    </View>
  );
}

function HistoryStatus({ account }) {
  if (account.movementsLoading)
    return (
      <T size={14} color={C.muted} accessibilityLiveRegion="polite">
        Consultando movimientos…
      </T>
    );
  return (
    <View style={styles.inlineError}>
      <T size={14} color={C.danger} accessibilityLiveRegion="polite">
        No pudimos consultar los movimientos.
      </T>
      <Button small tone="outline" onPress={account.onRefreshMovements}>
        Reintentar
      </Button>
    </View>
  );
}

function RecentActivity({ account, onTool }) {
  const { movements, movementsLoading, movementsError, movementsTruncated, hidden } = account;
  const recent = [...movements].sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0)).slice(0, 3);
  return (
    <View style={styles.section}>
      <View style={styles.horizontal}>
        <T size={16} weight="bold" accessibilityRole="header">
          Últimos movimientos
        </T>
        <Button small tone="ghost" onPress={() => onTool('review')}>
          Ver historial
        </Button>
      </View>
      {movementsLoading || movementsError ? (
        <HistoryStatus account={account} />
      ) : recent.length ? (
        <View style={styles.borderedCard}>
          {recent.map((movement) => {
            const date = new Date(movement.date);
            const amount = hidden
              ? '••••'
              : moneyText(decimalMinor(movement.amount) === null ? null : movement.amount, movement.currency);
            const description = [
              { in: 'Entrada', out: 'Salida', own: 'Entre cuentas', exchange: 'Conversión' }[movement.kind],
              movement.date && Number.isFinite(date.getTime()) && date.toLocaleDateString('es'),
              statusText(movement.status, movement.approval),
            ]
              .filter(Boolean)
              .join(' · ');
            const title = movement.who || 'Movimiento de belo';
            return (
              <Pressable
                key={movement.id}
                accessibilityRole="button"
                accessibilityLabel={['Ver comprobante', title, !hidden && amount, description]
                  .filter(Boolean)
                  .join(', ')}
                onPress={() => onTool('review', movement.id)}
                style={({ pressed, focused }) => [styles.accountRow, pressed && styles.pressed, focused && focusRing]}
              >
                <View style={styles.headingText}>
                  <T size={14} weight="bold" numberOfLines={1}>
                    {title}
                  </T>
                  <T size={12} color={C.muted}>
                    {description}
                  </T>
                </View>
                <View style={[styles.inline, styles.recentAmount]}>
                  <T
                    size={14}
                    color={!hidden && movement.kind === 'in' && movement.status === 'success' ? C.green : C.ink}
                    style={styles.movementNumber}
                  >
                    {amount}
                  </T>
                  <Glyph name="next" size={14} color={C.green} />
                </View>
              </Pressable>
            );
          })}
        </View>
      ) : (
        <T size={14} color={C.muted}>
          Sin movimientos en los últimos 7 días.
        </T>
      )}
      {!movementsLoading && !movementsError && movementsTruncated && (
        <T size={13} color={C.muted}>
          El historial disponible es parcial.
        </T>
      )}
    </View>
  );
}

function selectedAmount(bucket, selected) {
  const parts = Object.entries(bucket).filter(([code]) => currencyCode(code) === selected);
  if (parts.length < 2) return parts[0]?.[1] ?? '0';
  // Totals may be larger than a single API amount. Add aliases at the ledger's full precision.
  return fromMinor(
    parts.reduce((sum, [, value]) => {
      const [whole, fraction = ''] = value.split('.');
      return sum + BigInt(whole + fraction.padEnd(18, '0'));
    }, 0n),
  );
}

function WeeklyActivity({ account, onTool }) {
  const { movements, movementsLoading, movementsError, movementsTruncated, hidden, currency } = account;
  const totals = summarize(movements);
  const figures = [
    ['Entradas', selectedAmount(totals.income, currency)],
    ['Salidas', selectedAmount(totals.sent, currency)],
  ];
  if (Object.keys(totals.fees).some((code) => currencyCode(code) === currency))
    figures.push(['Comisiones informadas', selectedAmount(totals.fees, currency)]);
  return (
    <View style={styles.section}>
      <View style={styles.horizontal}>
        <T size={16} weight="bold" accessibilityRole="header">
          Actividad semanal
        </T>
        <T size={13} color={C.muted}>
          {currencyNames[currency] ?? currency}
        </T>
      </View>
      <View style={[styles.borderedCard, styles.weekCard]}>
        <T size={13} color={C.muted}>
          Últimos 7 días
        </T>
        {movementsLoading || movementsError ? (
          <HistoryStatus account={account} />
        ) : (
          <>
            {figures.map(([label, value]) => (
              <View key={label} style={styles.weekRow}>
                <T size={14} color={C.muted}>
                  {label}
                </T>
                <T
                  size={16}
                  weight="bold"
                  color={label === 'Entradas' && !hidden ? C.green : C.ink}
                  style={styles.movementNumber}
                >
                  {hidden ? '••••' : displayAmount(value)}
                </T>
              </View>
            ))}
            {movementsTruncated && (
              <T size={12} color={C.muted}>
                Historial parcial. Los totales incluyen los movimientos disponibles.
              </T>
            )}
            {!!totals.unknown && (
              <T size={12} color={C.muted}>
                Hay movimientos sin clasificar.
              </T>
            )}
          </>
        )}
        <Button small tone="outline" onPress={() => onTool('review')}>
          Revisar actividad
        </Button>
      </View>
    </View>
  );
}

function SavingsOverview({ account, onTool }) {
  if (!account.vaults?.length) return null;
  return (
    <View style={styles.section}>
      <View style={styles.horizontal}>
        <T size={16} weight="bold" accessibilityRole="header">
          Alcancías
        </T>
        <Button small tone="ghost" onPress={() => onTool('goals')}>
          Ver metas
        </Button>
      </View>
      <View style={styles.borderedCard}>
        {account.vaults.slice(0, 2).map((vault) => (
          <View key={vault.id} style={styles.accountRow}>
            <Glyph name="vault" color={C.green} size={18} />
            <T size={14} style={styles.headingText} numberOfLines={2}>
              {vault.name ?? vault.details?.name ?? 'Alcancía'}
            </T>
            <T size={14} weight="medium" style={[styles.recentAmount, styles.movementNumber]}>
              {account.hidden ? '••••' : moneyText(vault.balance, codeOf(vault))}
            </T>
          </View>
        ))}
      </View>
    </View>
  );
}

export function HomeDashboard({ account, onConsultor, onTool, onConnection, onDemo, desktop = false }) {
  const balances = (
    <>
      <BalanceCard {...account} />
      <BalanceError error={account.error} onRefresh={account.onRefresh} />
    </>
  );
  const linked = account.connected || account.demo;
  const recent = <RecentActivity account={account} onTool={onTool} />;
  const weekly = <WeeklyActivity account={account} onTool={onTool} />;
  const savings = <SavingsOverview account={account} onTool={onTool} />;
  const onboarding = (
    <View style={[styles.welcome, desktop && styles.welcomeDesktop]}>
      <View pointerEvents="none" style={styles.orbitOuter}>
        <View style={styles.orbitInner} />
      </View>
      <View style={styles.welcomeTop}>
        <View style={styles.welcomeCopy}>
          <T size={desktop ? 28 : 22} weight="bold" accessibilityRole="header" style={styles.welcomeTitle}>
            Conectá tu cuenta de belo
          </T>
          <T size={14} color="#D9D0E7">
            Consultá tus saldos, seguí tus cobros y prepará pagos desde Milo.
          </T>
        </View>
        <ToolArt name="connection" size={desktop ? 90 : 66} />
      </View>
      <View style={styles.welcomeActions}>
        <Button small onPress={onConnection}>
          Conectar con belo
        </Button>
        <Button small tone="outline" onPress={onDemo}>
          Probar la demo
        </Button>
      </View>
    </View>
  );
  const accountStatus = account.demo ? (
    <View style={styles.inline}>
      <T size={12} weight="medium" color={C.violet}>
        Cuenta de ejemplo
      </T>
      <Button small tone="outline" onPress={account.onExitDemo}>
        Salir de la demo
      </Button>
    </View>
  ) : account.connected ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Ver conexión con belo"
      onPress={onConnection}
      style={({ pressed, focused }) => [
        styles.iconButton,
        styles.inline,
        pressed && styles.pressed,
        focused && focusRing,
      ]}
    >
      <Glyph name="connection" size={15} color={C.green} />
      <T size={13} color={C.green}>
        belo conectada
      </T>
      <Glyph name="next" size={13} color={C.green} />
    </Pressable>
  ) : null;
  const shortcuts = (
    <View style={styles.quickPanel}>
      <View style={styles.horizontal}>
        <T size={18} weight="bold" accessibilityRole="header">
          Accesos rápidos
        </T>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Explorar las herramientas del consultor"
          onPress={() => onConsultor('')}
          style={({ pressed, focused }) => [
            styles.iconButton,
            styles.inline,
            pressed && styles.pressed,
            focused && focusRing,
          ]}
        >
          <T size={13} color={C.green} weight="bold">
            Explorar
          </T>
          <Glyph name="diagonal" size={15} color={C.green} />
        </Pressable>
      </View>
      <ShortcutGrid tools={homeShortcuts} onTool={onTool} quick />
    </View>
  );
  return (
    <View style={styles.screen}>
      <View style={styles.homeHeader}>
        <View style={styles.inline}>
          {!desktop && <BrandMark />}
          <View>
            {!desktop && (
              <T size={12} color={C.green} weight="bold">
                Milo
              </T>
            )}
            <T size={desktop ? 30 : 24} weight="bold" accessibilityRole="header">
              Cuenta
            </T>
          </View>
        </View>
        {accountStatus}
      </View>
      <View style={[styles.homePanels, desktop && styles.desktopPanels]}>
        <View style={desktop && styles.heroColumn}>
          {linked ? (
            balances
          ) : account.loading ? (
            <View style={styles.inline} accessibilityLiveRegion="polite">
              <ActivityIndicator size="small" color={C.green} />
              <T size={14} color={C.muted}>
                Consultando la conexión…
              </T>
            </View>
          ) : (
            onboarding
          )}
        </View>
        <View style={desktop && styles.quickColumn}>{shortcuts}</View>
      </View>
      <View style={styles.toolSection}>
        <T size={20} weight="bold" accessibilityRole="header">
          Explorar por categoría
        </T>
        <CategoryGrid onSelect={onConsultor} desktop={desktop} />
      </View>
      {linked ? (
        <View style={[styles.homePanels, desktop && styles.desktopPanels]}>
          <View style={desktop && styles.heroColumn}>{recent}</View>
          <View style={[styles.summaryColumn, desktop && styles.quickColumn]}>
            {weekly}
            {savings}
          </View>
        </View>
      ) : (
        <HowItWorks desktop={desktop} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  weekCard: { gap: 12, padding: 16 },
  weekRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' },
  recentAmount: { flexShrink: 1, maxWidth: '46%' },
  movementNumber: { fontVariant: ['tabular-nums'], textAlign: 'right', flexShrink: 1 },
  screen: { gap: 22 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  desktopHeading: { gap: 14 },
  headingText: { flex: 1, minWidth: 0 },
  iconButton: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  backButton: { borderRadius: 22, borderWidth: 1, borderColor: C.line, backgroundColor: C.surface },
  backHover: { borderColor: C.mintLine },
  lede: { marginTop: -12 },
  busySlot: { position: 'absolute', right: 0, top: 0 },
  desktopBusySlot: { bottom: 0, justifyContent: 'center' },
  busyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 16,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.line,
  },
  intro: {
    backgroundColor: C.surface,
    borderRadius: 14,
    padding: 17,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  introCopy: { flex: 1, gap: 6 },
  introImage: { width: 72, height: 72 },
  balanceCard: {
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 14,
    backgroundColor: C.surface,
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  featuredBalance: {
    flexGrow: 1,
    minHeight: 128,
    padding: 20,
    paddingVertical: 16,
    borderRadius: 20,
    borderColor: '#38564B',
    backgroundColor: '#20312B',
    justifyContent: 'space-between',
  },
  horizontal: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  amount: { flex: 1, fontVariant: ['tabular-nums'], letterSpacing: -1 },
  amountRow: { minHeight: 48 },
  alignStart: { alignSelf: 'flex-start' },
  currencyPicker: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6 },
  currencyMark: {
    height: 39,
    width: 39,
    borderRadius: 20,
    backgroundColor: '#30403B',
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
  },
  markSmall: { height: 19, width: 19, borderRadius: 10 },
  flagStripe: { flex: 1, alignSelf: 'stretch' },
  currencyOptions: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: C.line,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    paddingTop: 7,
  },
  currencyOption: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 7, minHeight: 44 },
  section: { gap: 7 },
  sectionLabel: { marginHorizontal: 15, letterSpacing: 3, textTransform: 'uppercase' },
  borderedCard: {
    borderRadius: 13,
    borderWidth: 1,
    borderColor: C.line,
    backgroundColor: C.surface,
    overflow: 'hidden',
  },
  yieldRow: {
    backgroundColor: '#373737',
    minHeight: 44,
    paddingHorizontal: 15,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  accountRow: {
    minHeight: 72,
    paddingHorizontal: 15,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  assetDetails: { gap: 2 },
  access: { gap: 9, backgroundColor: C.surface, borderRadius: 16, padding: 12 },
  catalog: { gap: 16, padding: 16, borderWidth: 1, borderColor: C.line, borderRadius: 22, backgroundColor: C.chrome },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingLeft: 14,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 13,
    backgroundColor: C.paper,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    minHeight: 46,
    color: C.ink,
    paddingVertical: 9,
    paddingRight: 10,
    fontSize: 15,
  },
  tileGrid: { flexDirection: 'row', flexWrap: 'wrap', margin: -4 },
  cell: { minWidth: 0, padding: 4 },
  third: { width: '33.333%' },
  fifth: { width: '20%' },
  half: { width: '50%' },
  full: { width: '100%' },
  halfCell: { minWidth: 0, width: '50%', padding: 4 },
  toolSection: { gap: 12 },
  category: {
    flexGrow: 1,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 18,
    padding: 15,
    gap: 14,
  },
  categorySymbol: { width: 46, height: 46, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  categoryCopy: { gap: 2 },
  cornerArrow: { position: 'absolute', top: 18, right: 12 },
  wideCategory: { flexDirection: 'row', alignItems: 'center' },
  filter: { justifyContent: 'center', alignItems: 'center', padding: 7, gap: 4, borderRadius: 14 },
  filterSymbol: { width: 34, height: 34, borderRadius: 11 },
  centerText: { textAlign: 'center' },
  shortcut: {
    flexGrow: 1,
    minHeight: 64,
    paddingHorizontal: 10,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 14,
    backgroundColor: C.surface,
  },
  shortcutHover: { borderColor: C.mintLine, backgroundColor: '#29332F' },
  stackedShortcut: { flexDirection: 'column', justifyContent: 'center', gap: 4 },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: 20 },
  toolsColumn: { flex: 1.55, minWidth: 0, gap: 16 },
  accountColumn: { flex: 1, minWidth: 0, gap: 14 },
  homePanels: { gap: 14 },
  desktopPanels: { flexDirection: 'row', gap: 16 },
  heroColumn: { flex: 1.2, minWidth: 0 },
  quickColumn: { flex: 1, minWidth: 0 },
  summaryColumn: { gap: 16 },
  quickPanel: {
    flexGrow: 1,
    gap: 6,
    paddingHorizontal: 15,
    paddingBottom: 15,
    paddingTop: 7,
    backgroundColor: C.chrome,
    borderColor: C.line,
    borderWidth: 1,
    borderRadius: 20,
  },
  welcome: {
    flexGrow: 1,
    overflow: 'hidden',
    justifyContent: 'space-between',
    gap: 20,
    padding: 18,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#534269',
    backgroundColor: '#31223F',
  },
  welcomeDesktop: { padding: 24 },
  welcomeTop: { flexDirection: 'row', alignItems: 'center', gap: 16, justifyContent: 'space-between' },
  welcomeCopy: { flex: 1, minWidth: 0, maxWidth: 400, gap: 6 },
  welcomeTitle: { letterSpacing: -0.7 },
  welcomeActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  orbitOuter: {
    position: 'absolute',
    right: -100,
    top: -80,
    width: 290,
    height: 290,
    borderRadius: 145,
    borderWidth: 1,
    borderColor: '#513761',
    backgroundColor: '#382748',
    alignItems: 'center',
    justifyContent: 'center',
  },
  orbitInner: {
    width: 205,
    height: 205,
    borderRadius: 103,
    borderWidth: 1,
    borderColor: '#59406C',
    backgroundColor: '#402D52',
  },
  disabled: { opacity: 0.5 },
  ask: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 14,
    paddingRight: 16,
    borderRadius: 18,
    backgroundColor: '#221B33',
    borderWidth: 1,
    borderColor: '#3E2F66',
  },
  askHover: { borderColor: C.violet },
  askImage: { width: 56, height: 56 },
  askCopy: { flex: 1, minWidth: 0, gap: 3 },
  askArrow: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: C.mint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  demoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    paddingLeft: 16,
    borderRadius: 14,
    backgroundColor: '#221B33',
    borderWidth: 1,
    borderColor: '#3E2F66',
  },
  demoCopy: { flex: 1, minWidth: 0, gap: 2 },
  balanceEmpty: { paddingVertical: 16, gap: 6 },
  steps: { gap: 8 },
  desktopSteps: { flexDirection: 'row' },
  step: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'flex-start',
    padding: 14,
    borderRadius: 14,
    backgroundColor: C.surface,
  },
  desktopStep: { flex: 1 },
  stepIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: C.mintSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepCopy: { flex: 1, minWidth: 0, gap: 2 },
  homeHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  praxisMark: {
    width: 38,
    height: 38,
    borderRadius: 13,
    backgroundColor: C.brand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  help: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: C.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineError: { gap: 5, alignItems: 'flex-start' },
  pressed: { opacity: 0.66 },
});
