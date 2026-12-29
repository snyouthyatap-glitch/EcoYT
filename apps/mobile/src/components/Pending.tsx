// 아직 센터로 보내지 못한 기록 안내
import { router } from 'expo-router';
import { StyleSheet, Text } from 'react-native';
import { useStore } from '../lib/store';
import { color, radius, spacing } from '../lib/theme';
import { pendingRows, useOutboxVersion } from '../lib/upload';
import { Press } from './Press';

export function usePending() {
  useOutboxVersion();
  useStore((s) => s.member?.member_id);
  return pendingRows();
}

export function PendingBanner() {
  const rows = usePending();
  if (!rows.length) return null;
  const failed = rows.some((r) => r.status === 'failed');
  return (
    <Press accessibilityRole="button" onPress={() => router.push('/outbox')} style={[st.box, { backgroundColor: failed ? color.warnBg : color.infoBg }]}>
      <Text style={[st.text, { color: failed ? color.warnFg : color.infoFg }]}>{failed ? `보내지 못한 기록 ${rows.length}건이 있어요` : `보낼 기록 ${rows.length}건이 기다리고 있어요`}</Text>
      <Text style={[st.chev, { color: failed ? color.warnFg : color.infoFg }]}>›</Text>
    </Press>
  );
}
const st = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center', borderRadius: radius.md, paddingHorizontal: spacing.lg, minHeight: 48 },
  text: { flex: 1, fontSize: 15 },
  chev: { fontSize: 22 },
});
