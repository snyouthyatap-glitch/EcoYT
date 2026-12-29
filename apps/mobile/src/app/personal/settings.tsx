// 설정: 내 정보, 비밀번호, 로그아웃, 탈퇴
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Linking, StyleSheet, View } from 'react-native';
import { ConfigGate } from '../../components/ConfigGate';
import { GroupPicker } from '../../components/GroupPicker';
import { MemberOnly } from '../../components/MemberOnly';
import { usePending } from '../../components/Pending';
import { toast } from '../../components/Toast';
import { Button, Card, Chip, Err, errText, Field, Input, Label, MenuRow, Screen, Sub } from '../../components/ui';
import { deleteMe, logout, updateMe } from '../../lib/api/client';
import { digits, formatPhone, nickOk, phoneOk } from '../../lib/date';
import { PRIVACY_URL } from '../../lib/links';
import { leave } from '../../lib/nav';
import { setState } from '../../lib/store';
import { color, radius, shadow } from '../../lib/theme';
import type { AppConfig, Group, Member } from '../../lib/types';
import { bodyOf, discardMember, flush } from '../../lib/upload';

export default function Settings() {
  return <MemberOnly>{(member) => <ConfigGate>{(config) => <Form member={member} config={config} />}</ConfigGate>}</MemberOnly>;
}

function Form({ member, config }: { member: Member; config: AppConfig }) {
  const [nick, setNick] = useState(member.nickname);
  const [phone, setPhone] = useState(member.phone ?? '');
  const [owner, setOwner] = useState<'self' | 'guardian'>(member.phone_owner ?? 'self');
  // 운영이 끝난 그룹이라 목록에 없어도 지금 소속은 그대로 보여 준다
  const [group, setGroup] = useState<Group | null>(member.group ? { aliases: [], type: '', subgroups: [], ...member.group } : null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const waiting = usePending().filter((r) => bodyOf(r).auth).length;

  const patch = {
    ...(nick !== member.nickname ? { nickname: nick } : {}),
    ...(phone !== (member.phone ?? '') ? { phone } : {}),
    ...(owner !== (member.phone_owner ?? 'self') ? { phone_owner: owner } : {}),
    ...((group?.id ?? null) !== (member.group?.id ?? null) ? { group_id: group?.id ?? null } : {}),
  };
  const ok = Object.keys(patch).length > 0 && nickOk(nick) && phoneOk(phone);

  const save = async () => {
    setBusy(true); setErr(null);
    try { setState({ member: await updateMe(patch) }); toast('저장했어요'); } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  };
  const out = async (withdraw: boolean) => {
    setBusy(true); setErr(null);
    await flush().catch(() => {}); // 못 보낸 내 기록이 있으면 먼저 보내 본다
    try {
      if (withdraw) { await deleteMe(); discardMember(member.member_id); } else await logout().catch(() => {});
      leave();
      toast(withdraw ? '탈퇴했어요' : '로그아웃했어요');
    } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  };
  const askLogout = () => Alert.alert('로그아웃할까요?', waiting ? `아직 센터로 보내지 못한 내 기록이 ${waiting}건 있어요. 다시 로그인할 때까지 보내지 않아요.` : undefined, [
    { text: '취소', style: 'cancel' }, { text: '로그아웃', onPress: () => void out(false) },
  ]);
  const askWithdraw = () => Alert.alert('정말 탈퇴할까요?', `회원 정보는 바로 지워지고, 기록은 "탈퇴회원"으로 남아요.${waiting ? ` 보내지 못한 기록 ${waiting}건은 지워져요.` : ''}`, [
    { text: '취소', style: 'cancel' }, { text: '탈퇴', style: 'destructive', onPress: () => void out(true) },
  ]);

  return (
    <Screen>
      <Card>
        <Label>내 정보</Label>
        <Sub>{member.name} · {member.gender === 'male' ? '남' : '여'} · {member.birth_date ?? `${member.birth_year}년생`}</Sub>
        <Field label="닉네임" error={nickOk(nick) ? null : '한글·영문·숫자 2~10자로 적어 주세요'}>
          <Input value={nick} onChangeText={(t) => setNick(t.replace(/\s/g, ''))} maxLength={10} autoCapitalize="none" autoCorrect={false} accessibilityLabel="닉네임" />
        </Field>
        <Field label="연락처"><Input value={formatPhone(phone)} onChangeText={(t) => setPhone(digits(t).slice(0, 11))} keyboardType="number-pad" maxLength={13} accessibilityLabel="연락처" /></Field>
        <View style={st.row}>
          <Chip title="내 번호" selected={owner === 'self'} onPress={() => setOwner('self')} />
          <Chip title="보호자 번호" selected={owner === 'guardian'} onPress={() => setOwner('guardian')} />
        </View>
        <Field label="소속 그룹"><GroupPicker groups={config.groups} value={group} onChange={setGroup} /></Field>
        {err ? <Err>{err}</Err> : null}
        <Button title="저장" disabled={!ok || busy} onPress={() => void save()} />
        <Sub>이름·생년월일을 고쳐야 하면 센터에 말씀해 주세요.</Sub>
      </Card>
      <View style={st.menuShadow}><View style={st.menu}>
        <MenuRow title="비밀번호 바꾸기" onPress={() => router.push('/auth/password')} />
        <MenuRow title="개인정보 처리방침" onPress={() => void Linking.openURL(PRIVACY_URL)} />
        <MenuRow title="로그아웃" last onPress={askLogout} />
      </View></View>
      <Card>
        <Label>회원 탈퇴</Label>
        <Sub>회원 정보는 바로 지워지고, 기록은 "탈퇴회원"으로 남아요.</Sub>
        <Button title="탈퇴하기" kind="danger" disabled={busy} onPress={askWithdraw} />
      </Card>
    </Screen>
  );
}
const st = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8 },
  menuShadow: { borderRadius: radius.lg, backgroundColor: color.card, ...shadow.card },
  menu: { borderRadius: radius.lg, overflow: 'hidden' },
});
