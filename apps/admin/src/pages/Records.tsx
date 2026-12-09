// ADM-01 기록 확인·승인 / INS-01 강사 승인
import { useCallback, useEffect, useMemo, useState } from 'react';
import * as api from '../api/admin';
import { photoUrls } from '../api/client';
import type { ActivityDetail, ActivityRow, Group, Status } from '../api/types';
import { useAuth, useIsInstructor } from '../auth';
import { Badge, Button, Empty, ErrorText, Field, Modal, Stepper, Tabs } from '../components/ui';
import { ENTRY, FLAGS, REJECT_REASONS, STATUS, fmtDate, fmtKg, fmtKm, fmtN, fmtTime } from '../labels';

const PAGE_SIZE_KEY = 'records.page_size';
const EMPTY_FILTER = { activity_type: '', entry: '', from: '', to: '', group_id: '', subgroup_id: '', flagged_only: false } as const satisfies Record<string, unknown>;

// 탭별 상태: 승인 대기 = 내가 처리할 것, 승인 완료 = 내 단계를 지난 것, 전체 = 반려 포함 모두
const statusesOf = (view: 'waiting' | 'done' | 'all', center: boolean): Status[] | undefined => {
  if (view === 'all') return undefined;
  if (view === 'waiting') return center ? ['pending', 'instructor_approved'] : ['pending'];
  return center ? ['approved'] : ['instructor_approved', 'approved'];
};
const statusTone: Record<Status, 'yellow' | 'blue' | 'green' | 'red'> = {
  pending: 'yellow', instructor_approved: 'blue', approved: 'green', rejected: 'red',
};

type View = 'waiting' | 'done' | 'all';
type Filter = {
  activity_type: '' | 'plogging' | 'zero_recipe'; entry: '' | 'group' | 'personal' | 'manual';
  from: string; to: string; group_id: string; subgroup_id: string; flagged_only: boolean;
};

export default function Records() {
  const { can } = useAuth();
  const instructor = useIsInstructor();
  const center = can('records.final_approve');
  const [groups, setGroups] = useState<Group[]>([]);
  const [view, setView] = useState<View>('waiting');
  const [draft, setDraft] = useState<Filter>(EMPTY_FILTER);
  const [f, setF] = useState<Filter>(EMPTY_FILTER);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState<number>(() => Number(localStorage.getItem(PAGE_SIZE_KEY)) || 20);
  const [data, setData] = useState<{ total: number; rows: ActivityRow[] } | null>(null);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [detail, setDetail] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<string[] | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => { api.listGroups().then(setGroups).catch(() => {}); }, []);

  const load = useCallback(async () => {
    setError(null);
    try {
      const r = await api.listActivities({
        activity_type: f.activity_type || undefined,
        status: statusesOf(view, center),
        entry_types: f.entry ? [f.entry] : undefined,
        from: f.from || undefined, to: f.to || undefined,
        group_ids: f.group_id ? [f.group_id] : undefined,
        subgroup_ids: f.subgroup_id ? [f.subgroup_id] : undefined,
        flagged_only: f.flagged_only, page, page_size: size,
      });
      setData(r);
      setSel(new Set());
      const paths = r.rows.map((x) => x.first_photo_path).filter((x): x is string => !!x);
      setThumbs(await photoUrls(paths));
    } catch (e) { setError(e); }
  }, [f, view, page, size, center]);
  useEffect(() => { void load(); }, [load]);

  const set = (patch: Partial<Filter>) => setDraft((x) => ({ ...x, ...patch }));
  const dirty = JSON.stringify(draft) !== JSON.stringify(f);
  const apply = () => { setF(draft); setPage(1); };
  const reset = () => { setDraft(EMPTY_FILTER); setF(EMPTY_FILTER); setPage(1); };
  const changeView = (v: View) => { setView(v); setPage(1); };
  const subgroups = groups.find((g) => g.id === draft.group_id)?.subgroups ?? [];
  const rows = data?.rows ?? [];
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / size));

  // 내 단계에서 승인할 수 있는 기록인지
  const canApprove = (r: ActivityRow) => center ? (r.status === 'pending' || r.status === 'instructor_approved') : r.status === 'pending';
  const approvable = useMemo(() => rows.filter(canApprove), [rows, center]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (fn: () => Promise<{ done: number; skipped?: number }>, msg: string) => {
    setBusy(true);
    try {
      const r = await fn();
      setNotice(`${msg} ${r.done}건${r.skipped ? ` (건너뜀 ${r.skipped}건)` : ''}`);
      await load();
    } catch (e) { setError(e); } finally { setBusy(false); }
  };
  const approve = (ids: string[]) => run(() => (center ? api.finalApprove(ids) : api.instructorApprove(ids)), center ? '최종 승인' : '승인');

  const allChecked = approvable.length > 0 && approvable.every((r) => sel.has(r.id));
  const toggleAll = () => setSel(allChecked ? new Set() : new Set(approvable.map((r) => r.id)));
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <div className="page">
      <div className="page-head">
        <h2>{instructor ? '승인' : '기록 확인·승인'}</h2>
        <div className="row">
          <Button kind="primary" disabled={!sel.size || busy} onClick={() => approve([...sel])}>
            선택한 기록 {center ? '최종 승인' : '승인'} {sel.size ? `(${sel.size})` : ''}
          </Button>
          {!instructor && <Button kind="danger" disabled={!sel.size || busy} onClick={() => setRejecting([...sel])}>선택한 기록 반려</Button>}
        </div>
      </div>

      <Tabs value={view} onChange={changeView} items={[['waiting', '승인 대기'], ['done', '승인 완료'], ['all', '전체']]} />
      <form className="filters" onSubmit={(e) => { e.preventDefault(); apply(); }}>
        {!instructor && (
          <select value={draft.activity_type} onChange={(e) => set({ activity_type: e.target.value as Filter['activity_type'] })} aria-label="활동 종류">
            <option value="">활동 종류</option><option value="plogging">플로깅</option><option value="zero_recipe">제로 레시피</option>
          </select>
        )}
        {!instructor && (
          <select value={draft.entry} onChange={(e) => set({ entry: e.target.value as Filter['entry'] })} aria-label="기록 유형">
            <option value="">기록 유형</option><option value="group">그룹</option><option value="personal">개인</option><option value="manual">직접 입력</option>
          </select>
        )}
        <select value={draft.group_id} onChange={(e) => set({ group_id: e.target.value, subgroup_id: '' })} aria-label="그룹">
          <option value="">모든 그룹</option>
          {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select>
        {subgroups.length > 0 && (
          <select value={draft.subgroup_id} onChange={(e) => set({ subgroup_id: e.target.value })} aria-label="하위 그룹">
            <option value="">모든 하위 그룹</option>
            {subgroups.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        )}
        <input type="date" value={draft.from} onChange={(e) => set({ from: e.target.value })} aria-label="시작일" />
        <span className="muted">~</span>
        <input type="date" value={draft.to} onChange={(e) => set({ to: e.target.value })} aria-label="종료일" />
        <label className="check"><input type="checkbox" checked={draft.flagged_only} onChange={(e) => set({ flagged_only: e.target.checked })} />의심 기록만</label>
        <span className="filters-actions">
          <Button small kind="primary" type="submit" disabled={!dirty}>적용</Button>
          <Button small kind="ghost" type="button" onClick={reset}>초기화</Button>
        </span>
        <select value={size} onChange={(e) => { const n = Number(e.target.value); setSize(n); localStorage.setItem(PAGE_SIZE_KEY, String(n)); setPage(1); }} aria-label="표시 개수">
          {[20, 40, 80].map((n) => <option key={n} value={n}>{n}개씩</option>)}
        </select>
      </form>

      {notice && <div className="notice" onClick={() => setNotice(null)}>{notice}</div>}
      <ErrorText error={error} />

      {data && rows.length === 0 && <Empty>조건에 맞는 기록이 없어요</Empty>}
      {rows.length > 0 && (
        <>
          <table className="table rec-table">
            <thead>
              <tr>
                <th><input type="checkbox" checked={allChecked} onChange={toggleAll} aria-label="이 화면 전체 선택" /></th>
                <th>사진</th><th>날짜</th>{!instructor && <th>기록 유형</th>}<th>그룹 / 회원</th><th className="hide-sm">인원</th>
                <th className="hide-sm">거리</th><th>개수·무게 / 항목</th><th>상태</th><th className="hide-sm">의심</th><th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="c-chk"><input type="checkbox" disabled={!canApprove(r)} checked={sel.has(r.id)} onChange={() => toggle(r.id)} aria-label="선택" /></td>
                  <td className="c-thumb">
                    <button className="thumb" onClick={() => setDetail(r.id)} aria-label="자세히">
                      {r.first_photo_path && thumbs[r.first_photo_path] ? <img src={thumbs[r.first_photo_path]} alt="" /> : <span className="small muted">{r.photo_count ? '사진' : '없음'}</span>}
                    </button>
                  </td>
                  <td className="c-date">{fmtDate(r.date)}<div className="muted small">{fmtTime(r.started_at)}</div></td>
                  {!instructor && <td className="c-entry">{ENTRY[r.entry_type]}{r.type === 'zero_recipe' && <div className="muted small">제로 레시피</div>}</td>}
                  <td className="c-who">{r.entry_type === 'personal' ? <>{r.nickname}<div className="muted small">{r.group_name ?? '소속 없음'}</div></>
                    : <>{r.group_name}<div className="muted small">{r.subgroup_name}</div></>}</td>
                  <td className="hide-sm c-people">{r.entry_type === 'personal' ? '1' : `남 ${r.male} · 여 ${r.female}`}</td>
                  <td className="hide-sm">{r.type === 'plogging' ? fmtKm(r.distance_m) : '-'}</td>
                  <td className="c-amount">{r.type === 'plogging' ? <>{fmtN(r.items)}개 · {fmtKg(r.weight_kg)}</> : <>{r.item_name} <span className="muted">{r.points}점</span></>}
                    {r.edited && <Badge tone="gray">수정됨</Badge>}</td>
                  <td className="c-status"><Badge tone={statusTone[r.status]}>{STATUS[r.status]}</Badge></td>
                  <td className="c-flag">{r.flags.map((x) => <Badge key={x} tone="red">{FLAGS[x] ?? x}</Badge>)}</td>
                  <td className="actions c-act">
                    {canApprove(r) && <Button small kind="primary" disabled={busy} onClick={() => approve([r.id])}>승인</Button>}
                    {canApprove(r) && <Button small kind="danger" disabled={busy} onClick={() => setRejecting([r.id])}>반려</Button>}
                    {canApprove(r) && <Button small onClick={() => setDetail(r.id)}>수정</Button>}
                    {instructor && r.status === 'instructor_approved' &&
                      <Button small disabled={busy} onClick={() => run(() => api.instructorCancel(r.id), '승인 취소')}>승인 취소</Button>}
                    {center && (r.status === 'approved' || r.status === 'rejected') &&
                      <Button small disabled={busy} onClick={() => { const why = prompt('되돌리는 이유'); if (why) void run(() => api.revert(r.id, why), '되돌리기'); }}>되돌리기</Button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="pager">
            <span className="muted">전체 {fmtN(data?.total)}건</span>
            <Button small disabled={page <= 1} onClick={() => setPage(page - 1)}>이전</Button>
            <span>{page} / {pages}</span>
            <Button small disabled={page >= pages} onClick={() => setPage(page + 1)}>다음</Button>
          </div>
        </>
      )}

      {detail && <Detail id={detail} center={center} onClose={() => setDetail(null)} onChanged={() => { setDetail(null); void load(); }} />}
      {rejecting && <RejectDialog count={rejecting.length} onClose={() => setRejecting(null)}
        onSubmit={async (reason) => { const ids = rejecting; setRejecting(null); await run(() => api.reject(ids, reason), '반려'); }} />}
    </div>
  );
}

function RejectDialog({ count, onClose, onSubmit }: { count: number; onClose: () => void; onSubmit: (reason: string) => void }) {
  const [reason, setReason] = useState('');
  return (
    <Modal title={`반려 (${count}건)`} onClose={onClose}
      footer={<><Button onClick={onClose}>취소</Button><Button kind="danger" disabled={!reason.trim()} onClick={() => onSubmit(reason.trim())}>반려</Button></>}>
      <div className="chips">{REJECT_REASONS.map((r) => <button key={r} className={reason === r ? 'chip on' : 'chip'} onClick={() => setReason(r)}>{r}</button>)}</div>
      <Field label="반려 사유 (참여자에게 보여요)"><textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
    </Modal>
  );
}

// 상세 + 수정 창 (원래 값은 취소선)
function Detail({ id, center, onClose, onChanged }: { id: string; center: boolean; onClose: () => void; onChanged: () => void }) {
  const [d, setD] = useState<ActivityDetail | null>(null);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [weight, setWeight] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.getActivity(id).then(async (x) => {
      setD(x);
      setCounts(Object.fromEntries(x.counts.map((c) => [c.category_id, c.final ?? c.original ?? 0])));
      setWeight(String(x.weight_kg_final ?? x.weight_kg_original ?? ''));
      setUrls(await photoUrls(x.photos.map((p) => p.path)));
    }).catch(setError);
  }, [id]);

  const editable = d && (d.status === 'pending' || (center && d.status === 'instructor_approved'));
  const save = async (andApprove: boolean) => {
    if (!d) return;
    setBusy(true);
    setError(null);
    try {
      const w = Number(weight);
      if (d.type === 'plogging' && !(w >= 0.01 && w <= 99.99)) throw new Error('무게는 0.01~99.99kg이에요');
      await api.editActivity({
        activity_id: d.id,
        counts: d.type === 'plogging' ? d.counts.map((c) => ({ category_id: c.category_id, final_count: counts[c.category_id] ?? 0 })) : undefined,
        weight_kg: d.type === 'plogging' ? Math.round(w * 100) / 100 : undefined,
        and_approve: andApprove,
      });
      onChanged();
    } catch (e) { setError(e); } finally { setBusy(false); }
  };

  return (
    <Modal wide title={d ? `${d.type === 'plogging' ? '플로깅' : '제로 레시피'} 기록 · ${fmtDate(d.date)}` : '기록'} onClose={onClose}
      footer={editable && d?.type === 'plogging' ? <>
        <Button onClick={onClose}>닫기</Button>
        <Button disabled={busy} onClick={() => save(false)}>저장</Button>
        <Button kind="primary" disabled={busy} onClick={() => save(true)}>저장하고 승인</Button>
      </> : <Button onClick={onClose}>닫기</Button>}>
      <ErrorText error={error} />
      {!d ? <div className="muted">불러오는 중…</div> : (
        <div className="detail">
          <div className="photos">
            {d.photos.length === 0 && <Empty>사진 없음</Empty>}
            {d.photos.map((p) => urls[p.path]
              ? <a key={p.path} href={urls[p.path]} target="_blank" rel="noreferrer"><img src={urls[p.path]} alt="인증 사진" /></a>
              : <div key={p.path} className="photo-missing">사진을 불러오지 못했어요</div>)}
          </div>
          <div>
            <dl className="kv">
              <dt>상태</dt><dd><Badge tone={statusTone[d.status]}>{STATUS[d.status]}</Badge>{d.reject_reason && <span className="muted"> · {d.reject_reason}</span>}</dd>
              <dt>기록 유형</dt><dd>{ENTRY[d.entry_type]}</dd>
              <dt>{d.entry_type === 'personal' ? '회원' : '그룹'}</dt>
              <dd>{d.entry_type === 'personal' ? `${d.nickname ?? ''} (${d.group?.name ?? '소속 없음'})` : `${d.group?.name ?? ''} ${d.subgroup?.name ?? ''}`}</dd>
              {d.entry_type !== 'personal' && <><dt>인원</dt><dd>남 {d.male} · 여 {d.female}</dd></>}
              <dt>시간</dt><dd>{fmtTime(d.started_at)} ~ {fmtTime(d.ended_at)}</dd>
              {d.type === 'plogging' && <><dt>거리</dt><dd>{fmtKm(d.distance_m)}</dd></>}
              {d.flags.length > 0 && <><dt>의심</dt><dd>{d.flags.map((x) => <Badge key={x} tone="red">{FLAGS[x] ?? x}</Badge>)}</dd></>}
              {d.type === 'zero_recipe' && <><dt>항목</dt><dd>{d.zero_recipe_item_final?.name ?? d.zero_recipe_item?.name}
                {d.zero_recipe_item_final && <s className="muted"> {d.zero_recipe_item?.name}</s>}</dd>
                {d.note && <><dt>메모</dt><dd>{d.note}</dd></>}</>}
              {d.instructor_reviewed && <><dt>강사 승인</dt><dd>{d.instructor_reviewed.name}</dd></>}
              {d.final_reviewed && <><dt>센터 처리</dt><dd>{d.final_reviewed.name}</dd></>}
            </dl>
            {d.type === 'plogging' && (
              <div className="edit">
                <h4>쓰레기 개수 {editable ? '' : '(수정하려면 되돌린 뒤 고쳐 주세요)'}</h4>
                {d.counts.map((c) => (
                  <div className="edit-row" key={c.category_id}>
                    <span>{c.name}</span>
                    {editable
                      ? <Stepper value={counts[c.category_id] ?? 0} original={c.original ?? 0} onChange={(n) => setCounts((x) => ({ ...x, [c.category_id]: n }))} />
                      : <span>{c.final ?? c.original ?? 0}{c.final != null && <s className="muted"> {c.original}</s>}</span>}
                  </div>
                ))}
                <div className="edit-row">
                  <span>무게 (kg)</span>
                  {editable
                    ? <span><input type="number" step="0.01" min="0.01" max="99.99" value={weight} onChange={(e) => setWeight(e.target.value)} className="num" />
                        {d.weight_kg_original != null && Number(weight) !== Number(d.weight_kg_original) && <s className="muted"> {d.weight_kg_original}</s>}</span>
                    : <span>{fmtKg(d.weight_kg_final ?? d.weight_kg_original)}{d.weight_kg_final != null && <s className="muted"> {d.weight_kg_original}</s>}</span>}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
