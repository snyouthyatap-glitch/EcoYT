import '../lib/location/task'; // 백그라운드 위치 작업 정의 (가장 먼저)
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Toaster } from '../components/Toast';
import { Upgrade } from '../components/Upgrade';
import { boot } from '../lib/boot';
import { useStore } from '../lib/store';
import { color } from '../lib/theme';

export default function RootLayout() {
  const upgrade = useStore((s) => s.upgrade);
  useEffect(boot, []);

  return (
    <>
      <StatusBar style="dark" />
      <Stack screenOptions={{
        headerStyle: { backgroundColor: color.card }, headerTintColor: color.text,
        headerTitleStyle: { fontWeight: '700' }, contentStyle: { backgroundColor: color.bg }, headerShadowVisible: false,
        headerBackButtonDisplayMode: 'minimal',
      }}>
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="howto" options={{ title: '사용법' }} />
        <Stack.Screen name="group/join" options={{ title: '누가 참여하나요?' }} />
        <Stack.Screen name="auth/signup" options={{ title: '회원가입' }} />
        <Stack.Screen name="auth/login" options={{ title: '로그인' }} />
        <Stack.Screen name="auth/password" options={{ title: '비밀번호 바꾸기' }} />
        <Stack.Screen name="outbox" options={{ title: '보낼 기록' }} />
        <Stack.Screen name="personal/guardian" options={{ title: '보호자 동의' }} />
        <Stack.Screen name="personal/index" options={{ title: '지구롭게' }} />
        <Stack.Screen name="personal/settings" options={{ title: '설정' }} />
        <Stack.Screen name="plogging/start" options={{ title: '플로깅 준비' }} />
        <Stack.Screen name="plogging/run" options={{ headerShown: false, gestureEnabled: false }} />
        <Stack.Screen name="plogging/finish" options={{ title: '마무리', headerBackVisible: false, headerLeft: () => null, gestureEnabled: false }} />
        <Stack.Screen name="plogging/result" options={{ title: '오늘의 플로깅', headerBackVisible: false, headerLeft: () => null, gestureEnabled: false }} />
        <Stack.Screen name="zero/index" options={{ title: '제로 레시피' }} />
        <Stack.Screen name="records/me" options={{ title: '내 기록' }} />
        <Stack.Screen name="records/group" options={{ title: '그룹 기록' }} />
        <Stack.Screen name="ranking" options={{ title: '순위' }} />
      </Stack>
      <Toaster />
      {upgrade ? <Upgrade /> : null}
    </>
  );
}
