// ADM-08 회원 (센터 관리자만): 이름·닉네임·연락처로 찾기, 비밀번호 초기화 (수정목록 #9)
// 이름과 연락처는 이 화면에서만 보인다. 순위·기록·강사 화면에는 닉네임만
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import * as api from '../api/admin';
import type { MemberRow } from '../api/admin';
import { Badge, Button, Empty, ErrorText, Modal } from '../components/ui';
import { fmtN } from '../labels';

const PAGE_SIZE = 20;
const phoneText = (p: string | null) => (!p ? '-' : p.length === 11 ? `${p.slice(0, 3)}-${p.slice(3, 7)}-${p.slice(7)}` : `${p.slice(0, 3)}-${p.slice(3, 6)}-${p.slice(6)}`);
const dateText = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' }) : '-');

export default function Members() {
  const [draft, setDraft] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ total: number; rows: MemberRow[] } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [target, setTarget] = useState<MemberRow | null>(null);

  const load = useCallback(() => {
    setError(null);
    api.listMembers({ q: q || undefined, page, page_size: PAGE_SIZE }).then(setData).catch(setError);
  }, [q, page]);
  useEffect(load, [load]);

  const submit = (e: FormEvent) => { e.preventDefault(); setPage(1); setQ(draft.trim()); };
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE_SIZE));

  return (
    <div className="page">
      <div className="page-head"><h2>회원</h2></div>
      <p className="muted small">개인으로 가입한 회원이에요. 이름과 연락처는 센터 관리자만 볼 수 있어요. 비밀번호를 잊은 회원은 [비밀번호 초기화]로 임시 비밀번호를 만들어 문자로 보내 주세요.</p>
      <form className="search-bar" onSubmit={submit} role="search">
        <input className="grow" placeholder="이름, 닉네임, 연락처(숫자 3자리 이상)로 찾기" value={draft} onChange={(e) => setDraft(e.target.value)} aria-label="회원 찾기" />
        <Button kind="primary" type="submit">검색</Button>
      </form>
      <ErrorText error={error} />
      {!data ? <p className="muted">불러오는 중…</p> : data.rows.length === 0 ? <Empty>{q ? '찾는 회원이 없어요.' : '아직 가입한 회원이 없어요.'}</Empty> : (
        <>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>이름</th><th>닉네임</th><th>연락처</th><th>성별</th><th>생년월일</th><th>소속 그룹</th><th>기록</th><th>가입일</th><th>상태</th><th></th></tr></thead>
              <tbody>
                {data.rows.map((m) => (
                  <tr key={m.id}>
                    <td className="strong">{m.name ?? '-'}</td>
                    <td>{m.nickname}</td>
                    <td>{phoneText(m.phone)}{m.phone_owner === 'guardian' ? <span className="muted small"> (보호자)</span> : null}</td>
                    <td>{m.gender === 'male' ? '남' : '여'}</td>
                    <td>{m.birth_date ?? (m.birth_year ? `${m.birth_year}년생` : '-')}</td>
                    <td className="left">{m.group_name ?? '-'}</td>
                    <td>{fmtN(m.activity_count)}건</td>
                    <td>{dateText(m.created_at)}</td>
                    <td>
                      {!m.has_login ? <Badge>예전 회원</Badge>
                        : m.must_change_password ? <Badge tone="yellow">임시 비밀번호</Badge>
                        : m.guardian_required && !m.guardian_consent_at ? <Badge tone="yellow">보호자 동의 전</Badge>
                        : <Badge tone="green">정상</Badge>}
                    </td>
                    <td className="actions"><Button small disabled={!m.has_login} onClick={() => setTarget(m)}>비밀번호 초기화</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="pager">
            <span className="muted">전체 {fmtN(data.total)}명</span>
            <Button small disabled={page <= 1} onClick={() => setPage(page - 1)}>이전</Button>
            <span>{page} / {pages}</span>
            <Button small disabled={page >= pages} onClick={() => setPage(page + 1)}>다음</Button>
          </div>
        </>
      )}
      {target && <ResetDialog member={target} onClose={() => { setTarget(null); load(); }} />}
    </div>
  );
}

function ResetDialog({ member, onClose }: { member: MemberRow; onClose: () => void }) {
  const [temp, setTemp] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [copied, setCopied] = useState(false);
  const message = temp ? `[지구롭게] ${member.nickname}님의 임시 비밀번호는 ${temp} 입니다. 로그인하면 새 비밀번호를 정해 주세요. (3일 안에 로그인해 주세요)` : '';

  const reset = async () => {
    setBusy(true); setError(null);
    try { setTemp((await api.resetMemberPassword(member.id)).temp_password); } catch (e) { setError(e); } finally { setBusy(false); }
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(message); setCopied(true); } catch { setCopied(false); }
  };

  return (
    <Modal title="비밀번호 초기화" onClose={onClose} footer={temp
      ? <Button kind="primary" onClick={onClose}>닫기</Button>
      : <><Button onClick={onClose}>취소</Button><Button kind="primary" disabled={busy} onClick={reset}>초기화</Button></>}>
      {!temp ? (
        <>
          <p><b>{member.name ?? member.nickname}</b> ({member.nickname}, {phoneText(member.phone)}) 회원의 비밀번호를 초기화할까요?</p>
          <p className="muted small">임시 비밀번호가 만들어지고, 이 회원의 모든 기기에서 로그아웃돼요. 임시 비밀번호는 3일 동안 쓸 수 있고, 로그인하면 새 비밀번호를 정하게 돼요.</p>
        </>
      ) : (
        <>
          <p>임시 비밀번호</p>
          <p className="temp-pw" aria-live="polite">{temp}</p>
          <p className="muted small">이 창을 닫으면 다시 볼 수 없어요. 아래 문구를 복사해 {phoneText(member.phone)}{member.phone_owner === 'guardian' ? ' (보호자)' : ''}로 문자를 보내 주세요.</p>
          <textarea readOnly value={message} rows={3} style={{ width: '100%' }} onFocus={(e) => e.target.select()} />
          <Button onClick={copy}>{copied ? '복사했어요' : '문자 문구 복사'}</Button>
        </>
      )}
      <ErrorText error={error} />
    </Modal>
  );
}
