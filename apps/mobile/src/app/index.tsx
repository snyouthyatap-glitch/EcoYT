// APP-01 첫 화면
import { Redirect, router } from 'expo-router';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PendingBanner } from '../components/Pending';
import { Button, Sub } from '../components/ui';
import { APP_VERSION } from '../lib/api/client';
import { PRIVACY_URL } from '../lib/links';
import { useStore } from '../lib/store';
import { color, spacing } from '../lib/theme';

export default function Home() {
  const session = useStore((s) => s.session);
  const member = useStore((s) => s.member);

  // 기록 중에 앱이 꺼졌다면 이어서 진행
  if (session?.started_at) return <Redirect href={session.ended_at ? '/plogging/finish' : '/plogging/run'} />;

  return (
    <SafeAreaView style={st.screen}>
      <View style={st.hero}>
        <Text style={st.logo}>지구롭게</Text>
        <Text style={st.tag}>걸으며 줍고, 데이터로 지구를 지켜요</Text>
      </View>
      <View style={st.actions}>
        <PendingBanner />
        <Button title="그룹으로 참여" onPress={() => router.push({ pathname: '/howto', params: { next: 'group' } })} />
        <Sub>학교·단체 수업에서 조별로 플로깅해요. 시작 전에 사용법을 보여 드려요</Sub>
        <Button title="개인으로 참여" kind="secondary" style={{ marginTop: spacing.md }} onPress={() => router.push(member ? '/personal' : '/auth/login')} />
        <Sub>{member ? `${member.nickname}님으로 로그인돼 있어요` : '로그인하면 내 기록, 순위, 제로 레시피를 볼 수 있어요'}</Sub>
      </View>
      <View style={st.foot}>
        <Pressable accessibilityRole="link" hitSlop={12} onPress={() => void Linking.openURL(PRIVACY_URL)}><Text style={st.footText}>개인정보 처리방침</Text></Pressable>
        <Text style={st.footText}>버전 {APP_VERSION}</Text>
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
  foot: { flexDirection: 'row', justifyContent: 'space-between', padding: spacing.xl - spacing.xs },
  footText: { fontSize: 13, color: color.sub },
});
