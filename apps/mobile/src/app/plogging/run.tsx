// APP-06 플로깅 중: 지도(약 45%) + 쓰레기 버튼(약 40%) + [수정][끝내기]
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Alert, BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TrailMap } from '../../components/TrailMap';
import { loadPoints } from '../../lib/db';
import { formatKm } from '../../lib/carbon';
import { stopTracking } from '../../lib/location/task';
import { buttonHeight, layoutGrid } from '../../lib/plogging/grid';
import { getState, setState, updateSession, useStore } from '../../lib/store';
import { color, radius, shadow } from '../../lib/theme';
import { select, tap } from '../../lib/haptics';
import { Press } from '../../components/Press';

const GAP = 8;

export default function Run() {
  const session = useStore((s) => s.session);
  const points = useStore((s) => s.points);
  const config = useStore((s) => s.config);
  const member = useStore((s) => s.member);
  const [edit, setEdit] = useState(false);
  const [areaH, setAreaH] = useState(0);

  // 앱이 다시 켜졌으면 폰 DB에서 위치 점을 불러온다
  useEffect(() => {
    const s = getState().session;
    if (s && getState().points.length === 0) setState({ points: loadPoints(s.client_activity_id) });
  }, []);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => true); // 뒤로가기로 기록이 사라지지 않게
    return () => sub.remove();
  }, []);

  const cats = useMemo(() => [...(config?.categories ?? [])].sort((a, b) => a.sort_order - b.sort_order), [config]);
  const rows = useMemo(() => layoutGrid(cats), [cats]);
  if (!session || !config) return null;

  const counts = session.counts;
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const h = buttonHeight(areaH, rows.length, GAP);
  const name = (id: string) => cats.find((c) => c.id === id)?.name ?? '';
  const bump = (id: string, d: number) =>
    updateSession((s) => ({ ...s, counts: { ...s.counts, [id]: Math.max(0, (s.counts[id] ?? 0) + d) } }));

  const who = session.entry.type === 'group'
    ? `${session.entry.subgroup_name ?? session.entry.group_name} · 남${session.entry.male} 여${session.entry.female}`
    : member?.nickname ?? '';

  const finish = () => Alert.alert('정말 끝낼까요?', '끝내면 사진을 찍고 무게를 적어요.', [
    { text: '계속하기', style: 'cancel' },
    { text: '끝내기', onPress: async () => {
      await stopTracking().catch(() => {});
      updateSession((s) => ({ ...s, ended_at: new Date().toISOString() }));
      router.replace('/plogging/finish');
    } },
  ]);

  return (
    <SafeAreaView style={st.screen}>
      <View style={st.top}>
        <Text style={st.who} numberOfLines={1}>{who}</Text>
        <View style={st.stats}>
          <Text style={st.big}>{formatKm(session.distance_m)}<Text style={st.unit}> km</Text></Text>
          <Text style={st.big}>{total}<Text style={st.unit}> 개</Text></Text>
        </View>
      </View>
      <View style={{ flex: 45 }}>
        <TrailMap points={points} />
        {session.location_denied ? <View style={st.banner}><Text style={st.bannerText}>위치 없이 기록 중이에요</Text></View> : null}
      </View>
      <View style={{ flex: 40, padding: 12, paddingBottom: 0 }} onLayout={(e) => setAreaH(e.nativeEvent.layout.height - 12)}>
        <View style={{ gap: GAP }}>
          {rows.map((row, i) => (
            <View key={i} style={{ flexDirection: 'row', gap: GAP }}>
              {row.map((cell) => (
                <Press key={cell.id} disabled={edit} onPress={() => { select(); bump(cell.id, 1); }} ripple="rgba(31,107,69,0.14)"
                  accessibilityRole="button" accessibilityLabel={`${name(cell.id)} ${counts[cell.id] ?? 0}개, 누르면 하나 더하기`}
                  style={[st.cat, { height: h, flex: 1 }]}>
                  {edit ? (
                    <View style={st.editRow}>
                      <Pressable style={st.pm} hitSlop={4} onPress={() => { select(); bump(cell.id, -1); }} accessibilityRole="button" accessibilityLabel={`${name(cell.id)} 빼기`}><Text style={st.pmText}>−</Text></Pressable>
                      <View style={{ alignItems: 'center' }}>
                        <Text style={st.catName}>{name(cell.id)}</Text>
                        <Text style={st.catCount}>{counts[cell.id] ?? 0}</Text>
                      </View>
                      <Pressable style={st.pm} hitSlop={4} onPress={() => { select(); bump(cell.id, 1); }} accessibilityRole="button" accessibilityLabel={`${name(cell.id)} 더하기`}><Text style={st.pmText}>+</Text></Pressable>
                    </View>
                  ) : (
                    <>
                      <Text style={st.catName}>{name(cell.id)}</Text>
                      <Text style={st.catCount}>{counts[cell.id] ?? 0}</Text>
                    </>
                  )}
                </Press>
              ))}
            </View>
          ))}
        </View>
      </View>
      <View style={st.bottom}>
        <Press accessibilityRole="button" style={[st.editBtn, edit && { backgroundColor: color.text }]} onPress={() => { select(); setEdit(!edit); }}>
          <Text style={[st.editText, edit && { color: '#fff' }]}>{edit ? '완료' : '수정'}</Text>
        </Press>
        <Press accessibilityRole="button" ripple="rgba(255,255,255,0.18)" style={st.end} onPress={() => { tap(); finish(); }}><Text style={st.endText}>끝내기</Text></Press>
      </View>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  top: { paddingHorizontal: 16, paddingVertical: 8, backgroundColor: color.card },
  who: { fontSize: 14, color: color.sub },
  stats: { flexDirection: 'row', justifyContent: 'space-between' },
  big: { fontSize: 28, fontWeight: '800', color: color.text, fontVariant: ['tabular-nums'] },
  unit: { fontSize: 15, fontWeight: '500', color: color.sub },
  banner: { position: 'absolute', top: 8, left: 8, right: 8, backgroundColor: color.warnBg, borderRadius: 8, padding: 8 },
  bannerText: { color: color.warnFg, textAlign: 'center', fontSize: 13 },
  cat: { backgroundColor: color.card, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center', ...shadow.card },
  catName: { fontSize: 17, fontWeight: '700', color: color.text },
  catCount: { fontSize: 26, fontWeight: '800', color: color.green, fontVariant: ['tabular-nums'] },
  editRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', alignSelf: 'stretch', paddingHorizontal: 8 },
  pm: { width: 48, height: 48, borderRadius: 24, backgroundColor: color.bg, alignItems: 'center', justifyContent: 'center' },
  pmText: { fontSize: 26, color: color.text },
  bottom: { flexDirection: 'row', gap: 8, padding: 12 },
  editBtn: { width: 96, height: 60, borderRadius: radius.md, backgroundColor: color.card, alignItems: 'center', justifyContent: 'center', ...shadow.card },
  editText: { fontSize: 17, fontWeight: '700', color: color.text },
  end: { flex: 1, height: 60, borderRadius: radius.md, backgroundColor: color.green, alignItems: 'center', justifyContent: 'center', ...shadow.card },
  endText: { fontSize: 19, fontWeight: '800', color: '#fff' },
});
