// APP-03 개인 프로필 만들기 (프로토타입: 로그인 없이 폰에 회원 토큰 저장)
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, TextInput, View } from 'react-native';
import { GroupPicker } from '../../components/GroupPicker';
import { Button, Card, Check, Chip, Label, Screen, Sub } from '../../components/ui';
import { createMember } from '../../lib/api/client';
import { setState, useStore } from '../../lib/store';
import { color, radius } from '../../lib/theme';
import type { Group } from '../../lib/types';

export default function Profile() {
  const config = useStore((s) => s.config);
  const [nickname, setNickname] = useState('');
  const [gender, setGender] = useState<'male' | 'female' | null>(null);
  const [age, setAge] = useState('');
  const [group, setGroup] = useState<Group | null>(null);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!config) return <Screen><Sub>불러오는 중…</Sub></Screen>;

  const ageN = Number(age);
  const nickOk = /^[가-힣a-zA-Z0-9]{2,10}$/.test(nickname);
  const ok = nickOk && gender && ageN >= 5 && ageN <= 100 && agree;

  const save = async () => {
    if (!gender) return;
    setBusy(true);
    try {
      const member = await createMember({ nickname, gender, age: ageN, group_id: group?.id ?? null }, config.consent.version);
      setState({ member });
      router.replace(member.guardian_required ? '/personal/guardian' : '/personal');
    } catch (e) {
      Alert.alert('저장하지 못했어요', e instanceof Error ? e.message : '');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen footer={<Button title="시작하기" disabled={!ok || busy} onPress={save} />}>
      <Card>
        <Label>닉네임</Label>
        <TextInput value={nickname} onChangeText={setNickname} maxLength={10} placeholder="2~10자, 순위에 보여요" style={st.input} placeholderTextColor={color.sub} />
        {nickname && !nickOk ? <Sub>한글·영문·숫자 2~10자로 적어 주세요</Sub> : null}
      </Card>
      <Card>
        <Label>성별</Label>
        <View style={st.row}>
          <Chip title="남자" selected={gender === 'male'} onPress={() => setGender('male')} />
          <Chip title="여자" selected={gender === 'female'} onPress={() => setGender('female')} />
        </View>
      </Card>
      <Card>
        <Label>나이</Label>
        <TextInput value={age} onChangeText={(t) => setAge(t.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={3} placeholder="예: 12" style={st.input} placeholderTextColor={color.sub} />
        {ageN > 0 && ageN < 14 ? <Sub>만 14세 미만은 보호자 동의가 필요해요. 다음 화면에서 안내할게요.</Sub> : null}
      </Card>
      <Card>
        <Label>소속 그룹 (선택)</Label>
        <GroupPicker groups={config.groups} value={group} onChange={setGroup} />
      </Card>
      <Card>
        <Check checked={agree} onToggle={() => setAgree(!agree)}>닉네임·성별·나이·소속 그룹·활동 기록·사진을 모으는 데 동의해요</Check>
      </Card>
    </Screen>
  );
}

const st = StyleSheet.create({
  input: { minHeight: 52, borderWidth: 1, borderColor: color.line, borderRadius: radius.md, backgroundColor: '#fff', paddingHorizontal: 14, fontSize: 17, color: color.text },
  row: { flexDirection: 'row', gap: 8 },
});
