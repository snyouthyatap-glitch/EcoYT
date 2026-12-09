// APP-07 끝낼 때: 사진 → 무게 → 결과
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Image, StyleSheet, Text, TextInput, View } from 'react-native';
import { CameraCapture } from '../../components/CameraCapture';
import { Button, Card, Label, Screen, Sub } from '../../components/ui';
import { loadPoints } from '../../lib/db';
import { downsample, gapCount, totalDistance } from '../../lib/location/filter';
import { getState, setState, updateSession, useStore } from '../../lib/store';
import { color, radius } from '../../lib/theme';
import { enqueue } from '../../lib/upload';

const GUIDE = {
  bag: '주운 쓰레기 봉투를 찍어 주세요',
  scale: '봉투를 저울에 올리고, 저울 숫자가 보이게 찍어 주세요',
} as const;

export default function Finish() {
  const session = useStore((s) => s.session);
  const config = useStore((s) => s.config);
  const [weight, setWeight] = useState('');
  const [camera, setCamera] = useState(false);
  if (!session || !config) return null;

  const mode = session.photo_guide_mode;
  const needPhoto = session.photos.length === 0;
  const w = Number(weight);
  const weightOk = /^\d{1,2}(\.\d{1,2})?$/.test(weight) && w >= 0.01 && w <= config.rules.weight_max_kg;

  if (camera || (needPhoto && config.rules.photo_required_on_end)) {
    return (
      <View style={{ flex: 1 }}>
        <CameraCapture hint={GUIDE[mode]} onCancel={session.photos.length ? () => setCamera(false) : undefined}
          onShot={(shot) => { updateSession((s) => ({ ...s, photos: [...s.photos, { uri: shot.uri, taken_at: shot.taken_at }] })); setCamera(false); }} />
        {mode === 'scale' ? <View pointerEvents="none" style={st.scaleGuide}><Text style={st.scaleText}>저울 숫자를 이 칸에</Text></View> : null}
      </View>
    );
  }

  const complete = () => {
    const s = getState().session;
    if (!s) return;
    const pts = s.location_denied ? [] : loadPoints(s.client_activity_id);
    const distance = totalDistance(pts);
    const entry = s.entry;
    const payload = {
      client_activity_id: s.client_activity_id,
      activity_type: 'plogging',
      entry: entry.type === 'group'
        ? { type: 'group', group_id: entry.group_id, subgroup_id: entry.subgroup_id, male_count: entry.male, female_count: entry.female }
        : { type: 'personal' },
      started_at: s.started_at,
      ended_at: s.ended_at ?? new Date().toISOString(),
      location_denied: s.location_denied,
      distance_m: distance,
      gps_gap_count: gapCount(pts),
      route: downsample(pts),
      counts: config.categories.map((c) => ({ category_id: c.id, count: s.counts[c.id] ?? 0 })),
      weight_kg: w,
      photo_guide_mode: s.photo_guide_mode,
      consent_version: entry.type === 'group' ? config.consent.group_version : config.consent.version,
    };
    enqueue(s.client_activity_id, {
      auth: entry.type === 'personal',
      photos: s.photos.map((p, i) => ({ local_id: `p${i + 1}`, uri: p.uri, taken_at: p.taken_at, bytes: 0 })),
      payload,
    });
    setState({
      lastResult: { client_activity_id: s.client_activity_id, entry, counts: s.counts, distance_m: distance, weight_kg: w, points: pts },
      session: null, points: [],
    });
    router.replace('/plogging/result');
  };

  return (
    <Screen footer={<Button title="결과 보기" disabled={!weightOk} onPress={complete} />}>
      <Card>
        <Label>찍은 사진</Label>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {session.photos.map((p) => <Image key={p.uri} source={{ uri: p.uri }} style={st.thumb} />)}
        </View>
        {session.photos.length < 3 ? <Button title={session.photos.length ? '한 장 더 찍기' : '사진 찍기'} kind="secondary" onPress={() => setCamera(true)} /> : null}
      </Card>
      <Card>
        <Label>주운 쓰레기 무게</Label>
        <View style={st.weightRow}>
          <TextInput value={weight} onChangeText={(t) => setWeight(t.replace(/[^\d.]/g, ''))} keyboardType="decimal-pad"
            placeholder="0.00" style={st.weight} placeholderTextColor={color.sub} autoFocus={!needPhoto} />
          <Text style={st.kg}>kg</Text>
        </View>
        {weight && !weightOk ? <Sub>0.01 ~ {config.rules.weight_max_kg} 사이, 소수 둘째 자리까지 적어 주세요</Sub> : null}
      </Card>
      <Button title="기록 계속하기" kind="secondary" onPress={() => Alert.alert('끝내기를 취소할까요?', '', [
        { text: '아니요', style: 'cancel' },
        { text: '계속하기', onPress: () => { updateSession((x) => ({ ...x, ended_at: null })); router.replace('/plogging/start'); } },
      ])} />
    </Screen>
  );
}

const st = StyleSheet.create({
  thumb: { width: 96, height: 96, borderRadius: radius.sm, backgroundColor: color.lineSoft },
  weightRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  weight: { flex: 1, minHeight: 64, borderWidth: 1, borderColor: color.line, borderRadius: radius.md, backgroundColor: '#fff', paddingHorizontal: 16, fontSize: 32, fontWeight: '700', color: color.text, textAlign: 'right', fontVariant: ['tabular-nums'] },
  kg: { fontSize: 22, fontWeight: '700', color: color.text },
  scaleGuide: { position: 'absolute', top: '38%', left: '20%', right: '20%', height: 90, borderWidth: 3, borderColor: '#fff', borderRadius: 12, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' },
  scaleText: { color: '#fff', fontSize: 15, fontWeight: '700' },
});
