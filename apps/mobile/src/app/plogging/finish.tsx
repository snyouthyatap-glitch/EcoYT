// APP-07 끝낼 때: 사진 → 무게 → 결과
import { Redirect, router, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Alert, BackHandler, Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { CameraCapture } from '../../components/CameraCapture';
import { Button, Card, Err, Label, Notice, Screen } from '../../components/ui';
import { loadPoints } from '../../lib/db';
import { deletePhoto, photoUri } from '../../lib/photos';
import { downsample, gapCount, totalDistance } from '../../lib/location/filter';
import { findGuide, getState, setState, updateSession, useStore } from '../../lib/store';
import { color, radius } from '../../lib/theme';
import { enqueue } from '../../lib/upload';

export default function Finish() {
  const session = useStore((s) => s.session);
  const config = useStore((s) => s.config);
  const [weight, setWeight] = useState('');
  const [camera, setCamera] = useState(false);
  const leaving = useRef(false); // 결과로 넘어가는 중에는 '기록 없음' 이동을 막는다
  useFocusEffect(useCallback(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => true); // 저장하기 전에 뒤로 나가지 않게
    return () => sub.remove();
  }, []));
  if (!session) return leaving.current ? null : <Redirect href="/" />;
  if (!session.ended_at) return leaving.current ? null : <Redirect href="/plogging/run" />;
  if (!config) return null;

  const guide = findGuide(config, session.photo_guide_mode);
  const needPhoto = config.rules.photo_required_on_end && session.photos.length === 0;
  const w = Number(weight);
  const weightOk = /^\d{1,2}(\.\d{1,2})?$/.test(weight) && w >= 0.01 && w <= config.rules.weight_max_kg;

  if (camera) {
    return (
      <>
        <Stack.Screen options={{ headerShown: false }} />
        <CameraCapture hint={guide.camera_text} box={guide.box_text} onCancel={() => setCamera(false)}
          onShot={(shot) => { updateSession((s) => ({ ...s, photos: [...s.photos, shot] })); setCamera(false); }} />
      </>
    );
  }
  const removePhoto = (id: string) => { deletePhoto(id); updateSession((s) => ({ ...s, photos: s.photos.filter((p) => p.id !== id) })); };

  const complete = () => {
    const s = getState().session;
    if (!s?.ended_at || leaving.current) return;
    // 끝낸 시각 뒤의 점은 뺀다 (최대 시간에서 끊었을 때)
    const endMs = new Date(s.ended_at).getTime();
    const pts = s.location_denied ? [] : loadPoints(s.client_activity_id).filter((p) => p[2] * 1000 <= endMs);
    const distance = totalDistance(pts);
    const entry = s.entry;
    const payload = {
      client_activity_id: s.client_activity_id,
      activity_type: 'plogging',
      entry: entry.type === 'group'
        ? { type: 'group', group_id: entry.group_id, subgroup_id: entry.subgroup_id, male_count: entry.male, female_count: entry.female }
        : { type: 'personal' },
      started_at: s.started_at,
      ended_at: s.ended_at,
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
      member_id: entry.type === 'personal' ? getState().member?.member_id ?? null : null,
      photos: s.photos.map((p, i) => ({ local_id: `p${i + 1}`, photo_id: p.id, taken_at: p.taken_at })),
      payload,
    });
    leaving.current = true;
    setState({
      lastResult: { client_activity_id: s.client_activity_id, entry, counts: s.counts, distance_m: distance, weight_kg: w, points: downsample(pts, 800), finished_at: new Date().toISOString() },
      session: null, points: [],
    });
    router.replace('/plogging/result');
  };

  return (<>
    {/* 카메라에서 숨긴 제목줄을 되돌린다 */}
    <Stack.Screen options={{ headerShown: true }} />
    <Screen footer={needPhoto ? <Button title="사진 찍기" onPress={() => setCamera(true)} /> : <Button title="결과 보기" disabled={!weightOk} onPress={complete} />}>
      <Card>
        <Label>{needPhoto ? '먼저 사진을 찍어 주세요' : '찍은 사진'}</Label>
        {needPhoto ? <Notice>{guide.camera_text}</Notice> : null}
        {session.photos.length ? (
          <View style={{ flexDirection: 'row', gap: 12 }}>
            {session.photos.map((p, i) => (
              <View key={p.id}>
                <Image source={{ uri: photoUri(p.id) }} accessibilityLabel={`찍은 사진 ${i + 1}`} style={st.thumb} />
                <Pressable accessibilityRole="button" accessibilityLabel={`사진 ${i + 1} 지우기`} hitSlop={10} onPress={() => removePhoto(p.id)} style={st.remove}><Text style={st.removeText}>×</Text></Pressable>
              </View>
            ))}
          </View>
        ) : null}
        {!needPhoto && session.photos.length < 3 ? <Button title={session.photos.length ? '한 장 더 찍기' : '사진 찍기'} kind="secondary" onPress={() => setCamera(true)} /> : null}
      </Card>
      {!needPhoto ? (
        <Card>
          <Label>주운 쓰레기 무게</Label>
          <View style={st.weightRow}>
            <TextInput value={weight} onChangeText={(t) => setWeight(t.replace(',', '.').replace(/[^\d.]/g, ''))} keyboardType="decimal-pad"
              placeholder="0.00" style={st.weight} placeholderTextColor={color.disabledFg} accessibilityLabel="무게, 킬로그램" maxLength={5} />
            <Text style={st.kg}>kg</Text>
          </View>
          {weight && !weightOk ? <Err>0.01 ~ {config.rules.weight_max_kg} 사이, 소수 둘째 자리까지 적어 주세요</Err> : null}
        </Card>
      ) : null}
      <Button title="기록 계속하기" kind="secondary" onPress={() => Alert.alert('끝내기를 취소할까요?', '다시 기록 화면으로 돌아가요.', [
        { text: '아니요', style: 'cancel' },
        { text: '계속 기록하기', onPress: () => { leaving.current = true; updateSession((x) => ({ ...x, ended_at: null })); router.replace('/plogging/run'); } },
      ])} />
    </Screen>
  </>);
}

const st = StyleSheet.create({
  thumb: { width: 96, height: 96, borderRadius: radius.sm, backgroundColor: color.lineSoft },
  weightRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  weight: { flex: 1, minWidth: 0, minHeight: 64, borderWidth: 1, borderColor: color.line, borderRadius: radius.md, backgroundColor: '#fff', paddingHorizontal: 16, fontSize: 32, fontWeight: '700', color: color.text, textAlign: 'right', fontVariant: ['tabular-nums'] },
  kg: { fontSize: 22, fontWeight: '700', color: color.text },
  remove: { position: 'absolute', top: -10, right: -10, width: 30, height: 30, borderRadius: 15, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', elevation: 3, shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 4, shadowOffset: { width: 0, height: 1 } },
  removeText: { fontSize: 18, lineHeight: 22, color: color.text },
});
