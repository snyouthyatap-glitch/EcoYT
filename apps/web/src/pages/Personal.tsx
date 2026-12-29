// 개인 홈 · 보호자 동의 · 설정
import QRCode from 'qrcode';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { deleteMe, getDashboard, getMe, logout, requestGuardianLink, updateMe, type Dashboard } from '../lib/api';
import { getState, leavingMember, newSession, setState, useStore } from '../lib/store';
import type { Group } from '../lib/types';
import { Button, Card, Chip, Confirm, errText, Field, GroupPicker, Label, MenuRow, Screen, Sub, toast } from '../ui';
import { formatPhone, phoneOk } from './Auth';
import { PendingBanner, usePending } from './Outbox';
import { flush } from '../lib/upload';

export function PersonalHome() {
  const nav = useNavigate();
  const member = useStore((s) => s.member)!;
  const [dash, setDash] = useState<Dashboard | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    getDashboard().then((d) => { if (alive) { setDash(d); setFailed(false); } }).catch(() => alive && setFailed(true));
    getMe().then((m) => alive && setState({ member: m })).catch(() => {});
    return () => { alive = false; };
  }, []);

  const month = Number((dash?.month ?? '').slice(5)) || new Date().getMonth() + 1;
  const p = dash?.plogging, z = dash?.zero_recipe;
  const startPlog = () => { setState({ session: newSession({ type: 'personal' }), points: [] }); nav('/plog/start'); };

  return (
    <Screen title="지구롭게" onBack={() => nav('/', { replace: true })} footer={
      <div className="row" style={{ flexWrap: 'nowrap' }}>
        <Button className="grow" onClick={startPlog}>데이터 플로깅</Button>
        <Button className="grow" kind="secondary" onClick={() => nav('/zero')}>제로 레시피</Button>
      </div>
    }>
      <div>
        <p className="hello">{member.nickname}님, 반가워요</p>
        <Sub>{member.group ? member.group.name : '소속 그룹 없음'}</Sub>
      </div>
      <button type="button" className="hero-card" onClick={() => nav('/records/me')} aria-label="내 기록 보기">
        <span className="k">{month}월 내 플로깅</span>
        <span className="big">
          <span>{p ? p.count : '–'}<small>번</small></span>
          <span>{p ? p.items.toLocaleString() : '–'}<small>개</small></span>
          <span>{p ? Number(p.weight_kg).toFixed(1) : '–'}<small>kg</small></span>
        </span>
        <span className="k" style={{ fontWeight: 500 }}>지금까지 줄인 탄소 <b className="num" style={{ color: '#fff' }}>{dash ? `${Number(dash.carbon_total_kg).toFixed(1)}kg` : '–'}</b></span>
      </button>
      <div className="minis">
        <Mini label="제로 레시피" value={z ? `${z.points}점` : '–'} sub={z ? `실천 ${z.count}번` : ''} onClick={() => nav('/zero')} />
        <Mini label="이달의 미션" value={!dash ? '–' : !dash.mission ? '없음' : dash.mission.done ? '완료' : '아직'} sub={dash?.mission?.title ?? ''}
          done={!!dash?.mission?.done} onClick={() => nav('/zero')} />
        <Mini label="내 순위" value={dash?.rank ? `${dash.rank.rank}위` : '–'} sub={dash?.rank ? `${dash.rank.total}명 중` : '이번 달 기록 없음'} onClick={() => nav('/ranking')} />
      </div>
      {dash && (dash.status.pending > 0 || dash.status.rejected > 0) ? (
        <button type="button" className="notice warn row" style={{ width: '100%', textAlign: 'left', minHeight: 48 }} onClick={() => nav('/records/me')}>
          <span className="grow num">
            {dash.status.pending > 0 ? <>승인 기다리는 기록 <b>{dash.status.pending}건</b></> : null}
            {dash.status.pending > 0 && dash.status.rejected > 0 ? ' · ' : null}
            {dash.status.rejected > 0 ? <span style={{ color: 'var(--danger)' }}>반려 <b>{dash.status.rejected}건</b></span> : null}
          </span><span aria-hidden>›</span>
        </button>
      ) : null}
      <PendingBanner />
      {failed ? <Sub>숫자를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.</Sub> : null}
      <nav className="menu">
        <MenuRow title="그룹 기록 찾기" sub={member.group ? `우리 그룹: ${member.group.name}` : '학교·단체의 기록을 찾아봐요'}
          onClick={() => nav(member.group ? `/records/group?id=${member.group.id}` : '/records/group')} />
        <MenuRow title="순위" sub="그룹·개인 순위" onClick={() => nav('/ranking')} />
        <MenuRow title="내 기록" sub="지난 활동과 승인 상태" onClick={() => nav('/records/me')} />
        <MenuRow title="사용법" onClick={() => nav('/howto')} />
        <MenuRow title="설정" sub="내 정보, 비밀번호, 로그아웃" onClick={() => nav('/settings')} />
      </nav>
    </Screen>
  );
}

function Mini({ label, value, sub, done, onClick }: { label: string; value: string; sub: string; done?: boolean; onClick: () => void }) {
  return (
    <button type="button" className="mini" onClick={onClick} aria-label={`${label} ${value}`}>
      <span className="k">{label}</span>
      <span className="v" style={done ? { color: 'var(--green)' } : undefined}>{value}</span>
      <span className="s">{sub}</span>
    </button>
  );
}

/** 만 14세 미만 보호자 동의. QR을 보호자 폰으로 찍거나 링크를 보내 동의 */
export function Guardian() {
  const nav = useNavigate();
  const [link, setLink] = useState<{ consent_url: string; expires_at: string } | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());

  const makeLink = useCallback(async () => {
    setError(null);
    try {
      const l = await requestGuardianLink();
      setLink(l);
      setQr(await QRCode.toDataURL(l.consent_url, { width: 440, margin: 1, color: { dark: '#1B2620' } }));
    } catch (e) { setError(errText(e, '링크를 만들지 못했어요')); }
  }, []);

  useEffect(() => {
    void makeLink();
    // 5초마다 보호자가 동의했는지 확인
    const t = setInterval(async () => {
      setNow(Date.now());
      try {
        const me = await getMe();
        if (!me.guardian_required) { clearInterval(t); setState({ member: me }); toast('보호자가 동의했어요'); nav('/me', { replace: true }); }
      } catch { /* 인터넷이 끊겨도 계속 확인 */ }
    }, 5000);
    return () => clearInterval(t);
  }, [makeLink, nav]);

  const expired = !!link && new Date(link.expires_at).getTime() < now;
  const share = async () => {
    if (!link) return;
    const text = '지구롭게 데이터플로깅 보호자 동의 부탁드려요';
    if (navigator.share) { try { await navigator.share({ title: '보호자 동의', text, url: link.consent_url }); return; } catch { return; } }
    await navigator.clipboard?.writeText(link.consent_url).catch(() => {});
    toast('링크를 복사했어요. 보호자에게 보내 주세요');
  };

  return (
    <Screen title="보호자 동의" onBack={() => nav('/', { replace: true })}>
      <Card>
        <Label>보호자에게 동의를 받아 주세요</Label>
        <Sub>만 14세 미만은 보호자가 직접 동의해야 기록을 남길 수 있어요. 보호자 폰 카메라로 아래 QR을 찍거나, 링크를 보내 주세요.</Sub>
        <div className="qr">
          {qr && !expired ? <img src={qr} alt="보호자 동의 QR" /> : <Sub>{error ?? (expired ? '링크 시간이 지났어요' : '링크를 만드는 중…')}</Sub>}
        </div>
        {link && !expired ? <Sub>{new Date(link.expires_at).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}까지 쓸 수 있어요</Sub> : null}
        {link && !expired ? <Button kind="secondary" onClick={share}>링크 보내기</Button> : null}
        {expired || error ? <Button onClick={makeLink}>링크 다시 만들기</Button> : null}
      </Card>
      <Sub>보호자가 동의하면 자동으로 다음 화면으로 넘어가요.</Sub>
      <Button kind="ghost" onClick={async () => {
        await logout().catch(() => {});
        leavingMember.current = true; setState({ member: null });
        await nav('/', { replace: true }); setTimeout(() => { leavingMember.current = false; }, 300);
      }}>다른 계정으로 로그인 (로그아웃)</Button>
    </Screen>
  );
}

export function Settings() {
  const nav = useNavigate();
  const member = useStore((s) => s.member)!;
  const config = useStore((s) => s.config);
  const [nick, setNick] = useState(member.nickname);
  const [phone, setPhone] = useState(member.phone ?? '');
  const [owner, setOwner] = useState<'self' | 'guardian'>(member.phone_owner ?? 'self');
  // 지금 소속을 그대로 시작값으로 (운영이 끝난 그룹이라 설정 목록에 없어도 사라지지 않게)
  const [group, setGroup] = useState<Pick<Group, 'id' | 'name'> | null>(member.group);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<'logout' | 'withdraw' | null>(null);

  const patch = {
    ...(nick !== member.nickname ? { nickname: nick } : {}),
    ...(phone !== (member.phone ?? '') ? { phone } : {}),
    ...(owner !== (member.phone_owner ?? 'self') ? { phone_owner: owner } : {}),
    ...((group?.id ?? null) !== (member.group?.id ?? null) ? { group_id: group?.id ?? null } : {}),
  };
  const changed = Object.keys(patch).length > 0;
  const ok = /^[가-힣a-zA-Z0-9]{2,10}$/.test(nick) && phoneOk(phone);

  const save = async () => {
    setBusy(true);
    try {
      const m = await updateMe(patch);
      setState({ member: m }); toast('저장했어요');
    } catch (e) { toast(errText(e)); } finally { setBusy(false); }
  };
  const pending = usePending().filter((r) => r.body.auth);
  const out = async (withdraw: boolean) => {
    setAsk(null);
    await flush().catch(() => {}); // 못 보낸 내 기록이 있으면 먼저 보내 본다
    try { if (withdraw) await deleteMe(); else await logout(); } catch (e) { if (withdraw) { toast(errText(e)); return; } }
    leavingMember.current = true;
    // 진행 중인 개인 기록은 버린다 (그룹 기록은 로그인과 상관없음)
    if (getState().session?.entry.type === 'personal') setState({ session: null, points: [] });
    setState({ member: null });
    await nav('/', { replace: true });
    setTimeout(() => { leavingMember.current = false; }, 300);
    toast(withdraw ? '탈퇴했어요' : '로그아웃했어요');
  };

  return (
    <Screen title="설정">
      <Card>
        <Label>내 정보</Label>
        <Sub>{member.name} · {member.gender === 'male' ? '남' : '여'} · {member.birth_date ?? `${member.birth_year}년생`}</Sub>
        <Field label="닉네임"><input className="input" value={nick} onChange={(e) => setNick(e.target.value.replace(/\s/g, ''))} maxLength={10} /></Field>
        <Field label="연락처"><input className="input num" type="tel" inputMode="numeric" value={formatPhone(phone)} onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))} /></Field>
        <div className="row">
          <Chip title="내 번호" selected={owner === 'self'} onClick={() => setOwner('self')} />
          <Chip title="보호자 번호" selected={owner === 'guardian'} onClick={() => setOwner('guardian')} />
        </div>
        <div className="field"><span>소속 그룹</span>
          {group && !config?.groups.some((g) => g.id === group.id)
            ? <button type="button" className="picked" onClick={() => setGroup(null)}><b>{group.name}</b><span>바꾸기</span></button>
            : config ? <GroupPicker groups={config.groups} value={config.groups.find((g) => g.id === group?.id) ?? null} onChange={setGroup} /> : null}
        </div>
        <Button disabled={!changed || !ok || busy} onClick={save}>저장</Button>
        <Sub>이름·생년월일을 고쳐야 하면 센터에 말씀해 주세요.</Sub>
      </Card>
      <nav className="menu">
        <MenuRow title="비밀번호 바꾸기" onClick={() => nav('/password')} />
        <MenuRow title="개인정보 처리방침" onClick={() => window.open('./privacy.html', '_blank', 'noopener')} />
        <MenuRow title="로그아웃" onClick={() => setAsk('logout')} />
      </nav>
      <Card>
        <Label>회원 탈퇴</Label>
        <Sub>회원 정보는 바로 지워지고, 기록은 "탈퇴회원"으로 남아요.</Sub>
        <Button kind="danger" onClick={() => setAsk('withdraw')}>탈퇴하기</Button>
      </Card>
      <Confirm open={ask === 'logout'} title="로그아웃할까요?"
        body={pending.length ? `아직 센터로 보내지 못한 내 기록이 ${pending.length}건 있어요. 로그아웃하면 다시 로그인할 때까지 보내지 않아요.` : undefined}
        ok="로그아웃" onOk={() => out(false)} onCancel={() => setAsk(null)} />
      <Confirm open={ask === 'withdraw'} title="정말 탈퇴할까요?" body='회원 정보는 바로 지워지고, 기록은 "탈퇴회원"으로 남아요.' ok="탈퇴" danger
        onOk={() => out(true)} onCancel={() => setAsk(null)} />
    </Screen>
  );
}
