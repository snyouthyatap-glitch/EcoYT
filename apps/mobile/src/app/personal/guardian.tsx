// 만 14세 미만 보호자 동의 (docs/04_API명세서.md §2.3.1). QR을 보호자 폰으로 찍거나 링크를 보낸다
import { useCallback, useEffect, useState } from 'react';
import { Share, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { MemberOnly } from '../../components/MemberOnly';
import { toast } from '../../components/Toast';
import { Button, Card, errText, Label, Screen, Sub } from '../../components/ui';
import { getMe, logout, requestGuardianLink } from '../../lib/api/client';
import { enter, leave } from '../../lib/nav';

export default function GuardianScreen() { return <MemberOnly allow="/personal/guardian">{() => <Guardian />}</MemberOnly>; }

function Guardian() {
  const [link, setLink] = useState<{ consent_url: string; expires_at: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());

  const makeLink = useCallback(async () => {
    setError(null);
    try { setLink(await requestGuardianLink()); setNow(Date.now()); } catch (e) { setError(errText(e, '링크를 만들지 못했어요')); }
  }, []);

  useEffect(() => {
    void makeLink();
    let done = false;
    // 5초마다 보호자가 동의했는지 확인
    const t = setInterval(async () => {
      setNow(Date.now());
      try {
        const me = await getMe();
        if (!me.guardian_required && !done) { done = true; clearInterval(t); toast('보호자가 동의했어요'); enter(me); }
      } catch { /* 인터넷이 끊겨도 계속 확인 */ }
    }, 5000);
    return () => { done = true; clearInterval(t); };
  }, [makeLink]);

  const expired = !!link && new Date(link.expires_at).getTime() < now;
  const live = link && !expired ? link : null;
  return (
    <Screen footer={<Button title="다른 계정으로 로그인 (로그아웃)" kind="secondary" onPress={() => void logout().catch(() => {}).then(leave)} />}>
      <Card>
        <Label>보호자에게 동의를 받아 주세요</Label>
        <Sub>만 14세 미만은 보호자가 직접 동의해야 기록을 남길 수 있어요. 보호자 폰 카메라로 아래 QR을 찍거나, 링크를 보내 주세요.</Sub>
        <View style={{ alignItems: 'center', paddingVertical: 16 }}>
          {live ? <QRCode value={live.consent_url} size={200} /> : <Sub>{error ?? (expired ? '링크 시간이 지났어요' : '링크를 만드는 중…')}</Sub>}
        </View>
        {live ? <Sub>{new Date(live.expires_at).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}까지 쓸 수 있어요</Sub> : null}
        {live ? <Button title="링크 보내기" kind="secondary" onPress={() => void Share.share({ message: `지구롭게 데이터플로깅 보호자 동의 부탁드려요\n${live.consent_url}` }).catch(() => {})} /> : null}
        {expired || error ? <Button title="링크 다시 만들기" onPress={() => void makeLink()} /> : null}
      </Card>
      <Sub>보호자가 동의하면 자동으로 다음 화면으로 넘어가요.</Sub>
    </Screen>
  );
}
