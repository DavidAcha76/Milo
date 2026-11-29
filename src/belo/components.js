import { useMemo } from 'react';
import { View, TextInput, Platform, Share } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { toQR } from 'toqr';
import { Button, C, T, card, inputStyle, row } from '../ui';

export const line = { ...row, gap: 8, flexWrap: 'wrap' };
export function Panel({ title, hint, children }) {
  return (
    <View style={[card, { gap: 13 }]}>
      {title ? (
        <T size={20} weight="bold" accessibilityRole="header">
          {title}
        </T>
      ) : null}
      {hint ? <Note>{hint}</Note> : null}
      {children}
    </View>
  );
}
export function Note({ children }) {
  return (
    <T color={C.muted} size={14}>
      {children}
    </T>
  );
}
export function Entry({
  label,
  value,
  onChange,
  onSubmit,
  keyboardType,
  placeholder,
  multiline = false,
  editable = true,
}) {
  return (
    <View style={{ gap: 5 }}>
      <T size={14} weight="bold">
        {label}
      </T>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChange}
        onSubmitEditing={multiline ? undefined : onSubmit}
        returnKeyType={onSubmit && !multiline ? 'search' : undefined}
        keyboardType={keyboardType}
        placeholder={placeholder}
        placeholderTextColor={C.faint}
        autoCapitalize="none"
        editable={editable}
        multiline={multiline}
        style={[inputStyle, multiline && { minHeight: 88, textAlignVertical: 'top' }, !editable && { opacity: 0.7 }]}
      />
    </View>
  );
}
export function Choices({ items, value, onChange }) {
  return (
    <View style={line}>
      {items.map(([id, name]) => (
        <Button
          key={id}
          small
          selected={value === undefined ? undefined : value === id}
          tone={value === id ? 'primary' : 'outline'}
          onPress={() => onChange(id)}
        >
          {name}
        </Button>
      ))}
    </View>
  );
}
export function QR({ payload, title }) {
  const { path, size } = useMemo(() => {
    const matrix = toQR(payload);
    const width = Math.sqrt(matrix.length);
    const path = [...matrix]
      .flatMap((cell, i) => (cell ? ['M' + ((i % width) + 4) + ' ' + (Math.floor(i / width) + 4) + 'h1v1h-1z'] : []))
      .join('');
    return { path, size: width + 8 };
  }, [payload]);
  return (
    <View
      accessibilityLabel={title}
      style={{ alignSelf: 'flex-start', backgroundColor: 'white', borderRadius: 16, padding: 6 }}
    >
      <Svg width={210} height={210} viewBox={'0 0 ' + size + ' ' + size}>
        <Path d={path} fill="#191622" />
      </Svg>
    </View>
  );
}
export async function shareText(text) {
  if (Platform.OS !== 'web') return Share.share({ message: text });
  if (navigator.share) return navigator.share({ text });
  if (navigator.clipboard) return navigator.clipboard.writeText(text);
  throw new Error('Seleccioná y copiá el texto que aparece en la ficha.');
}
export function displayAsset(currency) {
  return currency === 'ARGt' ? 'ARS' : currency || '';
}
const statuses = {
  success: 'Liquidado',
  failed: 'Fallido',
  pending: 'En proceso',
  awaiting_approval: 'Esperando aprobación',
  rejected: 'Rechazado',
  expired: 'Vencido',
  approved: 'Aprobado',
};
export function statusText(value, approval) {
  const key = ['expired', 'rejected'].includes(approval?.status) ? approval.status : value;
  return statuses[key] ?? 'Estado por verificar';
}
