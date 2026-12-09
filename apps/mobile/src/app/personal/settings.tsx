// 개인 설정: 탈퇴 (#72). 프로필 수정은 서버 연결 후 추가.
import { router } from 'expo-router';
import { Alert } from 'react-native';
import { Button, Card, Label, Screen, Sub } from '../../components/ui';
import { deleteMe } from '../../lib/api/client';
import { setState } from '../../lib/store';

export default function Settings() {
  const withdraw = () => Alert.alert('정말 탈퇴할까요?', '회원 정보는 바로 지워지고, 기록은 "탈퇴한 회원"으로 남아요.', [
    { text: '취소', style: 'cancel' },
    { text: '탈퇴', style: 'destructive', onPress: async () => { await deleteMe(); setState({ member: null }); router.replace('/'); } },
  ]);
  return (
    <Screen>
      <Card><Label>회원 탈퇴</Label><Sub>탈퇴하면 이 폰에서 다시 프로필을 만들어야 해요.</Sub>
        <Button title="탈퇴하기" kind="danger" onPress={withdraw} /></Card>
    </Screen>
  );
}
