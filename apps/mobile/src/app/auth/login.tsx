// 로그인: 연락처 + 비밀번호. 같은 번호를 쓰는 사람이 여럿이면 닉네임을 고른다
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Button, Card, Err, errText, Field, Input, Notice, Password, Screen, Sub } from '../../components/ui';
import { ApiError, login } from '../../lib/api/client';
import { digits, formatPhone, phoneOk, pwOk } from '../../lib/date';
import { enter } from '../../lib/nav';

export default function Login() {
  const [phone, setPhone] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [choose, setChoose] = useState<{ member_id: string; nickname: string }[] | null>(null);
  const ok = phoneOk(phone) && pwOk(pw);

  const go = async (memberId?: string) => {
    if (busy || !ok) return;
    setBusy(true); setErr(null);
    try {
      const r = await login(digits(phone), pw, memberId);
      if ('choose' in r) setChoose(r.choose); else enter(r.member);
    } catch (e) {
      setErr(e instanceof ApiError && e.code === 'LOGIN_FAILED' ? '연락처나 비밀번호가 맞지 않아요' : errText(e));
    } finally { setBusy(false); }
  };

  if (choose) {
    return (
      <Screen footer={<Button title="다른 연락처로 로그인" kind="secondary" onPress={() => { setChoose(null); setErr(null); }} />}>
        <Stack.Screen options={{ title: '누구로 로그인할까요?' }} />
        <Sub>이 연락처와 비밀번호를 쓰는 사람이 여럿이에요. 내 닉네임을 골라 주세요.</Sub>
        {choose.map((c) => <Button key={c.member_id} title={c.nickname} kind="secondary" disabled={busy} onPress={() => void go(c.member_id)} />)}
        {err ? <Err>{err}</Err> : null}
      </Screen>
    );
  }
  return (
    <Screen footer={<>
      <Button title={busy ? '확인 중…' : '로그인'} disabled={!ok || busy} onPress={() => void go()} />
      <Button title="처음이에요 (회원가입)" kind="secondary" onPress={() => router.push('/auth/signup')} />
    </>}>
      <Stack.Screen options={{ title: '로그인' }} />
      <Card>
        <Field label="연락처">
          <Input value={formatPhone(phone)} onChangeText={(t) => setPhone(digits(t).slice(0, 11))} keyboardType="number-pad" placeholder="010-0000-0000"
            accessibilityLabel="연락처" textContentType="telephoneNumber" autoComplete="tel" maxLength={13} />
        </Field>
        <Field label="비밀번호"><Password kind="current" label="비밀번호" value={pw} onChange={setPw} placeholder="6자 이상" onSubmit={() => void go()} /></Field>
        {err ? <Err>{err}</Err> : null}
      </Card>
      <Notice>비밀번호를 잊었다면 야탑유스센터에 연락해 주세요. 임시 비밀번호를 문자로 보내 드려요.</Notice>
      <Sub>휴대폰이 없는 어린이는 보호자 연락처로 가입하고 로그인해요.</Sub>
    </Screen>
  );
}
