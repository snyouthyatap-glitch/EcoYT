// #12 사용법
import { router } from 'expo-router';
import { Text } from 'react-native';
import { Button, Card, Label, Screen, Sub } from '../components/ui';

const steps = [
  ['1. 누가 참여하는지 골라요', '그룹과 반을 고르고 남자·여자 인원을 적어요. 개인은 프로필을 한 번만 만들면 돼요.'],
  ['2. 걸으면서 주울 때마다 눌러요', '쓰레기 버튼을 누를 때마다 1개씩 늘어요. 잘못 눌렀으면 [수정]에서 고쳐요.'],
  ['3. 끝내기 → 사진 → 무게', '주운 쓰레기 사진을 찍고, 저울로 잰 무게를 적으면 결과가 나와요.'],
];

export default function HowTo() {
  return (
    <Screen footer={<Button title="시작하기" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />}>
      {steps.map(([t, d]) => (
        <Card key={t}><Label>{t}</Label><Sub>{d}</Sub></Card>
      ))}
      <Text style={{ fontSize: 13, color: '#5B655F' }}>화면이 꺼져도 경로는 계속 기록돼요.</Text>
    </Screen>
  );
}
