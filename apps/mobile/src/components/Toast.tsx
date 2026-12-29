// 화면 아래에 잠깐 떴다 사라지는 알림
import { useEffect, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

let show: ((t: string) => void) | null = null;
export function toast(t: string) { show?.(t); AccessibilityInfo.announceForAccessibility(t); }

export function Toaster() {
  const [t, setT] = useState<{ text: string } | null>(null);
  const { bottom } = useSafeAreaInsets();
  useEffect(() => { show = (text) => setT({ text }); return () => { show = null; }; }, []);
  useEffect(() => { if (!t) return; const id = setTimeout(() => setT(null), 2600); return () => clearTimeout(id); }, [t]);
  if (!t) return null;
  return <View pointerEvents="none" style={[st.wrap, { bottom: bottom + 96 }]}><Text style={st.text}>{t.text}</Text></View>;
}

const st = StyleSheet.create({
  wrap: { position: 'absolute', left: 24, right: 24, alignItems: 'center' },
  text: { backgroundColor: 'rgba(27,38,32,0.94)', color: '#fff', fontSize: 15, lineHeight: 21, paddingHorizontal: 18, paddingVertical: 12, borderRadius: 14, overflow: 'hidden', textAlign: 'center' },
});
