// APP-08 결과: 거리·개수·무게·줄인 탄소·쉬운 비유, 인증 카드 저장 (결과 카드를 그대로 이미지로)
import { Asset, requestPermissionsAsync } from 'expo-media-library';
import { Redirect, router, useFocusEffect } from 'expo-router';
import { shareAsync } from 'expo-sharing';
import { type ComponentRef, useCallback, useRef, useState } from 'react';
import { BackHandler, Image, Modal, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { captureRef } from 'react-native-view-shot';
import { RouteMap } from '../../components/RouteMap';
import { toast } from '../../components/Toast';
import { Button, Screen } from '../../components/ui';
import { comparisonText, formatKm, ploggingCarbonKg } from '../../lib/carbon';
import { outboxGet } from '../../lib/db';
import { useStore } from '../../lib/store';
import { color, radius } from '../../lib/theme';
import { useOutboxVersion } from '../../lib/upload';

export default function Result() {
  const r = useStore((s) => s.lastResult);
  const config = useStore((s) => s.config);
  const member = useStore((s) => s.member);
  const card = useRef<ComponentRef<typeof View>>(null);
  const [saved, setSaved] = useState<{ uri: string; inAlbum: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const insets = useSafeAreaInsets();
  const mapReady = useRef(false);
  const onReady = useCallback(() => { mapReady.current = true; }, []);
  useOutboxVersion();

  const personal = r?.entry.type === 'personal' && !!member;
  const home = useCallback(() => router.dismissTo(personal ? '/personal' : '/'), [personal]);
  useFocusEffect(useCallback(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { home(); return true; });
    return () => sub.remove();
  }, [home]));

  if (!r || !config) return <Redirect href="/" />;
  const row = outboxGet(r.client_activity_id);
  const status = !row || row.status === 'done' ? '센터로 보냈어요'
    : row.status === 'failed' ? `보내지 못했어요: ${row.last_error ?? ''}`
    : row.status === 'sending' ? '보내는 중…' : '인터넷이 연결되면 자동으로 보낼게요';
  const total = Object.values(r.counts).reduce((a, b) => a + b, 0);
  const carbon = ploggingCarbonKg(r.counts, r.distance_m, config.carbon);
  const compare = comparisonText(carbon, config.comparison);
  const who = r.entry.type === 'group' ? `${r.entry.group_name} ${r.entry.subgroup_name ?? ''}` : member?.nickname ?? '';
  const byCat = [...config.categories].sort((a, b) => a.sort_order - b.sort_order).filter((c) => (r.counts[c.id] ?? 0) > 0);

  const saveCard = async () => {
    setBusy(true);
    try {
      // 지도를 아직 받는 중이면 조금 기다린다 (인터넷이 없으면 경로만 있는 카드로)
      for (let i = 0; i < 20 && r.points.length > 1 && !mapReady.current; i++) await new Promise((ok) => setTimeout(ok, 200));
      const uri = await captureRef(card, { format: 'png', quality: 1 });
      let inAlbum = false;
      try {
        if ((await requestPermissionsAsync(true)).granted) { await Asset.create(uri); inAlbum = true; }
      } catch { /* 사진첩에 못 넣어도 공유는 할 수 있다 */ }
      setSaved({ uri, inAlbum });
    } catch {
      toast('카드를 만들지 못했어요. 다시 해 주세요');
    } finally { setBusy(false); }
  };

  return (
    <Screen footer={<>
      <Button title={busy ? '만드는 중…' : '인증 카드 저장·공유'} disabled={busy} onPress={() => void saveCard()} />
      <Button title="처음으로" kind="secondary" onPress={home} />
    </>}>
      <View ref={card} collapsable={false} style={st.card}>
        <Text style={st.brand}>지구롭게</Text>
        <Text style={st.who}>{who.trim()} · {new Date(r.finished_at).toLocaleDateString('ko-KR')}</Text>
        {r.points.length > 1 ? <View style={st.map}><RouteMap points={r.points} onReady={onReady} /></View> : null}
        <View style={st.grid}>
          <Stat label="걸은 거리" value={formatKm(r.distance_m)} unit="km" />
          <Stat label="주운 쓰레기" value={String(total)} unit="개" />
          <Stat label="무게" value={r.weight_kg.toFixed(2)} unit="kg" />
          <Stat label="줄인 탄소" value={carbon.toFixed(2)} unit="kg" />
        </View>
        {byCat.length ? <Text style={st.cats}>{byCat.map((c) => `${c.name} ${r.counts[c.id]}`).join(' · ')}</Text> : null}
        {compare ? <Text style={st.compare}>{compare} 지구를 지켰어요</Text> : null}
      </View>
      <Text style={[st.status, row?.status === 'failed' && { color: color.danger }]} accessibilityLiveRegion="polite">{status}</Text>
      <Modal visible={saved !== null} animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={() => setSaved(null)}>
        <View style={[st.modal, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}>
          <Text style={st.modalTitle}>{saved?.inAlbum ? '사진첩에 저장했어요' : '인증 카드를 만들었어요'}</Text>
          {saved ? <Image source={{ uri: saved.uri }} accessibilityLabel="인증 카드" style={st.preview} resizeMode="contain" /> : null}
          <Button title="공유하기" onPress={() => { if (saved) void shareAsync(saved.uri, { mimeType: 'image/png', dialogTitle: '인증 카드 공유' }).catch(() => {}); }} />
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
