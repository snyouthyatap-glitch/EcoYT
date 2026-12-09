// 만 14세 미만 보호자 동의. 시연: 링크를 화면에 보여주고 다른 폰으로 열어 동의 (문자 비용 없음).
// TODO 서버 연결 후: POST /v1/members/me/guardian-request 로 링크 받기, 5초마다 동의 여부 확인, QR 코드 표시.
import { router } from 'expo-router';
import { Button, Card, Label, Screen, Sub } from '../../components/ui';
import { isMock } from '../../lib/api/client';
import { getState, setState } from '../../lib/store';

export default function Guardian() {
  const done = () => {
    const m = getState().member;
    if (m) setState({ member: { ...m, guardian_required: false } });
    router.replace('/personal');
  };
  return (
    <Screen>
      <Card>
        <Label>보호자에게 동의를 받아 주세요</Label>
        <Sub>만 14세 미만은 보호자가 직접 동의해야 기록을 남길 수 있어요. 보호자 폰으로 아래 QR을 찍어 동의 페이지를 열어 주세요.</Sub>
        <Sub>(QR 코드 자리)</Sub>
      </Card>
      {isMock ? <Button title="보호자 동의 완료 (시연)" onPress={done} /> : <Sub>보호자가 동의하면 자동으로 다음 화면으로 넘어가요.</Sub>}
    </Screen>
  );
}
