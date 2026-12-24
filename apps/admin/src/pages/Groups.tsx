// ADM-03 그룹 관리: 위쪽 요약 숫자 + 검색해서 찾은 그룹만 표로. 하위 그룹은 그룹을 열어서 관리
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import * as api from '../api/admin';
import type { GroupImportResult, GroupImportRow, GroupSummary } from '../api/admin';
import type { Group } from '../api/types';
import { Badge, Button, Empty, ErrorText, Field, Modal, Stat } from '../components/ui';
import { GROUP_TYPES, fmtN } from '../labels';
import { downloadGroupTemplate, readGroupFile } from '../lib/groupExcel';

type Search = { q: string; status: '' | 'active' | 'closed' };

export default function Groups() {
  const [summary, setSummary] = useState<GroupSummary | null>(null);
  const [draft, setDraft] = useState<Search>({ q: '', status: 'active' });
  const [search, setSearch] = useState<Search | null>(null);
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [openId, setOpenId] = useState<string | 'new' | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [importing, setImporting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const loadSummary = useCallback(() => { api.groupSummary().then(setSummary).catch(setError); }, []);
  const loadGroups = useCallback(() => {
    if (!search) return;
    api.listGroups({ q: search.q || undefined, status: search.status || undefined }).then(setGroups).catch(setError);
  }, [search]);
  useEffect(loadSummary, [loadSummary]);
  useEffect(loadGroups, [loadGroups]);

  const submit = (e: FormEvent) => { e.preventDefault(); setError(null); setSearch({ ...draft, q: draft.q.trim() }); };
  const refresh = () => { loadSummary(); loadGroups(); };
  const open = openId && openId !== 'new' ? groups?.find((g) => g.id === openId) ?? null : null;

  return (
    <div className="page">
      <div className="page-head">
        <h2>그룹</h2>
        <div className="row">
          <Button onClick={() => { setError(null); downloadGroupTemplate().catch(setError); }}>양식 다운로드</Button>
          <Button onClick={() => setImporting(true)}>엑셀로 등록</Button>
          <Button kind="primary" onClick={() => setOpenId('new')}>그룹 등록</Button>
        </div>
      </div>

      <div className="stats">
        <Stat label="운영 중인 그룹" value={summary ? `${fmtN(summary.group_count)}개` : '–'} sub={summary?.closed_count ? `종료 ${fmtN(summary.closed_count)}개` : undefined} />
        <Stat label="하위 그룹 (반·팀)" value={summary ? `${fmtN(summary.subgroup_count)}개` : '–'} />
        <Stat label="그룹 소속 회원" value={summary ? `${fmtN(summary.member_count)}명` : '–'} sub={summary ? `가입한 개인 회원 전체 ${fmtN(summary.all_member_count)}명` : undefined} />
      </div>

      <form className="search-bar" onSubmit={submit} role="search">
        <input className="grow" placeholder="그룹 이름이나 초성으로 찾기 (예: 야탑초, ㅇㅌㅊ)" value={draft.q}
          onChange={(e) => setDraft({ ...draft, q: e.target.value })} aria-label="그룹 찾기" />
        <select value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value as Search['status'] })} aria-label="상태">
          <option value="active">운영 중</option><option value="closed">종료</option><option value="">전체</option>
        </select>
        <Button kind="primary" type="submit">검색</Button>
      </form>
      <ErrorText error={error} />
      {notice && <div className="notice" onClick={() => setNotice(null)}>{notice}</div>}

      {!search && <Empty>그룹 이름을 넣고 검색해 주세요. 비워 두고 검색하면 모두 보여요.</Empty>}
      {search && groups?.length === 0 && <Empty>‘{search.q}’에 맞는 그룹이 없어요</Empty>}
      {search && !!groups?.length && (
        <table className="table">
          <thead><tr><th className="left">그룹</th><th className="hide-sm">종류</th><th>하위 그룹</th><th>회원</th><th className="hide-sm">기록</th><th>상태</th><th /></tr></thead>
          <tbody>
            {groups.map((g) => (
              <tr key={g.id} className="clickable" onClick={() => setOpenId(g.id)}>
                <td className="left"><strong>{g.name}</strong>{g.aliases.length > 0 && <div className="muted small">{g.aliases.join(', ')}</div>}</td>
                <td className="hide-sm">{GROUP_TYPES[g.group_type] ?? g.group_type}</td>
                <td>{fmtN(g.subgroups.filter((s) => !s.is_hidden).length)}개</td>
                <td>{fmtN(g.member_count)}명</td>
                <td className="hide-sm">{fmtN(g.activity_count)}건</td>
                <td>{g.status === 'closed' ? <Badge tone="red">종료</Badge> : <Badge tone="green">운영 중</Badge>}</td>
                <td><Button small onClick={(e) => { e.stopPropagation(); setOpenId(g.id); }}>관리</Button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {openId === 'new' && <GroupForm group={null} onClose={() => setOpenId(null)} onSaved={() => { setOpenId(null); refresh(); }} />}
      {importing && <ImportDialog onClose={() => setImporting(false)}
        onDone={(n) => { setImporting(false); setNotice(`새 그룹 ${fmtN(n)}개를 등록했어요`); refresh(); }} />}
      {open && <GroupDetail group={open} onClose={() => setOpenId(null)} onChanged={refresh}
        onRemoved={(msg) => { setOpenId(null); setNotice(msg); refresh(); }} />}
    </div>
  );
}

function GroupDetail({ group, onClose, onChanged, onRemoved }: {
  group: Group; onClose: () => void; onChanged: () => void; onRemoved: (msg: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const act = async (fn: () => Promise<unknown>) => {
    setError(null);
    try { await fn(); onChanged(); } catch (e) { setError(e); }
  };
  // 기록이 없으면 지우고, 있으면 기록을 지키려고 '종료'(숨김)로 바꾼다
  const remove = async () => {
    const ask = group.activity_count > 0
      ? `'${group.name}'에는 기록이 ${fmtN(group.activity_count)}건 있어요. 기록을 지키려고 지우지 않고 '종료'로 바꿔 숨겨요. 나중에 '운영 중'으로 되돌릴 수 있어요. 계속할까요?`
      : `'${group.name}'을(를) 지울까요? 반·팀과 일정도 함께 지워지고 되돌릴 수 없어요.`;
    if (!confirm(ask)) return;
    setError(null);
    try {
      const r = await api.deleteGroup(group.id);
      onRemoved(r.result === 'deleted' ? `'${group.name}'을(를) 지웠어요` : `기록이 있어 '${group.name}'을(를) 종료(숨김)로 바꿨어요`);
    } catch (e) { setError(e); }
  };
  if (editing) return <GroupForm group={group} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); onChanged(); }} />;

  return (
    <Modal title={group.name} onClose={onClose}
      footer={<><Button onClick={() => setEditing(true)}>이름·종류·상태 수정</Button>
        <Button kind="danger" onClick={() => void remove()}>그룹 삭제</Button><span className="grow" /><Button kind="primary" onClick={onClose}>닫기</Button></>}>
      <ErrorText error={error} />
      <dl className="kv">
        <dt>종류</dt><dd>{GROUP_TYPES[group.group_type] ?? group.group_type}</dd>
        <dt>상태</dt><dd>{group.status === 'closed' ? '종료' : '운영 중'}</dd>
        {group.aliases.length > 0 && <><dt>다른 이름</dt><dd>{group.aliases.join(', ')}</dd></>}
        <dt>회원 · 기록</dt><dd>{fmtN(group.member_count)}명 · {fmtN(group.activity_count)}건</dd>
        {group.memo && <><dt>메모</dt><dd>{group.memo}</dd></>}
      </dl>
      <h4>하위 그룹 (반·팀)</h4>
      <div className="chips">
        {group.subgroups.length === 0 && <span className="muted small">아직 없어요</span>}
        {group.subgroups.map((s) => (
          <span key={s.id} className={`chip${s.is_hidden ? ' off' : ''}`}>
            {s.name}
            {s.is_hidden
              ? <button type="button" className="link" onClick={() => act(() => api.restoreSubgroup(s.id))}>되살리기</button>
              : <button type="button" className="x" aria-label={`${s.name} 빼기`} onClick={() => {
                  if (confirm(`'${s.name}'을(를) 뺄까요? 기록이 있으면 숨김 처리돼요.`)) void act(() => api.removeSubgroup(s.id));
                }}>×</button>}
          </span>
        ))}
      </div>
      <AddSub onAdd={(names) => act(() => api.addSubgroups(group.id, names))} />
    </Modal>
  );
}

function AddSub({ onAdd }: { onAdd: (names: string[]) => void }) {
  const [v, setV] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const names = v.split(',').map((s) => s.trim()).filter(Boolean);
    if (names.length) { onAdd(names); setV(''); }
  };
  return (
    <form className="add-sub" onSubmit={submit}>
      <input value={v} onChange={(e) => setV(e.target.value)} placeholder="하위 그룹 추가 (쉼표로 여러 개)" aria-label="하위 그룹 이름" />
      <Button small type="submit" disabled={!v.trim()}>추가</Button>
    </form>
  );
}

function GroupForm({ group, onClose, onSaved }: { group: Group | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(group?.name ?? '');
  const [aliases, setAliases] = useState(group?.aliases.join(', ') ?? '');
  const [type, setType] = useState(group?.group_type ?? 'school');
  const [status, setStatus] = useState(group?.status ?? 'active');
  const [memo, setMemo] = useState(group?.memo ?? '');
  const [subs, setSubs] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const save = async () => {
    setError(null); setBusy(true);
    try {
      await api.upsertGroup({
        id: group?.id, name: name.trim(), group_type: type, status, memo: memo || null,
        aliases: aliases.split(',').map((s) => s.trim()).filter(Boolean),
        subgroups: group ? undefined : subs.split(',').map((s) => s.trim()).filter(Boolean).map((n) => ({ name: n })),
      });
      onSaved();
    } catch (e) { setError(e); } finally { setBusy(false); }
  };

  return (
    <Modal title={group ? '그룹 수정' : '그룹 등록'} onClose={onClose}
      footer={<><Button onClick={onClose}>취소</Button><Button kind="primary" disabled={!name.trim() || busy} onClick={save}>저장</Button></>}>
      <ErrorText error={error} />
      <Field label="이름"><input value={name} onChange={(e) => setName(e.target.value)} placeholder="야탑초등학교" /></Field>
      <Field label="다른 이름 (쉼표로)" hint="앱에서 찾을 때 써요. 예: 야탑초"><input value={aliases} onChange={(e) => setAliases(e.target.value)} /></Field>
      <Field label="종류"><select value={type} onChange={(e) => setType(e.target.value)}>
        {Object.entries(GROUP_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select></Field>
      {group && <Field label="상태"><select value={status} onChange={(e) => setStatus(e.target.value as 'active' | 'closed')}>
        <option value="active">운영 중</option><option value="closed">종료 (앱 목록에서 빠짐)</option>
      </select></Field>}
      {!group && <Field label="하위 그룹 (쉼표로)" hint="예: 4학년 1반, 4학년 2반. 없으면 비워 두세요"><input value={subs} onChange={(e) => setSubs(e.target.value)} /></Field>}
      <Field label="메모"><input value={memo} onChange={(e) => setMemo(e.target.value)} /></Field>
    </Modal>
  );
}

const RESULT_LABEL = { new: '새로 추가', exists: '이미 있음', invalid: '확인 필요' } as const;
const RESULT_TONE = { new: 'green', exists: 'gray', invalid: 'red' } as const;

// 엑셀로 등록: 파일 고르기 → 미리보기 → 새 그룹만 등록
function ImportDialog({ onClose, onDone }: { onClose: () => void; onDone: (added: number) => void }) {
  const [rows, setRows] = useState<GroupImportRow[] | null>(null);
  const [preview, setPreview] = useState<GroupImportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setError(null); setPreview(null); setRows(null); setBusy(true);
    try {
      const read = await readGroupFile(file);
      setRows(read);
      setPreview(await api.importGroups(read, true));
    } catch (e) { setError(e); } finally { setBusy(false); }
  };
  const save = async () => {
    if (!rows) return;
    setBusy(true); setError(null);
    try { onDone((await api.importGroups(rows, false)).added); } catch (e) { setError(e); setBusy(false); }
  };
  const count = (k: keyof typeof RESULT_LABEL) => preview?.rows.filter((r) => r.result === k).length ?? 0;
  const byRow = new Map(rows?.map((r) => [r.row, r]));

  return (
    <Modal wide title="엑셀로 그룹 등록" onClose={onClose}
      footer={<><Button onClick={onClose}>취소</Button>
        <Button kind="primary" disabled={busy || !count('new')} onClick={save}>{count('new') ? `새 그룹 ${fmtN(count('new'))}개 등록` : '등록'}</Button></>}>
      <p className="muted small">양식 파일에 적은 뒤 올려 주세요. 이미 있는 이름은 건너뛰고, 새 그룹만 등록해요.</p>
      <input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" disabled={busy}
        onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} aria-label="엑셀 파일" />
      <ErrorText error={error} />
      {busy && !preview && <p className="muted">읽는 중…</p>}
      {preview && (
        <>
          <div className="row">
            <Badge tone="green">새로 추가 {fmtN(count('new'))}</Badge>
            <Badge tone="gray">이미 있음 {fmtN(count('exists'))}</Badge>
            <Badge tone="red">확인 필요 {fmtN(count('invalid'))}</Badge>
          </div>
          <table className="table">
            <thead><tr><th>줄</th><th className="left">그룹 이름</th><th>유형</th><th className="left">하위 그룹</th><th>결과</th></tr></thead>
            <tbody>
              {preview.rows.map((r) => {
                const src = byRow.get(r.row);
                return (
                  <tr key={r.row} className={r.result === 'new' ? '' : 'dim'}>
                    <td>{r.row}</td>
                    <td className="left">{r.name || <span className="muted">(비어 있음)</span>}</td>
                    <td>{src ? GROUP_TYPES[src.group_type] ?? (src.group_type || '-') : '-'}</td>
                    <td className="left small">{src?.subgroups.join(', ') || '-'}</td>
                    <td><Badge tone={RESULT_TONE[r.result]}>{RESULT_LABEL[r.result]}</Badge>
                      {r.reason && <div className="muted small">{r.reason}</div>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      )}
    </Modal>
  );
}
