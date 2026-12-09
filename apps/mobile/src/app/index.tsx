// APP-01 첫 화면
import Constants from 'expo-constants';
import { Redirect, router } from 'expo-router';
import { useRef, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Card, Chip, Sub } from '../components/ui';
import { isMock } from '../lib/api/client';
import { kvGet, kvSet } from '../lib/db';
import { setState, useStore } from '../lib/store';
import { color } from '../lib/theme';

export default function Home() {
  const session = useStore((s) => s.session);
  const member = useStore((s) => s.member);
  const demoMode = useStore((s) => s.demoGuideMode);
  const [taps, setTaps] = useState(0);
  const firstRun = useRef(kvGet<boolean>('howto_seen') !== true);

  // 기록 중에 앱이 꺼졌다면 이어서 진행
  if (session && !session.ended_at) return <Redirect href="/plogging/run" />;
  if (session && session.ended_at) return <Redirect href="/plogging/finish" />;
  if (firstRun.current) { firstRun.current = false; kvSet('howto_seen', true); return <Redirect href="/howto" />; }

  return (
    <SafeAreaView style={st.screen}>
      <View style={st.hero}>
        <Text style={st.logo}>지구롭게</Text>
        <Text style={st.tag}>걸으며 줍고, 데이터로 지구를 지켜요</Text>
      </View>
      <View style={st.actions}>
        <Button title="그룹으로 참여" onPress={() => router.push('/group/join')} />
        <Sub>학교·단체 수업에서 조별로 플로깅해요</Sub>
        <Button title="개인으로 참여" kind="secondary" style={{ marginTop: 12 }}
          onPress={() => router.push(member ? '/personal' : '/personal/profile')} />
        <Sub>플로깅, 제로 레시피, 내 기록을 볼 수 있어요</Sub>
        <View style={st.row}>
          <Pressable style={st.link} onPress={() => router.push('/records/group')}><Text style={st.linkText}>그룹 기록 찾기</Text></Pressable>
          <Pressable style={st.link} onPress={() => router.push('/ranking')}><Text style={st.linkText}>순위</Text></Pressable>
          <Pressable style={st.link} onPress={() => router.push('/howto')}><Text style={st.linkText}>사용법</Text></Pressable>
        </View>
      </View>
      {taps >= 5 ? (
        <Card style={{ marginHorizontal: 20 }}>
          <Text style={st.demoTitle}>시연 메뉴</Text>
          <Sub>끝낼 때 사진 안내 방식</Sub>
          <View style={st.row}>
            <Chip title="봉투 사진" selected={(demoMode ?? 'bag') === 'bag'} onPress={() => setState({ demoGuideMode: 'bag' })} />
            <Chip title="저울 사진" selected={demoMode === 'scale'} onPress={() => setState({ demoGuideMode: 'scale' })} />
          </View>
          <Sub>{isMock ? '서버 없이 동작하는 모의 모드예요' : '서버에 연결돼 있어요'}</Sub>
        </Card>
      ) : null}
      <View style={st.foot}>
        <Pressable onPress={() => Linking.openURL('https://example.org/privacy')}><Text style={st.footText}>개인정보 처리방침</Text></Pressable>
        <Pressable onPress={() => setTaps((n) => n + 1)} hitSlop={12}>
          <Text style={st.footText}>버전 {Constants.expoConfig?.version}</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  hero: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  logo: { fontSize: 40, fontWeight: '800', color: color.green },
  tag: { fontSize: 16, color: color.sub },
  actions: { paddingHorizontal: 20, gap: 6 },
  row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginTop: 8 },
  link: { minHeight: 44, paddingHorizontal: 12, justifyContent: 'center' },
  linkText: { fontSize: 15, color: color.green, fontWeight: '700' },
  demoTitle: { fontSize: 16, fontWeight: '700', color: color.text },
  foot: { flexDirection: 'row', justifyContent: 'space-between', padding: 20 },
  footText: { fontSize: 13, color: color.sub },
});
