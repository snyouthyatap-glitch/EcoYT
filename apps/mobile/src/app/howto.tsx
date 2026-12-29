// #12 사용법. '그룹으로 참여'를 누를 때마다 먼저 보여 주고(next=group), 다 읽으면 그룹 입구로 간다
import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { Button, Card, Notice, Screen, Sub } from '../components/ui';
import { color, radius, spacing } from '../lib/theme';

const steps = [
  ['누가 참여하는지 골라요', '그룹과 반을 고르고 남자·여자 인원을 적어요. 개인은 회원가입 후 로그인해요.'],
  ['걸으면서 주울 때마다 눌러요', '쓰레기 버튼을 누를 때마다 1개씩 늘어요. 잘못 눌렀으면 [수정]에서 고쳐요.'],
  ['끝내기 → 사진 → 무게', '주운 쓰레기 사진을 찍고, 저울로 잰 무게를 적으면 결과가 나와요.'],
] as const;

export default function HowTo() {
  const { next } = useLocalSearchParams<{ next?: string }>();
  const toGroup = next === 'group';
  const done = () => {
    if (toGroup) router.replace('/group/join');
    else if (router.canGoBack()) router.back();
    else router.replace('/');
  };
  return (
    <Screen footer={<Button title={toGroup ? '알겠어요, 시작할게요' : '확인'} onPress={done} />}>
      {toGroup ? <Text style={st.lead}>시작하기 전에 한 번 읽어 주세요</Text> : null}
      {steps.map(([t, d], i) => (
        <Card key={t} style={st.step}>
          <View style={st.num}><Text style={st.numText}>{i + 1}</Text></View>
          <View style={{ flex: 1, gap: spacing.xs }}>
            <Text style={st.title}>{t}</Text>
            <Sub>{d}</Sub>
          </View>
        </Card>
      ))}
      <Notice>화면을 꺼도 경로는 계속 기록돼요. 기록하는 동안에는 폰에 표시가 떠 있어요.</Notice>
    </Screen>
  );
}

const st = StyleSheet.create({
  lead: { fontSize: 18, fontWeight: '700', color: color.text },
  step: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  // 카드(r 16, 여백 16) 안의 숫자 원은 별도 면으로 본다
  num: { width: 32, height: 32, borderRadius: radius.lg, backgroundColor: color.greenSoft, alignItems: 'center', justifyContent: 'center' },
  numText: { fontSize: 16, fontWeight: '800', color: color.green, fontVariant: ['tabular-nums'] },
  title: { fontSize: 17, fontWeight: '700', color: color.text },
});
