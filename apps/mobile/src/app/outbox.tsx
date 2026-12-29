// 아직 센터로 보내지 못한 기록: 다시 보내기·버리기
import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { usePending } from '../components/Pending';
import { Button, Card, Err, Notice, Screen, Sub } from '../components/ui';
import { color } from '../lib/theme';
import { bodyOf, discard, retry, type OutboxRow } from '../lib/upload';

const kindText = (r: OutboxRow) => {
  const p = bodyOf(r).payload as { activity_type?: string; entry?: { type?: string } };
  return `${p.entry?.type === 'group' ? '그룹 ' : ''}${p.activity_type === 'zero_recipe' ? '제로 레시피' : '플로깅'}`;
};

export default function OutboxScreen() {
  const rows = usePending();
  const [busy, setBusy] = useState<string | null>(null);
  const drop = (id: string) => Alert.alert('이 기록을 버릴까요?', '버리면 센터로 보내지 않고 사진도 지워요. 되돌릴 수 없어요.', [
    { text: '취소', style: 'cancel' }, { text: '버리기', style: 'destructive', onPress: () => discard(id) },
  ]);
  return (
    <Screen>
      <Sub>인터넷이 연결되면 센터로 보내요. 앱을 닫으면 멈췄다가, 다시 열 때 이어서 보내요.</Sub>
      {rows.length === 0 ? <Notice tone="ok">모든 기록을 센터로 보냈어요.</Notice> : null}
      {rows.map((r) => (
        <Card key={r.activity_id}>
          <View style={st.row}>
            <Text style={st.title}>{kindText(r)}</Text>
            <Sub>{new Date(r.created_at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</Sub>
          </View>
          {r.status === 'failed' ? <Err>보내지 못했어요: {r.last_error ?? ''}</Err>
            : <Sub>{r.status === 'sending' ? '보내는 중…' : r.last_error ? `다시 보낼게요 (${r.last_error})` : '보낼 차례를 기다려요'}</Sub>}
          <View style={st.row}>
            <Button title={busy === r.activity_id ? '보내는 중…' : '지금 보내기'} kind="secondary" style={{ flex: 1 }} disabled={busy === r.activity_id}
              onPress={() => { setBusy(r.activity_id); void retry(r.activity_id).catch(() => {}).then(() => setBusy(null)); }} />
            <Button title="버리기" kind="danger" style={{ flex: 1 }} onPress={() => drop(r.activity_id)} />
          </View>
        </Card>
      ))}
    </Screen>
  );
}
const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { fontSize: 17, fontWeight: '700', color: color.text },
});
