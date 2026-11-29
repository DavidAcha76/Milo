import { Platform, Pressable, StyleSheet, Text } from 'react-native';

export const C = {
  ink: '#F5F5F5',
  muted: '#C0C0C0',
  faint: '#A3A3A3',
  surface: '#242424',
  line: '#383838',
  paper: '#161616',
  mint: '#35E7B4',
  soft: '#303030',
  danger: '#FFAAA0',
  green: '#64E9BC',
  track: '#383838',
  darkInk: '#123027',
  violet: '#B09AFF',
  brand: '#5817D5',
  brandSoft: '#6128D1',
  chrome: '#1C1C1C',
  mintSoft: '#243731',
  mintLine: '#498575',
};

export const row = { flexDirection: 'row', alignItems: 'center' };

/** @type {import('react-native').ViewStyle} */
export const focusRing =
  Platform.OS === 'web' ? { outlineColor: C.green, outlineStyle: 'solid', outlineWidth: 2, outlineOffset: 2 } : {};

const styles = StyleSheet.create({
  card: { padding: 18, borderWidth: 1, borderColor: C.line, borderRadius: 20, backgroundColor: C.surface },
  input: {
    color: C.ink,
    backgroundColor: C.paper,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    minHeight: 44,
    fontSize: 15,
  },
  button: {
    minHeight: 50,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 13,
    paddingHorizontal: 15,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  small: { minHeight: 44, paddingHorizontal: 11 },
  primary: { backgroundColor: C.mint },
  secondary: { backgroundColor: C.brandSoft },
  outline: { backgroundColor: C.surface, borderColor: C.line },
  light: { backgroundColor: C.soft },
  ghost: { backgroundColor: 'transparent' },
  primaryHover: { backgroundColor: '#5BEDC3' },
  secondaryHover: { backgroundColor: '#7038DF' },
  outlineHover: { borderColor: C.mintLine, backgroundColor: '#2A3430' },
  lightHover: { backgroundColor: '#3A3A3A' },
  ghostHover: { backgroundColor: C.surface },
  pressed: { opacity: 0.75, transform: [{ scale: 0.99 }] },
  inactive: { opacity: 0.5 },
});

export const card = styles.card;
export const inputStyle = styles.input;

/** @param {import('react-native').TextProps & {size?: number, color?: string, weight?: string}} props */
export function T({ children, size = 15, color = C.ink, weight = 'regular', style, ...props }) {
  return (
    <Text
      {...props}
      style={[
        {
          color,
          fontSize: size,
          lineHeight: Math.ceil(size * 1.4),
          fontWeight: weight === 'bold' ? '800' : weight === 'medium' ? '600' : '400',
        },
        style,
      ]}
    >
      {children}
    </Text>
  );
}

/** @param {{ children: import('react').ReactNode, onPress: () => void, tone?: string, small?: boolean, disabled?: boolean, selected?: boolean, expanded?: boolean, accessibilityLabel?: string, ref?: import('react').Ref<import('react-native').View> }} props */
export function Button({
  children,
  tone = 'primary',
  small = false,
  onPress,
  disabled = false,
  selected,
  expanded,
  accessibilityLabel,
  ref,
}) {
  return (
    <Pressable
      ref={ref}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled, selected, expanded }}
      aria-expanded={expanded}
      aria-pressed={selected}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed, hovered, focused }) => [
        styles.button,
        styles[tone],
        small && styles.small,
        hovered && !disabled && styles[tone + 'Hover'],
        focused && focusRing,
        pressed && !disabled && styles.pressed,
        disabled && styles.inactive,
      ]}
    >
      <T
        size={small ? 13 : 15}
        weight="bold"
        color={tone === 'primary' ? C.darkInk : C.ink}
        style={{ textAlign: 'center' }}
      >
        {children}
      </T>
    </Pressable>
  );
}
