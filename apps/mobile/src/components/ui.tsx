// 공용 화면 부품. 버튼은 최소 48dp, 글자는 초등학생도 읽기 쉽게.
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { color, radius } from '../lib/theme';

export function Screen({ children, scroll = true, footer }: { children: ReactNode; scroll?: boolean; footer?: ReactNode }) {
  return (
    <SafeAreaView style={s.screen} edges={['bottom']}>
      {scroll ? <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">{children}</ScrollView>
        : <View style={[s.body, { flex: 1 }]}>{children}</View>}
      {footer ? <View style={s.footer}>{footer}</View> : null}
    </SafeAreaView>
  );
}

type BtnProps = { title: string; onPress: () => void; kind?: 'primary' | 'secondary' | 'danger'; disabled?: boolean; style?: ViewStyle };
export function Button({ title, onPress, kind = 'primary', disabled, style }: BtnProps) {
  const bg = kind === 'primary' ? color.green : color.card;
  const fg = kind === 'primary' ? '#fff' : kind === 'danger' ? color.danger : color.text;
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress}
      style={({ pressed }) => [s.btn, { backgroundColor: bg, opacity: disabled ? 0.4 : pressed ? 0.85 : 1,
        borderWidth: kind === 'primary' ? 0 : 1 }, style]}>
      <Text style={[s.btnText, { color: fg }]}>{title}</Text>
    </Pressable>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[s.card, style]}>{children}</View>;
}

export function Title({ children }: { children: ReactNode }) { return <Text style={s.title}>{children}</Text>; }
export function Label({ children }: { children: ReactNode }) { return <Text style={s.label}>{children}</Text>; }
export function Sub({ children }: { children: ReactNode }) { return <Text style={s.sub}>{children}</Text>; }

export function Check({ checked, onToggle, children }: { checked: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked }} onPress={onToggle} style={s.check}>
      <View style={[s.box, checked && { backgroundColor: color.green, borderColor: color.green }]}>
        {checked ? <Text style={{ color: '#fff', fontWeight: '700' }}>✓</Text> : null}
      </View>
      <Text style={s.checkText}>{children}</Text>
    </Pressable>
  );
}

export function Stepper({ value, onChange, min = 0, max = 99, label }: { value: number; onChange: (n: number) => void; min?: number; max?: number; label: string }) {
  return (
    <View style={s.stepper}>
      <Text style={s.stepLabel}>{label}</Text>
      <Pressable accessibilityLabel={`${label} 줄이기`} style={s.stepBtn} onPress={() => onChange(Math.max(min, value - 1))}><Text style={s.stepSign}>−</Text></Pressable>
      <Text style={s.stepValue}>{value}명</Text>
      <Pressable accessibilityLabel={`${label} 늘리기`} style={s.stepBtn} onPress={() => onChange(Math.min(max, value + 1))}><Text style={s.stepSign}>+</Text></Pressable>
    </View>
  );
}

export function Chip({ title, selected, onPress }: { title: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected }}
      style={[s.chip, selected && { backgroundColor: color.green, borderColor: color.green }]}>
      <Text style={[s.chipText, selected && { color: '#fff' }]}>{title}</Text>
    </Pressable>
  );
}

export const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  body: { padding: 20, gap: 16 },
  footer: { padding: 16, paddingTop: 8, gap: 8, backgroundColor: color.bg },
  btn: { minHeight: 56, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, borderColor: color.line },
  btnText: { fontSize: 17, fontWeight: '700' },
  card: { backgroundColor: color.card, borderRadius: radius.md, borderWidth: 1, borderColor: color.lineSoft, padding: 16, gap: 10 },
  title: { fontSize: 22, fontWeight: '700', color: color.text },
  label: { fontSize: 15, fontWeight: '700', color: color.text },
  sub: { fontSize: 14, color: color.sub, lineHeight: 20 },
  check: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  box: { width: 28, height: 28, borderRadius: 6, borderWidth: 2, borderColor: color.line, alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff' },
  checkText: { flex: 1, fontSize: 16, color: color.text, lineHeight: 22 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stepLabel: { flex: 1, fontSize: 16, color: color.text },
  stepBtn: { width: 52, height: 52, borderRadius: 26, borderWidth: 1, borderColor: color.line, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  stepSign: { fontSize: 26, color: color.text },
  stepValue: { width: 56, textAlign: 'center', fontSize: 20, fontWeight: '700', color: color.text },
  chip: { minHeight: 44, paddingHorizontal: 14, borderRadius: 22, borderWidth: 1, borderColor: color.line, backgroundColor: '#fff', justifyContent: 'center' },
  chipText: { fontSize: 15, color: color.text },
});
