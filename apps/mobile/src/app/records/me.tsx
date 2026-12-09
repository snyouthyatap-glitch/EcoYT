// APP-30 내 기록
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Card, Label, Screen, Sub } from '../../components/ui';
import { getMyRecords, type MyRecords } from '../../lib/api/client';
import { formatKm } from '../../lib/carbon';
import { color } from '../../lib/theme';

const STATUS: Record<string, [string, string, string]> = {
  pending: ['확인 중', color.warnBg, color.warnFg],
  instructor_approved: ['확인 중', color.warnBg, color.warnFg],
  approved: ['반영됨', color.greenSoft, color.green],
  rejected: ['반려', '#F6E1DF', color.danger],
};

export default function MyRecordsScreen() {
  const [data, setData] = useState<MyRecords | null>(null);
  useEffect(() => { getMyRecords().then(setData).catch(() => {}); }, []);
  if (!data) return <Screen><Sub>불러오는 중…</Sub></Screen>;
  const p = data.totals.plogging, z = data.totals.zero_recipe;
  return (
    <Screen>
      <Card>
        <Label>플로깅</Label>
        <View style={st.row}><Num v={String(p.count)} u="번" /><Num v={formatKm(p.distance_m)} u="km" /><Num v={String(p.items)} u="개" /></View>
        <View style={st.row}><Num v={p.weight_kg.toFixed(2)} u="kg" /><Num v={p.carbon_kg.toFixed(2)} u="kg 탄소" /></View>
      </Card>
      <Card>
        <Label>제로 레시피</Label>
        <View style={st.row}><Num v={String(z.count)} u="번" /><Num v={String(z.points)} u="점" /><Num v={z.carbon_kg.toFixed(2)} u="kg 탄소" /></View>
      </Card>
      <Label>최근 활동</Label>
      {data.items.map((it) => {
        const [t, bg, fg] = STATUS[it.status] ?? STATUS.pending;
        return (
          <Card key={it.activity_id} style={st.item}>
            <View style={{ flex: 1 }}>
              <Text style={st.itemTitle}>{it.type === 'plogging' ? `플로깅 · ${it.items}개 · ${it.weight_kg?.toFixed(2)}kg` : `${it.item_name} · ${it.points}점`}</Text>
              <Sub>{it.date}</Sub>
            </View>
            <Text style={[st.badge, { backgroundColor: bg, color: fg }]}>{t}</Text>
          </Card>
        );
      })}
    </Screen>
  );
}

function Num({ v, u }: { v: string; u: string }) {
  return <Text style={st.num}>{v}<Text style={st.unit}> {u}</Text></Text>;
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', gap: 16, flexWrap: 'wrap' },
  num: { fontSize: 22, fontWeight: '800', color: color.text, fontVariant: ['tabular-nums'] },
  unit: { fontSize: 13, color: color.sub, fontWeight: '500' },
  item: { flexDirection: 'row', alignItems: 'center' },
  itemTitle: { fontSize: 16, color: color.text, fontWeight: '600' },
  badge: { fontSize: 12, fontWeight: '700', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, overflow: 'hidden' },
});
