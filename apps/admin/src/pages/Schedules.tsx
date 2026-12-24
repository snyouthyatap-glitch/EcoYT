// ADM-04 일정 관리 / INS-02 강사 일정 (월·주·일 보기)
import { useCallback, useEffect, useMemo, useState } from 'react';
import * as api from '../api/admin';
import type { Account, Group, Schedule } from '../api/types';
import { useAuth, useIsInstructor } from '../auth';
import { Badge, Button, Empty, ErrorText, Field, Modal, Tabs } from '../components/ui';
import { addDays, fmtDate, monthRange, todayKst } from '../labels';

type View = 'month' | 'week' | 'day';

const NAV: Record<View, [string, string]> = { month: ['지난달', '다음 달'], week: ['지난주', '다음 주'], day: ['전날', '다음 날'] };

function rangeOf(view: View, anchor: string) {
  if (view === 'day') return { from: anchor, to: anchor };
  if (view === 'week') {
    const dow = new Date(anchor + 'T00:00:00Z').getUTCDay();
    const mon = addDays(anchor, -((dow + 6) % 7));
    return { from: mon, to: addDays(mon, 6) };
  }
  return monthRange(anchor.slice(0, 7));
}

function stateOf(s: Schedule, today: string, instructor: boolean): { text: string; tone: 'gray' | 'yellow' | 'blue' | 'green' } {
  if (s.pending_count > 0) return { text: `승인 대기 ${s.pending_count}`, tone: 'yellow' };
  if (s.center_count > 0) return instructor
    ? { text: `센터 확인 중 ${s.center_count}`, tone: 'blue' }
    : { text: `최종 승인 필요 ${s.center_count}`, tone: 'yellow' };
  if (s.record_count > 0) return { text: `모두 처리 ${s.record_count}`, tone: 'green' };
  return { text: s.date >= today ? '예정' : '기록 없음', tone: 'gray' };
}

export default function Schedules() {
  const { can } = useAuth();
  const manage = can('schedules.manage');
  const instructor = useIsInstructor();
  const today = todayKst();
  const [view, setView] = useState<View>(manage ? 'month' : 'week');
  const [anchor, setAnchor] = useState(today);
  const [items, setItems] = useState<Schedule[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [editing, setEditing] = useState<Partial<Schedule> | null>(null);
  const [error, setError] = useState<unknown>(null);
  const range = rangeOf(view, anchor);

  const load = useCallback(() => {
    api.listSchedules(range).then(setItems).catch(setError);
  }, [range.from, range.to]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(load, [load]);
  useEffect(() => {
    if (!manage) return;
    api.listGroups({ status: 'active' }).then(setGroups).catch(() => {});
    api.listAccounts().then(setAccounts).catch(() => {});
  }, [manage]);

  const move = (n: number) => {
    if (view === 'day') setAnchor(addDays(anchor, n));
    else if (view === 'week') setAnchor(addDays(anchor, 7 * n));
    else {
      const [y, m] = anchor.split('-').map(Number);
      const d = new Date(Date.UTC(y, m - 1 + n, 1));
      setAnchor(d.toISOString().slice(0, 10));
    }
  };

  const byDate = useMemo(() => {
    const m = new Map<string, Schedule[]>();
    for (const s of items) m.set(s.date, [...(m.get(s.date) ?? []), s]);
    return m;
  }, [items]);

  const title = view === 'month' ? `${anchor.slice(0, 4)}년 ${Number(anchor.slice(5, 7))}월`
    : view === 'week' ? `${fmtDate(range.from)} ~ ${fmtDate(range.to)}` : fmtDate(anchor);

  return (
    <div className="page">
      <div className="page-head">
        <h2>{manage ? '일정 관리' : '내 일정'}</h2>
        <div className="row">
          <Tabs value={view} onChange={setView} items={[['month', '월'], ['week', '주'], ['day', '일']]} />
          {manage && <Button kind="primary" onClick={() => setEditing({ date: view === 'day' ? anchor : today, start_time: '10:00', end_time: '11:30' })}>일정 등록</Button>}
        </div>
      </div>
      <div className="filters">
        <Button small onClick={() => move(-1)}>‹ {NAV[view][0]}</Button>
        <strong>{title}</strong>
        <Button small onClick={() => move(1)}>{NAV[view][1]} ›</Button>
        <Button small onClick={() => setAnchor(today)}>오늘</Button>
        {!manage && <span className="muted small">센터가 등록한 일정이에요. 바꿀 일이 있으면 센터에 알려 주세요.</span>}
      </div>
      <ErrorText error={error} />

      {view === 'month' ? (
        <MonthGrid anchor={anchor} byDate={byDate} today={today} onPick={(d) => { setAnchor(d); setView('day'); }} />
      ) : (
        <div className="day-list">
          {items.length === 0 && <Empty>일정이 없어요</Empty>}
          {[...byDate.entries()].map(([d, list]) => (
            <section key={d} className={`day${d === today ? ' today' : ''}`}>
              <h3>{fmtDate(d)}{d === today && <Badge tone="green">오늘</Badge>}</h3>
              {list.map((s) => {
                const st = stateOf(s, today, instructor);
                return (
                  <div className="sched" key={s.id} onClick={() => manage && setEditing(s)} role={manage ? 'button' : undefined}>
                    <div className="sched-time">{s.start_time}<span className="muted"> ~ {s.end_time}</span></div>
                    <div className="sched-main">
                      <strong>{s.group_name}{s.subgroup_name ? ` ${s.subgroup_name}` : ''}</strong>
                      <div className="muted small">{[s.place, manage && s.instructor_name ? `담당 ${s.instructor_name}` : null, s.memo].filter(Boolean).join(' · ')}</div>
                    </div>
                    <Badge tone={st.tone}>{st.text}</Badge>
                  </div>
                );
              })}
            </section>
          ))}
        </div>
      )}

      {editing && <ScheduleForm value={editing} groups={groups} accounts={accounts} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
    </div>
  );
}

function MonthGrid({ anchor, byDate, today, onPick }: { anchor: string; byDate: Map<string, Schedule[]>; today: string; onPick: (d: string) => void }) {
  const { from, to } = monthRange(anchor.slice(0, 7));
  const lead = (new Date(from + 'T00:00:00Z').getUTCDay() + 6) % 7; // 월요일 시작
  const days: (string | null)[] = [...Array(lead).fill(null)];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  return (
    <div className="month-grid">
      {['월', '화', '수', '목', '금', '토', '일'].map((w) => <div key={w} className="mg-head">{w}</div>)}
      {days.map((d, i) => d ? (
        <button key={d} className={`mg-cell${d === today ? ' today' : ''}`} onClick={() => onPick(d)}>
          <span className="mg-date">{Number(d.slice(8))}</span>
          {(byDate.get(d) ?? []).slice(0, 3).map((s) => (
            <span key={s.id} className={`mg-item${s.pending_count ? ' pending' : ''}`}>{s.start_time} {s.group_name.replace(/등학교|학교/, '')} {s.subgroup_name ?? ''}</span>
          ))}
          {(byDate.get(d)?.length ?? 0) > 3 && <span className="muted small">+{byDate.get(d)!.length - 3}</span>}
        </button>
      ) : <div key={`e${i}`} className="mg-cell empty" />)}
    </div>
  );
}

function ScheduleForm({ value, groups, accounts, onClose, onSaved }: {
  value: Partial<Schedule>; groups: Group[]; accounts: Account[]; onClose: () => void; onSaved: () => void;
}) {
  const [s, setS] = useState({
    date: value.date ?? '', start_time: value.start_time ?? '10:00', end_time: value.end_time ?? '11:30',
    group_id: value.group_id ?? '', subgroup_id: value.subgroup_id ?? '', place: value.place ?? '',
    instructor_id: value.instructor_id ?? '', memo: value.memo ?? '',
  });
  const [error, setError] = useState<unknown>(null);
  const subs = groups.find((g) => g.id === s.group_id)?.subgroups.filter((x) => !x.is_hidden) ?? [];
  const instructors = accounts.filter((a) => a.is_active);
  const set = (p: Partial<typeof s>) => setS((x) => ({ ...x, ...p }));

  const save = async () => {
    setError(null);
    try {
      await api.upsertSchedule({ id: value.id, ...s, subgroup_id: s.subgroup_id || null, instructor_id: s.instructor_id || null });
      onSaved();
    } catch (e) { setError(e); }
  };
  const remove = async () => {
    if (!value.id || !confirm('이 일정을 지울까요? 연결된 기록은 남고 연결만 끊겨요.')) return;
    try { await api.deleteSchedule(value.id); onSaved(); } catch (e) { setError(e); }
  };

  return (
    <Modal title={value.id ? '일정 수정' : '일정 등록'} onClose={onClose}
      footer={<>{value.id && <Button kind="danger" onClick={remove}>지우기</Button>}<span className="grow" />
        <Button onClick={onClose}>취소</Button><Button kind="primary" disabled={!s.date || !s.group_id} onClick={save}>저장</Button></>}>
      <ErrorText error={error} />
      <Field label="날짜"><input type="date" value={s.date} onChange={(e) => set({ date: e.target.value })} /></Field>
      <div className="row">
        <Field label="시작"><input type="time" value={s.start_time} onChange={(e) => set({ start_time: e.target.value })} /></Field>
        <Field label="끝"><input type="time" value={s.end_time} onChange={(e) => set({ end_time: e.target.value })} /></Field>
      </div>
      <Field label="그룹"><select value={s.group_id} onChange={(e) => set({ group_id: e.target.value, subgroup_id: '' })}>
        <option value="" disabled>그룹 선택 (필수)</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
      </select></Field>
      {subs.length > 0 && <Field label="하위 그룹"><select value={s.subgroup_id} onChange={(e) => set({ subgroup_id: e.target.value })}>
        <option value="">전체</option>{subs.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
      </select></Field>}
      <Field label="장소"><input value={s.place} onChange={(e) => set({ place: e.target.value })} placeholder="학교 정문 → 상희공원" /></Field>
      <Field label="담당 강사"><select value={s.instructor_id} onChange={(e) => set({ instructor_id: e.target.value })}>
        <option value="">없음</option>{instructors.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.template})</option>)}
      </select></Field>
      <Field label="메모"><input value={s.memo} onChange={(e) => set({ memo: e.target.value })} /></Field>
    </Modal>
  );
}
