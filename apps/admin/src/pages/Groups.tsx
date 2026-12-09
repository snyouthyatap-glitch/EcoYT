// ADM-03 그룹 관리 (직접 등록. 엑셀 등록은 나중)
import { useCallback, useEffect, useState } from 'react';
import * as api from '../api/admin';
import type { Group } from '../api/types';
import { Badge, Button, Card, Empty, ErrorText, Field, Modal } from '../components/ui';
import { GROUP_TYPES, fmtN } from '../labels';

export default function Groups() {
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<'' | 'active' | 'closed'>('active');
  const [editing, setEditing] = useState<Group | 'new' | null>(null);
  const [error, setError] = useState<unknown>(null);

  const load = useCallback(() => {
    api.listGroups({ q: q || undefined, status: status || undefined }).then(setGroups).catch(setError);
  }, [q, status]);
  useEffect(load, [load]);

  const act = async (fn: () => Promise<unknown>) => {
    setError(null);
    try { await fn(); load(); } catch (e) { setError(e); }
  };

  return (
    <div className="page">
      <div className="page-head">
        <h2>그룹</h2>
        <Button kind="primary" onClick={() => setEditing('new')}>그룹 등록</Button>
      </div>
      <div className="filters">
        <input placeholder="이름·초성으로 찾기 (예: ㅇㅌㅊ)" value={q} onChange={(e) => setQ(e.target.value)} aria-label="찾기" />
        <select value={status} onChange={(e) => setStatus(e.target.value as typeof status)} aria-label="상태">
          <option value="active">운영 중</option><option value="closed">종료</option><option value="">전체</option>
        </select>
      </div>
      <ErrorText error={error} />
      {groups?.length === 0 && <Empty>그룹이 없어요</Empty>}
      <div className="group-list">
        {groups?.map((g) => (
          <Card key={g.id}
            title={<>{g.name} <Badge>{GROUP_TYPES[g.group_type] ?? g.group_type}</Badge>{g.status === 'closed' && <Badge tone="red">종료</Badge>}</>}
            actions={<Button small onClick={() => setEditing(g)}>수정</Button>}>
            <div className="muted small">
              {g.aliases.length > 0 && <>다른 이름: {g.aliases.join(', ')} · </>}기록 {fmtN(g.activity_count)}건{g.memo && <> · {g.memo}</>}
            </div>
            <div className="chips">
              {g.subgroups.map((s) => (
                <span key={s.id} className={`chip${s.is_hidden ? ' off' : ''}`}>
                  {s.name}
                  {s.is_hidden
                    ? <button className="link" onClick={() => act(() => api.restoreSubgroup(s.id))}>되살리기</button>
                    : <button className="x" aria-label={`${s.name} 빼기`} onClick={() => {
                        if (confirm(`'${s.name}'을(를) 뺄까요? 기록이 있으면 숨김 처리돼요.`)) void act(() => api.removeSubgroup(s.id));
                      }}>×</button>}
                </span>
              ))}
              <AddSub onAdd={(names) => act(() => api.addSubgroups(g.id, names))} />
            </div>
          </Card>
        ))}
      </div>
      {editing && <GroupForm group={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
    </div>
  );
}

function AddSub({ onAdd }: { onAdd: (names: string[]) => void }) {
  const [v, setV] = useState('');
  const submit = () => {
    const names = v.split(',').map((s) => s.trim()).filter(Boolean);
    if (names.length) { onAdd(names); setV(''); }
  };
  return (
    <span className="add-sub">
      <input value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} placeholder="하위 그룹 추가 (쉼표로 여러 개)" />
      <Button small onClick={submit}>추가</Button>
    </span>
  );
}

function GroupForm({ group, onClose, onSaved }: { group: Group | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(group?.name ?? '');
  const [aliases, setAliases] = useState(group?.aliases.join(', ') ?? '');
  const [type, setType] = useState(group?.group_type ?? 'school');
  const [status, setStatus] = useState(group?.status ?? 'active');
  const [memo, setMemo] = useState(group?.memo ?? '');
  const [subs, setSubs] = useState('');
  const [error, setError] = useState<unknown>(null);

  const save = async () => {
    setError(null);
    try {
      await api.upsertGroup({
        id: group?.id, name: name.trim(), group_type: type, status, memo: memo || null,
        aliases: aliases.split(',').map((s) => s.trim()).filter(Boolean),
        subgroups: group ? undefined : subs.split(',').map((s) => s.trim()).filter(Boolean).map((n) => ({ name: n })),
      });
      onSaved();
    } catch (e) { setError(e); }
  };

  return (
    <Modal title={group ? '그룹 수정' : '그룹 등록'} onClose={onClose}
      footer={<><Button onClick={onClose}>취소</Button><Button kind="primary" disabled={!name.trim()} onClick={save}>저장</Button></>}>
      <ErrorText error={error} />
      <Field label="이름"><input value={name} onChange={(e) => setName(e.target.value)} placeholder="야탑초등학교" /></Field>
      <Field label="다른 이름 (쉼표로)" hint="앱에서 찾을 때 씀. 예: 야탑초"><input value={aliases} onChange={(e) => setAliases(e.target.value)} /></Field>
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
