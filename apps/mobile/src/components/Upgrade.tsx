// 앱이 너무 오래돼 서버가 받지 않을 때 화면 전체를 덮는 안내
import { Linking, Platform, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useStore } from '../lib/store';
import { color } from '../lib/theme';
import { Button, Sub } from './ui';

export function Upgrade() {
  // 스토어 주소는 서버 설정(app.store_url)에서 받는다. 없으면 안드로이드는 앱 이름으로, 아이폰은 앱스토어만 연다
  const store = useStore((s) => s.config?.app.store_url);
  const url = Platform.OS === 'ios' ? store?.ios || 'itms-apps://apps.apple.com' : store?.android || 'market://details?id=kr.or.snyouth.jigurobge';
  return (
    <SafeAreaView style={[StyleSheet.absoluteFill, st.fill]}>
      <View style={st.box}>
        <Text style={st.title}>앱을 업데이트해 주세요</Text>
        <Sub>새 버전에서 계속 쓸 수 있어요. 보내지 못한 기록은 업데이트한 뒤 이어서 보내요.</Sub>
        <Button title="업데이트하기" onPress={() => void Linking.openURL(url).catch(() => {})} />
      </View>
    </SafeAreaView>
  );
}
const st = StyleSheet.create({
  fill: { backgroundColor: color.bg, justifyContent: 'center' },
  box: { padding: 24, gap: 16 },
  title: { fontSize: 24, fontWeight: '800', color: color.text },
});
