import '../lib/location/task'; // 백그라운드 위치 작업 정의 (가장 먼저)
import NetInfo from '@react-native-community/netinfo';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { getConfig } from '../lib/api/client';
import { setState } from '../lib/store';
import { color } from '../lib/theme';
import { flush } from '../lib/upload';

export default function RootLayout() {
  useEffect(() => {
    getConfig().then((config) => setState({ config })).catch(() => {});
    void flush();
    const unsub = NetInfo.addEventListener((s) => { if (s.isConnected) void flush(); });
    const timer = setInterval(() => void flush(), 60000);
    return () => { unsub(); clearInterval(timer); };
  }, []);

  return (
    <>
      <StatusBar style="dark" />
      <Stack screenOptions={{
        headerStyle: { backgroundColor: color.card }, headerTintColor: color.text,
        headerTitleStyle: { fontWeight: '700' }, contentStyle: { backgroundColor: color.bg }, headerShadowVisible: false,
      }}>
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="howto" options={{ title: '사용법' }} />
        <Stack.Screen name="group/join" options={{ title: '누가 참여하나요?' }} />
        <Stack.Screen name="personal/profile" options={{ title: '내 프로필 만들기' }} />
        <Stack.Screen name="personal/guardian" options={{ title: '보호자 동의' }} />
        <Stack.Screen name="personal/index" options={{ title: '지구롭게' }} />
        <Stack.Screen name="personal/settings" options={{ title: '설정' }} />
        <Stack.Screen name="plogging/start" options={{ title: '플로깅 준비' }} />
        <Stack.Screen name="plogging/run" options={{ headerShown: false, gestureEnabled: false }} />
        <Stack.Screen name="plogging/finish" options={{ title: '마무리', gestureEnabled: false }} />
        <Stack.Screen name="plogging/result" options={{ title: '오늘의 플로깅', headerBackVisible: false, gestureEnabled: false }} />
        <Stack.Screen name="zero/index" options={{ title: '제로 레시피' }} />
        <Stack.Screen name="records/me" options={{ title: '내 기록' }} />
        <Stack.Screen name="records/group" options={{ title: '그룹 기록' }} />
        <Stack.Screen name="ranking" options={{ title: '순위' }} />
      </Stack>
    </>
  );
}
