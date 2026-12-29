// 회원가입
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { ConfigGate } from '../../components/ConfigGate';
import { GroupPicker } from '../../components/GroupPicker';
import { toast } from '../../components/Toast';
import { Button, Card, Check, Chip, Err, errText, Field, Input, Label, Notice, Password, Screen, Sub } from '../../components/ui';
import { ApiError, signup } from '../../lib/api/client';
import { ageOf, birthOk, digits, formatBirth, formatPhone, nameOk, nickOk, phoneOk, pwOk } from '../../lib/date';
import { PRIVACY_URL } from '../../lib/links';
import { enter } from '../../lib/nav';
import type { AppConfig, Group } from '../../lib/types';

export default function Signup() { return <ConfigGate>{(config) => <Form config={config} />}</ConfigGate>; }

function Form({ config }: { config: AppConfig }) {
  const [f, setF] = useState({ name: '', gender: null as 'male' | 'female' | null, birth: '', phone: '', owner: 'self' as 'self' | 'guardian', nickname: '', pw: '', pw2: '' });
  const [group, setGroup] = useState<Group | null>(null);
  const [agree, setAgree] = useState(false);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<{ msg: string; field?: string; login?: boolean } | null>(null);
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const v = { name: nameOk(f.name), birth: birthOk(f.birth), phone: phoneOk(f.phone), nickname: nickOk(f.nickname), pw: pwOk(f.pw), pw2: f.pw === f.pw2 };
  const ok = v.name && !!f.gender && v.birth && v.phone && v.nickname && v.pw && v.pw2 && agree;

  const save = async () => {
    if (!f.gender || busy) return;
    setBusy(true); setErr(null);
    try {
      const m = await signup({
        name: f.name.trim(), gender: f.gender, birth_date: f.birth, phone: digits(f.phone), phone_owner: f.owner,
        nickname: f.nickname, password: f.pw, group_id: group?.id ?? null, consent_version: config.consent.version,
      });
      toast('가입했어요');
      enter(m);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'ALREADY_MEMBER') setErr({ msg: '이미 가입된 회원이에요. 로그인해 주세요.', login: true });
      else setErr({ msg: errText(e), field: e instanceof ApiError ? e.field : undefined });
    } finally { setBusy(false); }
  };
  const fe = (k: string, bad: boolean, msg: string) => (err?.field === k ? err.msg : bad ? msg : null);
  const shown = ['name', 'birth_date', 'phone', 'nickname', 'password'];

  return (
    <Screen footer={<>
      {err && !(err.field && shown.includes(err.field)) ? <Err>{err.msg}</Err> : null}
      {err?.login ? <Button title="로그인하기" kind="secondary" onPress={() => router.dismissTo('/auth/login')} /> : null}
      <Button title={busy ? '저장 중…' : '가입하기'} disabled={!ok || busy} onPress={() => void save()} />
    </>}>
      <Card>
        <Field label="이름" error={fe('name', !!f.name && !v.name, '한글·영문 2~20자로 적어 주세요')}>
          <Input value={f.name} onChangeText={(name) => set({ name })} maxLength={20} placeholder="홍길동" accessibilityLabel="이름" textContentType="name" autoComplete="name" />
        </Field>
        <Label>성별</Label>
        <View style={st.row}>
          <Chip title="남자" selected={f.gender === 'male'} onPress={() => set({ gender: 'male' })} />
          <Chip title="여자" selected={f.gender === 'female'} onPress={() => set({ gender: 'female' })} />
        </View>
        <Field label="생년월일" error={fe('birth_date', f.birth.length === 10 && !v.birth, '생년월일을 확인해 주세요')}>
          <Input value={f.birth} onChangeText={(t) => set({ birth: formatBirth(t) })} keyboardType="number-pad" maxLength={10} placeholder="숫자 8자리 (예: 20150803)" accessibilityLabel="생년월일 숫자 8자리" />
        </Field>
        {v.birth && ageOf(f.birth) < 14 ? <Notice tone="warn">만 14세 미만은 가입한 뒤 보호자 동의가 필요해요. 다음 화면에서 안내할게요.</Notice> : null}
      </Card>
      <Card>
        <Field label="연락처 (로그인할 때 써요)" error={fe('phone', f.phone.length >= 10 && !v.phone, '010으로 시작하는 휴대폰 번호를 적어 주세요')}>
          <Input value={formatPhone(f.phone)} onChangeText={(t) => set({ phone: digits(t).slice(0, 11) })} keyboardType="number-pad" maxLength={13} placeholder="010-0000-0000"
            accessibilityLabel="연락처" textContentType="telephoneNumber" autoComplete="tel" />
        </Field>
        <View style={st.row}>
          <Chip title="내 번호" selected={f.owner === 'self'} onPress={() => set({ owner: 'self' })} />
          <Chip title="보호자 번호" selected={f.owner === 'guardian'} onPress={() => set({ owner: 'guardian' })} />
        </View>
        <Sub>휴대폰이 없으면 보호자 번호를 적어요. 형제자매가 같은 번호를 써도 돼요.</Sub>
      </Card>
      <Card>
        <Field label="닉네임 (순위에 보여요)" error={fe('nickname', !!f.nickname && !v.nickname, '한글·영문·숫자 2~10자로 적어 주세요')}>
          <Input value={f.nickname} onChangeText={(t) => set({ nickname: t.replace(/\s/g, '') })} maxLength={10} placeholder="2~10자" autoCapitalize="none" autoCorrect={false} accessibilityLabel="닉네임" />
        </Field>
        <Field label="비밀번호" error={fe('password', !!f.pw && !v.pw, '6자 이상으로 적어 주세요')}>
          <Password kind="new" label="비밀번호" value={f.pw} onChange={(pw) => set({ pw })} placeholder="6자 이상" />
        </Field>
        <Field label="비밀번호 확인" error={f.pw2 && !v.pw2 ? '비밀번호가 서로 달라요' : null}>
          <Password kind="new" label="비밀번호 확인" value={f.pw2} onChange={(pw2) => set({ pw2 })} placeholder="한 번 더" />
        </Field>
      </Card>
      <Card>
        <Label>소속 그룹 (선택)</Label>
        <GroupPicker groups={config.groups} value={group} onChange={setGroup} />
      </Card>
      <Card>
        <Check checked={agree} onToggle={() => setAgree(!agree)}>이름·성별·생년월일·연락처·닉네임·활동 기록(걸은 경로 포함)·사진을 모으는 데 동의해요</Check>
        <Sub>이름과 연락처는 센터 관리자만 봐요. 순위와 기록에는 닉네임만 보여요.</Sub>
        {more ? <Sub>{config.consent.text}</Sub> : null}
        <Button title={more ? '접기' : '자세히 보기'} kind="secondary" onPress={() => setMore(!more)} />
        <Button title="개인정보 처리방침" kind="secondary" onPress={() => void Linking.openURL(PRIVACY_URL)} />
      </Card>
    </Screen>
  );
}

const st = StyleSheet.create({ row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' } });
