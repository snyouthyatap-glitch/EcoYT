// APP-31 그룹 기록. 개인 회원은 내 그룹이 바로, 그룹 입구는 검색해서.
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { GroupPicker } from '../../components/GroupPicker';
import { Card, errText, Label, Screen, Sub } from '../../components/ui';
import { getGroupRecords, type GroupRecords } from '../../lib/api/client';
import { useStore } from '../../lib/store';
import { color } from '../../lib/theme';
import type { Group } from '../../lib/types';

export default function GroupRecordsScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const groups = useStore((s) => s.config?.groups) ?? [];
  const [err, setErr] = useState<string | null>(null);
  const [group, setGroup] = useState<Group | null>(null);
  const [data, setData] = useState<GroupRecords | null>(null);
  const groupId = id ?? group?.id;
  useEffect(() => {
    let alive = true;
    setData(null); setErr(null);
    if (groupId) getGroupRecords(groupId).then((d) => alive && setData(d)).catch((e) => alive && setErr(errText(e)));
    return () => { alive = false; };
  }, [groupId]);

  return (
    <Screen>
      {!id ? <Card><Label>그룹 찾기</Label><GroupPicker groups={groups} value={group} onChange={setGroup} /></Card> : null}
      {data ? (
        <>
          <Card>
            <Text style={st.name}>{data.group.name}</Text>
            <View style={st.row}>
              <Num v={String(data.totals.activity_count)} u="번" /><Num v={String(data.totals.people)} u="명" />
              <Num v={data.totals.items.toLocaleString()} u="개" /><Num v={data.totals.weight_kg.toFixed(1)} u="kg" />
            </View>
            <Sub>줄인 탄소 {data.totals.carbon_kg.toFixed(1)}kg · 센터가 확인한 기록만 세요</Sub>
          </Card>
          {data.subgroups.map((sg) => (
            <Card key={sg.id} style={st.sub}>
              <Text style={st.subName}>{sg.name}</Text>
              <Sub>{sg.activity_count}번 · {sg.people}명 · {sg.items.toLocaleString()}개 · {sg.weight_kg.toFixed(1)}kg</Sub>
            </Card>
          ))}
        </>
      ) : groupId ? <Sub>{err ?? '불러오는 중…'}</Sub> : null}
    </Screen>
  );
}

function Num({ v, u }: { v: string; u: string }) {
  return <Text style={st.num}>{v}<Text style={st.unit}> {u}</Text></Text>;
}

const st = StyleSheet.create({
  name: { fontSize: 20, fontWeight: '800', color: color.green },
  row: { flexDirection: 'row', gap: 16, flexWrap: 'wrap' },
  num: { fontSize: 22, fontWeight: '800', color: color.text, fontVariant: ['tabular-nums'] },
  unit: { fontSize: 13, color: color.sub, fontWeight: '500' },
  sub: { gap: 4 },
  subName: { fontSize: 16, fontWeight: '700', color: color.text },
});
