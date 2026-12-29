// APP-10 개인 홈: 위에 내 기록 대시보드, 아래 바로가기. 플로깅·제로 레시피 시작은 아래 고정 버튼
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MemberOnly } from '../../components/MemberOnly';
import { PendingBanner } from '../../components/Pending';
import { Press } from '../../components/Press';
import { Button, Card, MenuRow, Screen, Sub } from '../../components/ui';
import { getDashboard, getMe, type Dashboard } from '../../lib/api/client';
import { getState, newSession, setState } from '../../lib/store';
import { color, radius, shadow, spacing } from '../../lib/theme';
import type { Member } from '../../lib/types';

export default function PersonalScreen() { return <MemberOnly>{(m) => <PersonalHome member={m} />}</MemberOnly>; }

const startPlogging = () => { setState({ session: newSession({ type: 'personal' }), points: [] }); router.push('/plogging/start'); };

function PersonalHome({ member }: { member: Member }) {
  const [dash, setDash] = useState<Dashboard | null>(null);
  const [failed, setFailed] = useState(false);
  useFocusEffect(useCallback(() => {
    let alive = true;
    getDashboard().then((d) => { if (alive) { setDash(d); setFailed(false); } }).catch(() => alive && setFailed(true));
    // 관리자가 소속을 바꿨거나 비밀번호를 초기화했으면 반영한다
    getMe().then((m) => { if (alive && getState().member?.member_id === m.member_id) setState({ member: m }); }).catch(() => {});
    return () => { alive = false; };
  }, []));

  const month = Number((dash?.month ?? '').slice(5)) || new Date().getMonth() + 1;
  const p = dash?.plogging, z = dash?.zero_recipe;

  return (
    <Screen footer={
      <View style={st.footRow}>
        <Button title="데이터 플로깅" style={{ flex: 1 }} onPress={startPlogging} />
        <Button title="제로 레시피" kind="secondary" style={{ flex: 1 }} onPress={() => router.push('/zero')} />
      </View>
    }>
      <View>
        <Text style={st.hello} numberOfLines={1} adjustsFontSizeToFit>{member.nickname}님, 반가워요</Text>
        <Sub>{member.group ? member.group.name : '소속 그룹 없음'}</Sub>
      </View>

      {/* ① 이번 달 플로깅 */}
      <Press accessibilityRole="button" accessibilityLabel="내 기록 보기" onPress={() => router.push('/records/me')} style={st.hero}>
        <Text style={st.heroLabel}>{month}월 내 플로깅</Text>
        <View style={st.heroRow}>
          <Big v={p ? `${p.count}` : '–'} u="번" />
          <Big v={p ? p.items.toLocaleString() : '–'} u="개" />
          <Big v={p ? Number(p.weight_kg).toFixed(1) : '–'} u="kg" />
        </View>
        <Text style={st.heroFoot}>지금까지 줄인 탄소 <Text style={st.heroFootStrong}>{dash ? `${Number(dash.carbon_total_kg).toFixed(1)}kg` : '–'}</Text></Text>
      </Press>

      {/* ② 작은 카드 3개 */}
      <View style={st.minis}>
        <Mini label="제로 레시피" value={z ? `${z.points}점` : '–'} sub={z ? `실천 ${z.count}번` : ' '} onPress={() => router.push('/zero')} />
        <Mini label="이달의 미션" value={!dash ? '–' : !dash.mission ? '없음' : dash.mission.done ? '완료' : '아직'}
          sub={dash?.mission ? dash.mission.title : ' '} tone={dash?.mission?.done ? 'done' : undefined} onPress={() => router.push('/zero')} />
        <Mini label="내 순위" value={dash?.rank ? `${dash.rank.rank}위` : '–'} sub={dash?.rank ? `${dash.rank.total}명 중` : '이번 달 기록 없음'} onPress={() => router.push('/ranking')} />
      </View>

      {/* ③ 기록 상태 */}
      {dash && (dash.status.pending > 0 || dash.status.rejected > 0) ? (
        <Press accessibilityRole="button" onPress={() => router.push('/records/me')} style={st.status}>
          <Text style={st.statusText}>
            {dash.status.pending > 0 ? <>승인 기다리는 기록 <Text style={st.strong}>{dash.status.pending}건</Text></> : null}
            {dash.status.pending > 0 && dash.status.rejected > 0 ? ' · ' : null}
            {dash.status.rejected > 0 ? <Text style={{ color: color.danger }}>반려 <Text style={st.strong}>{dash.status.rejected}건</Text></Text> : null}
          </Text>
          <Text style={st.chev}>›</Text>
        </Press>
      ) : null}
      <PendingBanner />
      {failed ? <Sub>숫자를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.</Sub> : null}

      {/* ④ 바로가기 */}
      <View style={st.menuShadow}><View style={st.menu}>
        <MenuRow title="그룹 기록 찾기" sub={member.group ? `우리 그룹: ${member.group.name}` : '학교·단체의 기록을 찾아봐요'}
          onPress={() => router.push(member.group ? { pathname: '/records/group', params: { id: member.group.id } } : '/records/group')} />
        <MenuRow title="순위" sub="그룹·개인 순위" onPress={() => router.push('/ranking')} />
        <MenuRow title="사용법" onPress={() => router.push('/howto')} />
        <MenuRow title="내 기록" sub="지난 활동과 승인 상태" onPress={() => router.push('/records/me')} />
        <MenuRow title="설정" sub="내 정보, 비밀번호, 로그아웃" last onPress={() => router.push('/personal/settings')} />
      </View></View>
    </Screen>
  );
}

function Big({ v, u }: { v: string; u: string }) {
  return <Text style={st.big} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.3}>{v}<Text style={st.bigUnit}> {u}</Text></Text>;
}

function Mini({ label, value, sub, tone, onPress }: { label: string; value: string; sub: string; tone?: 'done'; onPress: () => void }) {
  return (
    <Press accessibilityRole="button" accessibilityLabel={`${label} ${value}`} onPress={onPress} style={st.mini}>
      <Text style={st.miniLabel} numberOfLines={1}>{label}</Text>
      <Text style={[st.miniValue, tone === 'done' && { color: color.green }]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.3}>{value}</Text>
      <Text style={st.miniSub} numberOfLines={2}>{sub}</Text>
    </Press>
  );
}

const st = StyleSheet.create({
  hello: { fontSize: 24, fontWeight: '800', color: color.text, letterSpacing: -0.5 },
  hero: { backgroundColor: color.green, borderRadius: radius.xl, padding: spacing.xl - spacing.xs, gap: spacing.sm, ...shadow.raised },
  heroLabel: { color: '#CFE6D7', fontSize: 14, fontWeight: '700' },
  heroRow: { flexDirection: 'row', gap: spacing.lg },
  big: { flexShrink: 1, color: '#fff', fontSize: 30, fontWeight: '800', fontVariant: ['tabular-nums'], letterSpacing: -0.5 },
  bigUnit: { fontSize: 15, fontWeight: '600', color: '#CFE6D7' },
  heroFoot: { color: '#CFE6D7', fontSize: 14 },
  heroFootStrong: { color: '#fff', fontWeight: '800', fontVariant: ['tabular-nums'] },
  minis: { flexDirection: 'row', gap: spacing.sm },
  mini: { flex: 1, backgroundColor: color.card, borderRadius: radius.lg, padding: spacing.md, gap: 2, minHeight: 104, ...shadow.card },
  miniLabel: { fontSize: 12, color: color.sub, fontWeight: '700' },
  miniValue: { fontSize: 22, fontWeight: '800', color: color.text, fontVariant: ['tabular-nums'] },
  miniSub: { fontSize: 12, color: color.sub, lineHeight: 16 },
  status: { flexDirection: 'row', alignItems: 'center', backgroundColor: color.warnBg, borderRadius: radius.md, paddingHorizontal: spacing.lg, minHeight: 48 },
  statusText: { flex: 1, fontSize: 15, color: color.warnFg, fontVariant: ['tabular-nums'] },
  strong: { fontWeight: '800' },
  chev: { fontSize: 22, color: color.warnFg },
  menuShadow: { borderRadius: radius.lg, backgroundColor: color.card, ...shadow.card },
  menu: { borderRadius: radius.lg, overflow: 'hidden' },
  footRow: { flexDirection: 'row', gap: spacing.sm },
});
