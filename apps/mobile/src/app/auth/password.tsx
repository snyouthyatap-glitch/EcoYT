// 비밀번호 바꾸기. 임시 비밀번호로 들어왔으면 반드시 새로 정한다
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { MemberOnly } from '../../components/MemberOnly';
import { toast } from '../../components/Toast';
import { Button, Card, Err, errText, Field, Notice, Password, Screen } from '../../components/ui';
import { ApiError, changePassword, logout } from '../../lib/api/client';
import { pwOk } from '../../lib/date';
import { enter, leave } from '../../lib/nav';
import { setState } from '../../lib/store';

export default function ChangePassword() {
  return <MemberOnly allow="/auth/password">{(m) => <Form forced={m.must_change_password} />}</MemberOnly>;
}

function Form({ forced }: { forced: boolean }) {
  const [cur, setCur] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const ok = (forced || pwOk(cur)) && pwOk(pw) && pw === pw2;

  const save = async () => {
    setBusy(true); setErr(null);
    try {
      const m = await changePassword(forced ? null : cur, pw);
      toast('비밀번호를 바꿨어요');
      if (forced) enter(m); else { setState({ member: m }); router.back(); }
    } catch (e) {
      setErr(e instanceof ApiError && e.code === 'LOGIN_FAILED' ? '지금 비밀번호가 맞지 않아요' : errText(e));
    } finally { setBusy(false); }
  };
  return (
    <Screen footer={<>
      <Button title={busy ? '저장 중…' : '저장'} disabled={!ok || busy} onPress={() => void save()} />
      {forced ? <Button title="로그아웃" kind="secondary" onPress={() => void logout().catch(() => {}).then(leave)} /> : null}
    </>}>
      <Stack.Screen options={{ headerBackVisible: !forced, gestureEnabled: !forced }} />
      {forced ? <Notice tone="warn">임시 비밀번호로 로그인했어요. 새 비밀번호를 정해 주세요.</Notice> : null}
      <Card>
        {!forced ? <Field label="지금 비밀번호"><Password kind="current" label="지금 비밀번호" value={cur} onChange={setCur} /></Field> : null}
        <Field label="새 비밀번호" error={pw && !pwOk(pw) ? '6자 이상으로 적어 주세요' : null}>
          <Password kind="new" label="새 비밀번호" value={pw} onChange={setPw} placeholder="6자 이상" />
        </Field>
        <Field label="새 비밀번호 확인" error={pw2 && pw !== pw2 ? '비밀번호가 서로 달라요' : null}>
          <Password kind="new" label="새 비밀번호 확인" value={pw2} onChange={setPw2} />
        </Field>
        {err ? <Err>{err}</Err> : null}
      </Card>
    </Screen>
  );
}
