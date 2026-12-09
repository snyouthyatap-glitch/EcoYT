// APP-10 개인 홈
import { Redirect, router } from 'expo-router';
import { Text, View } from 'react-native';
import { Button, Card, Screen, Sub } from '../../components/ui';
import { useStore } from '../../lib/store';
import { color } from '../../lib/theme';

export default function PersonalHome() {
  const member = useStore((s) => s.member);
  const mission = useStore((s) => s.config?.zero_recipe.mission);
  if (!member) return <Redirect href="/personal/profile" />;
  if (member.guardian_required) return <Redirect href="/personal/guardian" />;
  return (
    <Screen>
      <View>
        <Text style={{ fontSize: 24, fontWeight: '700', color: color.text }}>{member.nickname}님, 반가워요</Text>
        <Sub>{member.group ? member.group.name : '소속 그룹 없음'}</Sub>
      </View>
      <Button title="데이터 플로깅" onPress={() => router.push('/plogging/start')} />
      <Button title="제로 레시피" kind="secondary" onPress={() => router.push('/zero')} />
      {mission ? <Card><Text style={{ color: color.green, fontWeight: '700' }}>이달의 미션 · {mission.title} (+{mission.bonus_points}점)</Text></Card> : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button title="내 기록" kind="secondary" style={{ flex: 1 }} onPress={() => router.push('/records/me')} />
        {member.group ? <Button title="우리 그룹" kind="secondary" style={{ flex: 1 }} onPress={() => router.push({ pathname: '/records/group', params: { id: member.group!.id } })} /> : null}
        <Button title="순위" kind="secondary" style={{ flex: 1 }} onPress={() => router.push('/ranking')} />
      </View>
      <Button title="설정" kind="secondary" onPress={() => router.push('/personal/settings')} />
    </Screen>
  );
}
