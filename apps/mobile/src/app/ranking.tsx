// APP-32 순위 (#96~#101). 플로깅: 무게→개수→횟수 / 제로 레시피: 점수
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Card, Chip, Err, errText, Screen, Sub } from '../components/ui';
import { getRanking, type Ranking, type RankingKind, type RankingPeriod, type RankingScope } from '../lib/api/client';
import { color, radius, shadow } from '../lib/theme';
import { select } from '../lib/haptics';

export default function RankingScreen() {
  const [kind, setKind] = useState<RankingKind>('plogging');
  const [scope, setScope] = useState<RankingScope>('group');
  const [period, setPeriod] = useState<RankingPeriod>('month');
  const [parent, setParent] = useState<{ id: string; label: string } | null>(null);
  const [data, setData] = useState<Ranking | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setData(null); setErr(null);
    getRanking(kind, parent ? 'subgroup' : scope, period, parent?.id).then((d) => alive && setData(d)).catch((e) => alive && setErr(errText(e)));
    return () => { alive = false; };
  }, [kind, scope, period, parent]);

  const t = data?.totals;
  return (
    <Screen>
      <View style={st.tabs}>
        {(['plogging', 'zero_recipe'] as const).map((k) => (
          <Pressable key={k} accessibilityRole="tab" accessibilityState={{ selected: kind === k }} onPress={() => { if (kind !== k) select(); setKind(k); setParent(null); }} style={[st.tab, kind === k && st.tabOn]}>
            <Text style={[st.tabText, kind === k && { color: color.green }]}>{k === 'plogging' ? '플로깅' : '제로 레시피'}</Text>
          </Pressable>
        ))}
      </View>
      {t ? (
        <Card style={{ backgroundColor: color.green, borderColor: color.green }}>
          <Text style={st.totalTitle}>다 함께 이룬 숫자</Text>
          <Text style={st.total}>{kind === 'plogging'
            ? `${(t.items ?? 0).toLocaleString()}개 · ${(t.weight_kg ?? 0).toFixed(1)}kg · 탄소 ${t.carbon_kg.toFixed(1)}kg`
            : `실천 ${(t.practice_count ?? 0).toLocaleString()}번 · 탄소 ${t.carbon_kg.toFixed(1)}kg`}</Text>
        </Card>
      ) : null}
      <View style={st.row}>
        {(['month', 'year', 'all'] as const).map((p) => <Chip key={p} title={{ month: '이번 달', year: '올해', all: '전체' }[p]} selected={period === p} onPress={() => setPeriod(p)} />)}
      </View>
      {!parent ? (
        <View style={st.row}>
          <Chip title="그룹" selected={scope === 'group'} onPress={() => setScope('group')} />
          <Chip title="개인" selected={scope === 'member'} onPress={() => setScope('member')} />
        </View>
      ) : (
        <Pressable hitSlop={8} accessibilityRole="button" onPress={() => setParent(null)}><Text style={st.back}>‹ 그룹 순위로 · {parent.label} 반·팀 순위</Text></Pressable>
      )}
      {err ? <Err>{err}</Err> : !data ? <Sub>불러오는 중…</Sub> : data.rows.length === 0 ? <Sub>아직 기록이 없어요.</Sub> : null}
      {data?.rows.map((r) => (
        <Pressable key={r.id} disabled={scope !== 'group' || !!parent || kind !== 'plogging'}
          onPress={() => setParent({ id: r.id, label: r.label })}>
          <Card style={st.item}>
            <Text style={[st.rank, r.rank <= 3 && { color: color.green }]}>{r.rank}</Text>
            <View style={{ flex: 1 }}>
              <Text style={st.label}>{r.label}</Text>
              <Sub>{kind === 'plogging' ? `${(r.items ?? 0).toLocaleString()}개 · ${r.activity_count ?? 0}번` : `실천 ${r.practice_count ?? 0}번`}</Sub>
            </View>
            <Text style={st.value}>{kind === 'plogging' ? `${(r.weight_kg ?? 0).toFixed(2)}kg` : `${r.points ?? 0}점`}</Text>
          </Card>
        </Pressable>
      ))}
      {scope === 'group' && !parent && kind === 'plogging' ? <Sub>그룹을 누르면 반·팀끼리 순위를 볼 수 있어요</Sub> : null}
    </Screen>
  );
}

const st = StyleSheet.create({
  tabs: { flexDirection: 'row', backgroundColor: '#E6EBE6', borderRadius: radius.md, padding: 4 },
  tab: { flex: 1, minHeight: 44, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  tabOn: { backgroundColor: color.card, ...shadow.card },
  tabText: { fontSize: 16, fontWeight: '700', color: color.text },
  totalTitle: { color: '#D7EBDD', fontSize: 13 },
  total: { color: '#fff', fontSize: 18, fontWeight: '800', fontVariant: ['tabular-nums'] },
  row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  back: { fontSize: 15, color: color.green, fontWeight: '700', paddingVertical: 8 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rank: { width: 28, fontSize: 20, fontWeight: '800', color: color.sub, textAlign: 'center', fontVariant: ['tabular-nums'] },
  label: { fontSize: 16, fontWeight: '700', color: color.text },
  value: { fontSize: 17, fontWeight: '800', color: color.text, fontVariant: ['tabular-nums'] },
});
