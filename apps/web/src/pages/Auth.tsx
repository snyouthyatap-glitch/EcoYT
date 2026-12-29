// 로그인 · 회원가입 · 비밀번호 바꾸기 (수정목록 #9)
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ApiError, changePassword, login, signup } from '../lib/api';
import { localDate } from '../lib/date';
import { setState, useStore } from '../lib/store';
import type { Group, Member } from '../lib/types';
import { Button, Card, Check, Chip, errText, Field, GroupPicker, Password, Screen, Sub, toast } from '../ui';

const NICK = /^[가-힣a-zA-Z0-9]{2,10}$/;
const NAME = /^[가-힣a-zA-Z ]{2,20}$/;
const digits = (s: string) => s.replace(/\D/g, '');
export const phoneOk = (s: string) => /^01[0-9]{8,9}$/.test(digits(s));
export const pwOk = (s: string) => s.length >= 6 && s.length <= 64;

/** 010-1234-5678 꼴로 보이게 */
export function formatPhone(s: string) {
  const d = digits(s).slice(0, 11);
  if (d.length < 4) return d;
  if (d.length < 8) return `${d.slice(0, 3)}-${d.slice(3)}`;
  return `${d.slice(0, 3)}-${d.slice(3, d.length - 4)}-${d.slice(-4)}`;
}

/** 만 나이 */
export function ageOf(birth: string, today = new Date()) {
  const [y, m, d] = birth.split('-').map(Number);
  let a = today.getFullYear() - y;
  if (today.getMonth() + 1 < m || (today.getMonth() + 1 === m && today.getDate() < d)) a--;
  return a;
}

export function afterLogin(m: Member): string {
  setState({ member: m });
  if (m.must_change_password) return '/password';
  if (m.guardian_required) return '/guardian';
  return '/me';
}

export function Login() {
  const nav = useNavigate();
  const [phone, setPhone] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [choose, setChoose] = useState<{ member_id: string; nickname: string }[] | null>(null);

  const go = async (memberId?: string) => {
    setBusy(true); setErr(null);
    try {
      const r = await login(digits(phone), pw, memberId);
      if ('choose' in r) { setChoose(r.choose); return; }
      nav(afterLogin(r.member), { replace: true });
    } catch (e) {
      setErr(e instanceof ApiError && e.code === 'LOGIN_FAILED' ? '연락처나 비밀번호가 맞지 않아요' : errText(e));
    } finally { setBusy(false); }
  };

  if (choose) {
    return (
      <Screen title="누구로 로그인할까요?" onBack={() => setChoose(null)}>
        <Sub>이 연락처와 비밀번호를 쓰는 사람이 여럿이에요. 내 닉네임을 골라 주세요.</Sub>
        {choose.map((c) => <Button key={c.member_id} kind="secondary" disabled={busy} onClick={() => go(c.member_id)}>{c.nickname}</Button>)}
        {err ? <p className="err">{err}</p> : null}
      </Screen>
    );
  }

  const ok = phoneOk(phone) && pwOk(pw);
  return (
    <Screen title="로그인" footer={<>
      <Button type="submit" form="login" disabled={!ok || busy}>{busy ? '확인 중…' : '로그인'}</Button>
      <Button kind="secondary" onClick={() => nav('/signup')}>처음이에요 (회원가입)</Button>
    </>}>
      <form id="login" onSubmit={(e) => { e.preventDefault(); if (ok && !busy) void go(); }} style={{ display: 'contents' }}>
        <Card>
          <Field label="연락처">
            <input className="input num" type="tel" inputMode="numeric" autoComplete="tel" value={formatPhone(phone)}
              onChange={(e) => setPhone(digits(e.target.value))} placeholder="010-0000-0000" />
          </Field>
          <Field label="비밀번호">
            <Password value={pw} onChange={setPw} autoComplete="current-password" placeholder="6자 이상" />
          </Field>
          {err ? <p className="err" role="alert">{err}</p> : null}
        </Card>
      </form>
      <div className="notice info">비밀번호를 잊었다면 야탑유스센터에 연락해 주세요. 임시 비밀번호를 문자로 보내 드려요.</div>
      <Sub>휴대폰이 없는 어린이는 보호자 연락처로 가입하고 로그인해요.</Sub>
    </Screen>
  );
}

export function Signup() {
  const nav = useNavigate();
  const config = useStore((s) => s.config);
  const [f, setF] = useState({ name: '', gender: null as 'male' | 'female' | null, birth: '', phone: '', owner: 'self' as 'self' | 'guardian', nickname: '', pw: '', pw2: '' });
  const [group, setGroup] = useState<Group | null>(null);
  const [agree, setAgree] = useState(false);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<{ msg: string; field?: string } | null>(null);
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  if (!config) return <Screen title="회원가입"><Sub>불러오는 중…</Sub></Screen>;

  const today = localDate();
  const age = f.birth ? ageOf(f.birth) : null;
  const birthOk = !!f.birth && f.birth <= today && age !== null && age >= 3 && age <= 110;
  const v = {
    name: NAME.test(f.name.trim()), nickname: NICK.test(f.nickname), phone: phoneOk(f.phone), pw: pwOk(f.pw), pw2: f.pw === f.pw2,
  };
  const ok = v.name && !!f.gender && birthOk && v.phone && v.nickname && v.pw && v.pw2 && agree;

  const save = async () => {
    if (!f.gender) return;
    setBusy(true); setErr(null);
    try {
      const m = await signup({
        name: f.name.trim(), gender: f.gender, birth_date: f.birth, phone: digits(f.phone), phone_owner: f.owner,
        nickname: f.nickname, password: f.pw, group_id: group?.id ?? null, consent_version: config.consent.version,
      });
      toast('가입했어요');
      nav(afterLogin(m), { replace: true });
    } catch (e) {
      if (e instanceof ApiError && e.code === 'ALREADY_MEMBER') setErr({ msg: '이미 가입된 회원이에요. 로그인해 주세요.' });
      else setErr({ msg: errText(e), field: e instanceof ApiError ? e.field : undefined });
    } finally { setBusy(false); }
  };
  const fieldErr = (k: string, show: boolean, msg: string) => (err?.field === k ? err.msg : show ? msg : null);

  return (
    <Screen title="회원가입" footer={<Button disabled={!ok || busy} onClick={save}>{busy ? '저장 중…' : '가입하기'}</Button>}>
      <Card>
        <Field label="이름" error={fieldErr('name', !!f.name && !v.name, '한글·영문 2~20자로 적어 주세요')}>
          <input className="input" value={f.name} onChange={(e) => set({ name: e.target.value })} autoComplete="name" maxLength={20} placeholder="홍길동" />
        </Field>
        <div className="field"><span>성별</span>
          <div className="row"><Chip title="남자" selected={f.gender === 'male'} onClick={() => set({ gender: 'male' })} /><Chip title="여자" selected={f.gender === 'female'} onClick={() => set({ gender: 'female' })} /></div>
        </div>
        <Field label="생년월일" error={fieldErr('birth_date', !!f.birth && !birthOk, '생년월일을 확인해 주세요')}>
          <input className="input num" type="date" value={f.birth} max={today} min="1910-01-01" onChange={(e) => set({ birth: e.target.value })} autoComplete="bday" />
        </Field>
        {age !== null && birthOk && age < 14 ? <div className="notice warn">만 14세 미만은 가입한 뒤 보호자 동의가 필요해요. 다음 화면에서 안내할게요.</div> : null}
      </Card>
      <Card>
        <Field label="연락처 (로그인할 때 써요)" error={fieldErr('phone', f.phone.length >= 10 && !v.phone, '010으로 시작하는 휴대폰 번호를 적어 주세요')}>
          <input className="input num" type="tel" inputMode="numeric" autoComplete="tel" value={formatPhone(f.phone)} onChange={(e) => set({ phone: digits(e.target.value) })} placeholder="010-0000-0000" />
        </Field>
        <div className="row">
          <Chip title="내 번호" selected={f.owner === 'self'} onClick={() => set({ owner: 'self' })} />
          <Chip title="보호자 번호" selected={f.owner === 'guardian'} onClick={() => set({ owner: 'guardian' })} />
        </div>
        <Sub>휴대폰이 없으면 보호자 번호를 적어요. 형제자매가 같은 번호를 써도 돼요.</Sub>
      </Card>
      <Card>
        <Field label="닉네임 (순위에 보여요)" error={fieldErr('nickname', !!f.nickname && !v.nickname, '한글·영문·숫자 2~10자로 적어 주세요')}>
          <input className="input" value={f.nickname} onChange={(e) => set({ nickname: e.target.value.replace(/\s/g, '') })} maxLength={10} placeholder="2~10자" autoComplete="nickname" />
        </Field>
        <Field label="비밀번호" error={fieldErr('password', !!f.pw && !v.pw, '6자 이상으로 적어 주세요')}>
          <Password value={f.pw} onChange={(pw) => set({ pw })} autoComplete="new-password" placeholder="6자 이상" />
        </Field>
        <Field label="비밀번호 확인" error={f.pw2 && !v.pw2 ? '비밀번호가 서로 달라요' : null}>
          <Password value={f.pw2} onChange={(pw2) => set({ pw2 })} autoComplete="new-password" placeholder="한 번 더" invalid={!!f.pw2 && !v.pw2} />
        </Field>
      </Card>
      <Card>
        <h2 className="label">소속 그룹 (선택)</h2>
        <GroupPicker groups={config.groups} value={group} onChange={setGroup} />
      </Card>
      <Card>
        <Check checked={agree} onToggle={() => setAgree(!agree)}>이름·성별·생년월일·연락처·닉네임·활동 기록·사진을 모으는 데 동의해요</Check>
        <Sub>이름과 연락처는 센터 관리자만 봐요. 순위와 기록에는 닉네임만 보여요.</Sub>
        {more ? <p className="sub" style={{ whiteSpace: 'pre-wrap' }}>{config.consent.text}</p> : null}
        <Button kind="ghost" onClick={() => setMore(!more)}>{more ? '접기' : '자세히 보기'}</Button>
        <a className="sub" href="./privacy.html" target="_blank" rel="noopener">개인정보 처리방침</a>
      </Card>
      {err && !err.field ? <p className="err" role="alert">{err.msg}{err.msg.includes('로그인') ? <> <Link to="/login" replace>로그인하기</Link></> : null}</p> : null}
    </Screen>
  );
}

/** 임시 비밀번호로 들어왔으면 반드시 새 비밀번호를 정한다. 설정에서 바꿀 때도 같은 화면 */
export function ChangePassword() {
  const nav = useNavigate();
  const member = useStore((s) => s.member);
  const forced = !!member?.must_change_password;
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
      nav(forced ? afterLogin(m) : (setState({ member: m }), '/me'), { replace: true });
    } catch (e) {
      setErr(e instanceof ApiError && e.code === 'LOGIN_FAILED' ? '지금 비밀번호가 맞지 않아요' : errText(e));
    } finally { setBusy(false); }
  };

  return (
    <Screen title="비밀번호 바꾸기" back={!forced} footer={<Button disabled={!ok || busy} onClick={save}>{busy ? '저장 중…' : '저장'}</Button>}>
      {forced ? <div className="notice warn">임시 비밀번호로 로그인했어요. 새 비밀번호를 정해 주세요.</div> : null}
      <Card>
        {!forced ? <Field label="지금 비밀번호"><Password value={cur} onChange={setCur} autoComplete="current-password" /></Field> : null}
        <Field label="새 비밀번호" error={pw && !pwOk(pw) ? '6자 이상으로 적어 주세요' : null}>
          <Password value={pw} onChange={setPw} autoComplete="new-password" placeholder="6자 이상" />
        </Field>
        <Field label="새 비밀번호 확인" error={pw2 && pw !== pw2 ? '비밀번호가 서로 달라요' : null}>
          <Password value={pw2} onChange={setPw2} autoComplete="new-password" invalid={!!pw2 && pw !== pw2} />
        </Field>
        {err ? <p className="err" role="alert">{err}</p> : null}
      </Card>
    </Screen>
  );
}
