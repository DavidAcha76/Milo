import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

export const C = {
  ink:'#192325', muted:'#4E5C55', faint:'#65746B', forest:'#132B28',
  surface:'#FFFFFF', line:'#D9DED4', paper:'#F5F5EE', mint:'#DEF5AA',
  soft:'#E9EEE4', danger:'#923D32', green:'#3B622B', track:'#E9EEE4',
};

export const row = { flexDirection:'row', alignItems:'center' };

const styles = StyleSheet.create({
  card: { padding:18, borderWidth:1, borderColor:C.line, borderRadius:20, backgroundColor:C.surface },
  input: { color:C.ink, backgroundColor:C.paper, borderWidth:1, borderColor:C.line,
    borderRadius:12, paddingHorizontal:12, paddingVertical:9, minHeight:44, fontSize:15 },
  button: { minHeight:50, justifyContent:'center', alignItems:'center', borderRadius:13,
    paddingHorizontal:15, paddingVertical:9, borderWidth:1, borderColor:'transparent' },
  small: { minHeight:44, paddingHorizontal:11 },
  primary: { backgroundColor:C.mint },
  outline: { backgroundColor:C.surface, borderColor:C.line },
  light: { backgroundColor:C.soft },
  ghost: { backgroundColor:'transparent' },
  inactive: { opacity:0.6 },
});

export const card = styles.card;
export const inputStyle = styles.input;

export function T({ children, size = 15, color = C.ink, weight = 'regular', style, ...props }) {
  return <Text {...props} style={[{ color, fontSize:size, lineHeight:Math.ceil(size * 1.4),
    fontWeight:weight === 'bold' ? '800' : '400' },style]}>{children}</Text>;
}

export function Button({ children, tone = 'primary', small = false, onPress, disabled, selected }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled:!!disabled, ...(selected === undefined ? {} : {selected}) }}
    disabled={disabled} onPress={onPress}
    style={({pressed}) => [styles.button, styles[tone], small && styles.small,
      (pressed || disabled) && styles.inactive]}>
    <T size={small ? 13 : 15} weight="bold" style={{ textAlign:'center' }}>{children}</T>
  </Pressable>;
}

export function WorkspaceIntro({ title, children }) {
  return <View style={{ backgroundColor:C.forest, borderRadius:27, padding:25, gap:9 }}>
    <T size={31} weight="bold" color="#FCFFF7" accessibilityRole="header">{title}</T>
    {children ? <T color="#CBDBCF">{children}</T> : null}
  </View>;
}
