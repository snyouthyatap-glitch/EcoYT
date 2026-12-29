// APP-20 제로 레시피: 항목 고르기 → 인증 방법 안내(문구+예시 사진) → 카메라 → 소감 → 기록
import { randomUUID } from 'expo-crypto';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { CameraCapture, type Shot } from '../../components/CameraCapture';
import { ConfigGate } from '../../components/ConfigGate';
import { MemberOnly } from '../../components/MemberOnly';
import { Button, Card, Input, Label, Screen, Sub } from '../../components/ui';
import { deletePhoto, photoUri } from '../../lib/photos';
import { color, radius } from '../../lib/theme';
import type { AppConfig, Member, ZeroItem } from '../../lib/types';
import { enqueue } from '../../lib/upload';

export default function ZeroScreen() {
  return <MemberOnly>{(m) => <ConfigGate>{(c) => <ZeroRecipe config={c} member={m} />}</ConfigGate>}</MemberOnly>;
}

function ZeroRecipe({ config, member }: { config: AppConfig; member: Member }) {
  const [item, setItem] = useState<ZeroItem | null>(null);
  const [guide, setGuide] = useState(false);
  const [camera, setCamera] = useState(false);
  const [shot, setShot] = useState<Shot | null>(null);
  const [note, setNote] = useState('');
  const [done, setDone] = useState<number | null>(null);
  const { items, mission } = config.zero_recipe;
  const bonus = (it: ZeroItem) => (mission && mission.item_id === it.id ? mission.bonus_points : 0);

  if (camera && item) {
    return (
      <>
        <Stack.Screen options={{ headerShown: false }} />
        <CameraCapture hint={item.guide_text} onCancel={() => setCamera(false)} onShot={(s) => { if (shot) deletePhoto(shot.id); setShot(s); setCamera(false); }} />
      </>
    );
  }

  if (done !== null && item) {
    return (
      <Screen footer={<Button title="처음으로" onPress={() => router.dismissTo('/personal')} />}>
        <Card>
          <Text style={st.doneTitle}>기록했어요!</Text>
          <Sub>{item.name} · 센터가 확인하면 {done}점이 더해져요</Sub>
          <Sub>줄인 탄소 {(config.carbon.zero_recipe[item.id] ?? 0).toFixed(3)} kg</Sub>
        </Card>
      </Screen>
    );
  }

  const submit = () => {
    if (!item || !shot) return;
    const id = randomUUID();
    const now = new Date().toISOString();
    enqueue(id, {
      auth: true, member_id: member.member_id,
      photos: [{ local_id: 'p1', photo_id: shot.id, taken_at: shot.taken_at }],
      payload: { client_activity_id: id, activity_type: 'zero_recipe', entry: { type: 'personal' }, zero_recipe_item_id: item.id,
        note: note.trim() || null, started_at: now, ended_at: now, consent_version: config.consent.version },
    });
    setDone(item.points + bonus(item));
  };

  return (
    <>
    <Stack.Screen options={{ headerShown: true }} />
    <Screen footer={<Button title="기록하기" disabled={!item || !shot} onPress={submit} />}>
      {mission ? <View style={st.mission}><Text style={st.missionText}>이달의 미션 · {mission.title} (+{mission.bonus_points}점)</Text></View> : null}
      <Card>
        <Label>어떤 실천을 했나요?</Label>
        <View style={st.items}>
          {items.map((it) => (
            <Pressable key={it.id} accessibilityRole="button" accessibilityState={{ selected: item?.id === it.id }}
              onPress={() => { if (item?.id === it.id) return; setItem(it); if (shot) { deletePhoto(shot.id); setShot(null); } }}
              style={[st.item, item?.id === it.id && { borderColor: color.green, backgroundColor: color.greenSoft }]}>
              <Text style={st.itemName}>{it.name}</Text>
              <Text style={st.itemPts}>{it.points}점{bonus(it) ? ` +${bonus(it)}` : ''}</Text>
            </Pressable>
          ))}
        </View>
        {items.length === 0 ? <Sub>지금은 실천 항목이 없어요.</Sub> : null}
      </Card>
      {item ? (
        <Card>
          <Label>인증 사진</Label>
          {shot ? <Image source={{ uri: photoUri(shot.id) }} accessibilityLabel="찍은 사진" style={st.photo} /> : null}
          <Button title={shot ? '다시 찍기' : '사진 찍기'} kind={shot ? 'secondary' : 'primary'} onPress={() => setGuide(true)} />
        </Card>
      ) : null}
      {item ? (
        <Card>
          <Label>소감 한 줄 (선택)</Label>
          <Input value={note} onChangeText={setNote} maxLength={50} placeholder="예: 버스 타고 등교!" accessibilityLabel="소감 한 줄" />
        </Card>
      ) : null}
      <Modal visible={guide} transparent animationType="fade" onRequestClose={() => setGuide(false)}>
        <View style={st.backdrop}>
          <View style={st.sheet}>
            <Text style={st.sheetTitle}>이렇게 찍어 주세요</Text>
            <Text style={st.sheetText}>{item?.guide_text}</Text>
            {item?.example_photo_url ? <Image source={{ uri: item.example_photo_url }} style={st.photo} />
              : null}
            <Button title="카메라 열기" onPress={() => { setGuide(false); setCamera(true); }} />
            <Button title="닫기" kind="secondary" onPress={() => setGuide(false)} />
          </View>
        </View>
      </Modal>
    </Screen>
    </>
  );
}

const st = StyleSheet.create({
  mission: { backgroundColor: color.green, borderRadius: radius.md, padding: 14 },
  missionText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  items: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  item: { flexGrow: 1, flexBasis: '30%', minHeight: 88, borderRadius: radius.md, borderWidth: 2, borderColor: color.line, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', gap: 4 },
  itemName: { fontSize: 17, fontWeight: '700', color: color.text },
  itemPts: { fontSize: 14, color: color.green, fontWeight: '700' },
  photo: { width: '100%', aspectRatio: 4 / 3, borderRadius: radius.md },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: color.bg, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, gap: 12 },
  sheetTitle: { fontSize: 20, fontWeight: '700', color: color.text },
  sheetText: { fontSize: 16, color: color.text, lineHeight: 22 },
  doneTitle: { fontSize: 24, fontWeight: '800', color: color.green },
});
