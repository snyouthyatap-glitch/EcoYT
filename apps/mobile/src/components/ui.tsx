// 공용 화면 부품. 버튼은 최소 48dp, 글자는 초등학생도 읽기 쉽게. 면은 선 대신 그림자.
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { select, tap } from '../lib/haptics';
import { color, radius, shadow, spacing } from '../lib/theme';
import { Press } from './Press';

export function Screen({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  const header = useHeaderHeight();
  return (
    <SafeAreaView style={s.screen} edges={['bottom']}>
      <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={header} style={{ flex: 1 }}>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={s.body} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">{children}</ScrollView>
        {footer ? <View style={s.footer}>{footer}</View> : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** 이름표 + 입력칸 + 잘못 적었을 때 안내 */
export function Field({ label, error, children }: { label: string; error?: string | null; children: ReactNode }) {
  return (
    <View style={{ gap: spacing.sm - 2 }}>
      <Label>{label}</Label>
      {children}
      {error ? <Err>{error}</Err> : null}
    </View>
  );
}
export function Input({ invalid, style, ...rest }: TextInputProps & { invalid?: boolean }) {
  return <TextInput placeholderTextColor={color.sub} {...rest} style={[s.input, invalid && { borderColor: color.danger }, style]} />;
}
export function Password({ value, onChange, kind, label, placeholder, onSubmit }: {
  value: string; onChange: (v: string) => void; kind: 'current' | 'new'; label: string; placeholder?: string; onSubmit?: () => void;
}) {
  const [show, setShow] = useState(false);
  return (
    <View style={s.pw}>
      <Input value={value} onChangeText={onChange} secureTextEntry={!show} maxLength={64} autoCapitalize="none" autoCorrect={false} accessibilityLabel={label}
        placeholder={placeholder} onSubmitEditing={onSubmit} style={{ paddingRight: 76 }}
        textContentType={kind === 'new' ? 'newPassword' : 'password'} autoComplete={kind === 'new' ? 'new-password' : 'current-password'} />
      <Pressable accessibilityRole="button" accessibilityLabel={show ? '비밀번호 가리기' : '비밀번호 보기'} onPress={() => setShow(!show)} style={s.pwBtn}>
        <Text style={s.pwText}>{show ? '가리기' : '보기'}</Text>
      </Pressable>
    </View>
  );
}
export function Err({ children }: { children: ReactNode }) { return <Text accessibilityRole="alert" style={s.err}>{children}</Text>; }
export function Notice({ tone = 'info', children }: { tone?: 'info' | 'warn' | 'ok'; children: ReactNode }) {
  const [bg, fg] = { info: [color.infoBg, color.infoFg], warn: [color.warnBg, color.warnFg], ok: [color.greenSoft, color.greenDark] }[tone];
  return <View style={[s.notice, { backgroundColor: bg }]}><Text style={[s.noticeText, { color: fg }]}>{children}</Text></View>;
}

export const errText = (e: unknown, fallback = '잠시 후 다시 해 주세요') => (e instanceof Error && e.message ? e.message : fallback);

type BtnProps = { title: string; onPress: () => void; kind?: 'primary' | 'secondary' | 'danger'; disabled?: boolean; style?: ViewStyle };
export function Button({ title, onPress, kind = 'primary', disabled, style }: BtnProps) {
  const primary = kind === 'primary';
  const fg = disabled ? color.disabledFg : primary ? '#fff' : kind === 'danger' ? color.danger : color.text;
  return (
    <Press accessibilityRole="button" accessibilityState={{ disabled: !!disabled }} disabled={disabled}
      ripple={primary ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.08)'}
      onPress={() => { if (primary) tap(); onPress(); }}
      style={[s.btn, disabled ? s.btnDisabled : primary ? s.btnPrimary : s.btnSecondary, style]}>
      <Text style={[s.btnText, { color: fg }]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.4}>{title}</Text>
    </Press>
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
    <Press still accessibilityRole="checkbox" accessibilityState={{ checked }} onPress={() => { select(); onToggle(); }} style={s.check}>
      <View style={[s.box, checked && { backgroundColor: color.green, borderColor: color.green }]}>
        {checked ? <Text style={{ color: '#fff', fontWeight: '700' }}>✓</Text> : null}
      </View>
      <Text style={s.checkText}>{children}</Text>
    </Press>
  );
}

export function Stepper({ value, onChange, min = 0, max = 99, label }: { value: number; onChange: (n: number) => void; min?: number; max?: number; label: string }) {
  const set = (n: number) => { if (n !== value) { select(); onChange(n); } };
  return (
    <View style={s.stepper}>
      <Text style={s.stepLabel}>{label}</Text>
      <Press accessibilityRole="button" accessibilityLabel={`${label} 줄이기`} disabled={value <= min} style={[s.stepBtn, value <= min && s.stepBtnOff]}
        onPress={() => set(Math.max(min, value - 1))}><Text style={[s.stepSign, value <= min && s.stepSignOff]}>−</Text></Press>
      <Text style={s.stepValue} accessibilityLiveRegion="polite">{value}명</Text>
      <Press accessibilityRole="button" accessibilityLabel={`${label} 늘리기`} disabled={value >= max} style={[s.stepBtn, value >= max && s.stepBtnOff]}
        onPress={() => set(Math.min(max, value + 1))}><Text style={[s.stepSign, value >= max && s.stepSignOff]}>+</Text></Press>
    </View>
  );
}

export function Chip({ title, selected, onPress }: { title: string; selected: boolean; onPress: () => void }) {
  return (
    <Press onPress={() => { if (!selected) select(); onPress(); }} accessibilityRole="button" accessibilityState={{ selected }}
      style={[s.chip, selected ? s.chipOn : null]}>
      <Text style={[s.chipText, selected && { color: '#fff' }]}>{title}</Text>
    </Press>
  );
}

/** 메뉴 한 줄: 제목·설명·화살표 */
export function MenuRow({ title, sub, onPress, last }: { title: string; sub?: string; onPress: () => void; last?: boolean }) {
  return (
    <Press accessibilityRole="button" onPress={onPress} style={[s.menuRow, !last && s.menuLine]}>
      <View style={{ flex: 1 }}>
        <Text style={s.menuTitle}>{title}</Text>
        {sub ? <Text style={s.sub} numberOfLines={1}>{sub}</Text> : null}
      </View>
      <Text style={s.chev} importantForAccessibility="no">›</Text>
    </Press>
  );
}

export const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  body: { padding: spacing.xl - spacing.xs, gap: spacing.lg },
  footer: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.xl, gap: spacing.sm, backgroundColor: color.bg },
  btn: { minHeight: 56, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.lg },
  btnPrimary: { backgroundColor: color.green, ...shadow.card },
  btnSecondary: { backgroundColor: color.card, borderWidth: 1, borderColor: color.line },
  btnDisabled: { backgroundColor: color.disabledBg },
  btnText: { fontSize: 17, fontWeight: '700' },
  card: { backgroundColor: color.card, borderRadius: radius.lg, padding: spacing.lg, gap: spacing.md - 2, ...shadow.card },
  title: { fontSize: 22, fontWeight: '700', color: color.text, letterSpacing: -0.3 },
  label: { fontSize: 15, fontWeight: '700', color: color.text },
  sub: { fontSize: 14, color: color.sub, lineHeight: 20 },
  check: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 48 },
  box: { width: 28, height: 28, borderRadius: 6, borderWidth: 2, borderColor: color.line, alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff' },
  checkText: { flex: 1, fontSize: 16, color: color.text, lineHeight: 22 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  stepLabel: { flex: 1, fontSize: 16, color: color.text },
  stepBtn: { width: 52, height: 52, borderRadius: 26, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', ...shadow.card },
  stepBtnOff: { backgroundColor: color.disabledBg, elevation: 0, shadowOpacity: 0 },
  stepSign: { fontSize: 26, color: color.text },
  stepSignOff: { color: color.disabledFg },
  stepValue: { width: 56, textAlign: 'center', fontSize: 20, fontWeight: '700', color: color.text, fontVariant: ['tabular-nums'] },
  chip: { minHeight: 44, paddingHorizontal: spacing.lg - 2, borderRadius: 22, backgroundColor: '#fff', justifyContent: 'center', borderWidth: 1, borderColor: color.line },
  chipOn: { backgroundColor: color.green, borderColor: color.green },
  chipText: { fontSize: 15, color: color.text, fontWeight: '600' },
  menuRow: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, backgroundColor: color.card, gap: spacing.sm },
  menuLine: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.line },
  menuTitle: { fontSize: 16, fontWeight: '700', color: color.text },
  input: { minHeight: 52, borderWidth: 1, borderColor: color.line, borderRadius: radius.md, backgroundColor: '#fff', paddingHorizontal: 14, fontSize: 17, color: color.text },
  pw: { justifyContent: 'center' },
  pwBtn: { position: 'absolute', right: 0, height: 52, paddingHorizontal: 16, justifyContent: 'center' },
  pwText: { fontSize: 15, fontWeight: '700', color: color.green },
  err: { fontSize: 14, lineHeight: 20, color: color.danger },
  notice: { borderRadius: radius.md, padding: 14 },
  noticeText: { fontSize: 15, lineHeight: 22 },
  chev: { fontSize: 24, color: color.sub, marginTop: -2 },
});
