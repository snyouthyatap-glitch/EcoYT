// APP-08 결과: 거리·개수·무게·줄인 탄소·쉬운 비유, 인증 카드 저장 (시연: 결과 화면 그대로 이미지로)
import { Asset, requestPermissionsAsync } from 'expo-media-library';
import { router } from 'expo-router';
import { shareAsync } from 'expo-sharing';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { Alert, Image, Modal, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { captureRef } from 'react-native-view-shot';
import { TrailMap } from '../../components/TrailMap';
import { Button, Screen } from '../../components/ui';
import { comparisonText, formatKm, ploggingCarbonKg } from '../../lib/carbon';
import { outboxAll } from '../../lib/db';
import { useStore } from '../../lib/store';
import { color, radius } from '../../lib/theme';

export default function Result() {
  const r = useStore((s) => s.lastResult);
  const config = useStore((s) => s.config);
  const member = useStore((s) => s.member);
  const card = useRef<ComponentRef<typeof View>>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const insets = useSafeAreaInsets();
  const [sent, setSent] = useState(false);

  useEffect(() => {
    const t = setInterval(() => {
      const row = outboxAll().find((o) => o.activity_id === r?.client_activity_id);
      setSent(row?.status === 'done');
    }, 1000);
    return () => clearInterval(t);
  }, [r?.client_activity_id]);

  if (!r || !config) return null;
  const total = Object.values(r.counts).reduce((a, b) => a + b, 0);
  const carbon = ploggingCarbonKg(r.counts, r.distance_m, config.carbon);
  const compare = comparisonText(carbon, config.comparison);
  const who = r.entry.type === 'group' ? `${r.entry.group_name} ${r.entry.subgroup_name ?? ''}` : member?.nickname ?? '';
  const byCat = [...config.categories].sort((a, b) => a.sort_order - b.sort_order).filter((c) => (r.counts[c.id] ?? 0) > 0);

  const saveCard = async () => {
    try {
      const uri = await captureRef(card, { format: 'png', quality: 1 });
      const perm = await requestPermissionsAsync(true);
      if (perm.granted) await Asset.create(uri);
      setSaved(uri);
    } catch (e) {
      Alert.alert('저장하지 못했어요', e instanceof Error ? e.message : '');
    }
  };

  return (
    <Screen footer={<>
      <Button title="인증 카드 저장" onPress={saveCard} />
      <Button title="처음으로" kind="secondary" onPress={() => router.replace(r.entry.type === 'group' ? '/' : '/personal')} />
    </>}>
      <View ref={card} collapsable={false} style={st.card}>
        <Text style={st.brand}>지구롭게</Text>
        <Text style={st.who}>{who.trim()} · {new Date().toLocaleDateString('ko-KR')}</Text>
        {r.points.length > 1 ? <View style={st.map}><TrailMap points={r.points} interactive={false} /></View> : null}
        <View style={st.grid}>
          <Stat label="걸은 거리" value={formatKm(r.distance_m)} unit="km" />
          <Stat label="주운 쓰레기" value={String(total)} unit="개" />
          <Stat label="무게" value={r.weight_kg.toFixed(2)} unit="kg" />
          <Stat label="줄인 탄소" value={carbon.toFixed(2)} unit="kg" />
        </View>
        {byCat.length ? <Text style={st.cats}>{byCat.map((c) => `${c.name} ${r.counts[c.id]}`).join(' · ')}</Text> : null}
        {compare ? <Text style={st.compare}>{compare} 지구를 지켰어요</Text> : null}
      </View>
      <Text style={st.status}>{sent ? '센터로 보냈어요' : '인터넷이 연결되면 자동으로 보낼게요'}</Text>
      <Modal visible={saved !== null} animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={() => setSaved(null)}>
        <View style={[st.modal, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}>
          <Text style={st.modalTitle}>사진첩에 저장했어요</Text>
          {saved ? <Image source={{ uri: saved }} style={st.preview} resizeMode="contain" /> : null}
          <Button title="공유하기" onPress={() => saved && shareAsync(saved)} />
          <Button title="닫기" kind="secondary" onPress={() => setSaved(null)} />
        </View>
      </Modal>
    </Screen>
  );
}

function Stat({ label, value, unit }: { label: string; value: string; unit: string }) {
  return (
    <View style={st.stat}>
      <Text style={st.statLabel}>{label}</Text>
      <Text style={st.statValue}>{value}<Text style={st.statUnit}> {unit}</Text></Text>
    </View>
  );
}

const st = StyleSheet.create({
  card: { backgroundColor: color.card, borderRadius: radius.lg, padding: 20, gap: 12 },
  brand: { fontSize: 18, fontWeight: '800', color: color.green },
  who: { fontSize: 14, color: color.sub },
  map: { height: 180, borderRadius: radius.md, overflow: 'hidden' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  stat: { width: '47%', backgroundColor: color.bg, borderRadius: radius.md, padding: 12 },
  statLabel: { fontSize: 13, color: color.sub },
  statValue: { fontSize: 26, fontWeight: '800', color: color.text, fontVariant: ['tabular-nums'] },
  statUnit: { fontSize: 14, fontWeight: '500', color: color.sub },
  cats: { fontSize: 14, color: color.text },
  compare: { fontSize: 16, fontWeight: '700', color: color.green, lineHeight: 22 },
  status: { fontSize: 13, color: color.sub, textAlign: 'center' },
  modal: { flex: 1, paddingHorizontal: 20, gap: 12, backgroundColor: color.bg },
  modalTitle: { fontSize: 20, fontWeight: '700', color: color.text },
  preview: { flex: 1, borderRadius: radius.md },
});
