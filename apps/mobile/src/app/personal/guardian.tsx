// 만 14세 미만 보호자 동의 (docs/04_API명세서.md §2.3.1).
// 시연: 동의 링크를 QR로 보여주고 보호자 폰으로 찍어 동의 (문자 비용 없음). 실제 버전: 보호자 폰으로 링크 문자.
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { Button, Card, Label, Screen, Sub } from '../../components/ui';
import { getMe, isMock, requestGuardianLink } from '../../lib/api/client';
import { getState, setState } from '../../lib/store';

export default function Guardian() {
  const [link, setLink] = useState<{ consent_url: string; expires_at: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const done = useCallback(() => {
    const m = getState().member;
    if (m) setState({ member: { ...m, guardian_required: false } });
    router.replace('/personal');
  }, []);

  const makeLink = useCallback(async () => {
    setError(null);
    try {
      setLink(await requestGuardianLink());
    } catch (e) {
      setError(e instanceof Error ? e.message : '링크를 만들지 못했어요');
    }
  }, []);

  useEffect(() => {
    if (isMock) return;
    void makeLink();
    // 5초마다 보호자가 동의했는지 확인
    const t = setInterval(async () => {
      try {
        const me = await getMe();
        if (!me.guardian_required) { clearInterval(t); setState({ member: me }); router.replace('/personal'); }
      } catch { /* 인터넷이 끊겨도 계속 확인 */ }
    }, 5000);
    return () => clearInterval(t);
  }, [makeLink]);

  const expired = link && new Date(link.expires_at).getTime() < Date.now();

  return (
    <Screen>
      <Card>
        <Label>보호자에게 동의를 받아 주세요</Label>
        <Sub>만 14세 미만은 보호자가 직접 동의해야 기록을 남길 수 있어요. 보호자 폰 카메라로 아래 QR을 찍으면 동의 페이지가 열려요.</Sub>
        <View style={{ alignItems: 'center', paddingVertical: 16 }}>
          {isMock ? <QRCode value="https://example.com/g/demo" size={200} />
            : link && !expired ? <QRCode value={link.consent_url} size={200} />
            : <Sub>{error ?? (expired ? '링크 시간이 지났어요' : '링크를 만드는 중…')}</Sub>}
        </View>
        {link && !expired && <Sub>{`${new Date(link.expires_at).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}까지 쓸 수 있어요`}</Sub>}
      </Card>
      {isMock
        ? <Button title="보호자 동의 완료 (시연)" onPress={done} />
        : <>
            <Sub>보호자가 동의하면 자동으로 다음 화면으로 넘어가요.</Sub>
            {(expired || error) && <Button title="링크 다시 만들기" onPress={makeLink} />}
          </>}
    </Screen>
  );
}
