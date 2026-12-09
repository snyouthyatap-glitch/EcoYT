// APP-01 첫 화면
import Constants from 'expo-constants';
import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Card, Chip, Sub } from '../components/ui';
import { isMock } from '../lib/api/client';
import { photoGuides, setState, useStore } from '../lib/store';
import { color, spacing } from '../lib/theme';

export default function Home() {
  const session = useStore((s) => s.session);
  const member = useStore((s) => s.member);
  const demoMode = useStore((s) => s.demoGuideMode);
  const config = useStore((s) => s.config);
  const [taps, setTaps] = useState(0);

  // 기록 중에 앱이 꺼졌다면 이어서 진행
  if (session && !session.ended_at) return <Redirect href="/plogging/run" />;
  if (session && session.ended_at) return <Redirect href="/plogging/finish" />;

  return (
    <SafeAreaView style={st.screen}>
      <View style={st.hero}>
        <Text style={st.logo}>지구롭게</Text>
        <Text style={st.tag}>걸으며 줍고, 데이터로 지구를 지켜요</Text>
      </View>
      <View style={st.actions}>
        <Button title="그룹으로 참여" onPress={() => router.push({ pathname: '/howto', params: { next: 'group' } })} />
        <Sub>학교·단체 수업에서 조별로 플로깅해요. 시작 전에 사용법을 보여 드려요</Sub>
        <Button title="개인으로 참여" kind="secondary" style={{ marginTop: spacing.md }}
          onPress={() => router.push(member ? '/personal' : '/personal/profile')} />
        <Sub>내 기록, 순위, 제로 레시피를 볼 수 있어요</Sub>
      </View>
      {taps >= 5 ? (
        <Card style={{ marginHorizontal: 20 }}>
          <Text style={st.demoTitle}>시연 메뉴</Text>
          <Sub>끝낼 때 사진 안내 방식</Sub>
          <View style={st.row}>
            {photoGuides(config).map((g) => (
              <Chip key={g.code} title={g.name} selected={(demoMode ?? config?.rules.photo_guide_mode ?? 'bag') === g.code}
                onPress={() => setState({ demoGuideMode: g.code })} />
            ))}
          </View>
          <Sub>{isMock ? '서버 없이 동작하는 모의 모드예요' : '서버에 연결돼 있어요'}</Sub>
        </Card>
      ) : null}
      <View style={st.foot}>
        <Pressable hitSlop={12} onPress={() => Linking.openURL('https://example.org/privacy')}><Text style={st.footText}>개인정보 처리방침</Text></Pressable>
        <Pressable onPress={() => setTaps((n) => n + 1)} hitSlop={12}>
          <Text style={st.footText}>버전 {Constants.expoConfig?.version}</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  hero: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  logo: { fontSize: 40, fontWeight: '800', color: color.green, letterSpacing: -1 },
  tag: { fontSize: 16, color: color.sub },
  actions: { paddingHorizontal: spacing.xl - spacing.xs, gap: spacing.sm, paddingBottom: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap', marginTop: spacing.sm },
  demoTitle: { fontSize: 16, fontWeight: '700', color: color.text },
  foot: { flexDirection: 'row', justifyContent: 'space-between', padding: spacing.xl - spacing.xs },
  footText: { fontSize: 13, color: color.sub },
});
