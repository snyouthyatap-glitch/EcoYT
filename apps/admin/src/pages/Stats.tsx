// ADM-02 통계 (최종 승인 기록만)
import { useEffect, useState } from 'react';
import * as api from '../api/admin';
import type { Group, MonthRow, PloggingStats, ZeroStats } from '../api/types';
import { Button, Card, ErrorText, Stat, Tabs } from '../components/ui';
import { fmtKg, fmtN, monthRange, todayKst } from '../labels';

type Period = 'month' | 'year' | 'custom';

export default function Stats() {
  const today = todayKst();
  const [tab, setTab] = useState<'plogging' | 'zero_recipe'>('plogging');
  const [period, setPeriod] = useState<Period>('month');
  const [month, setMonth] = useState(today.slice(0, 7));
  const [year, setYear] = useState(Number(today.slice(0, 4)));
  const [from, setFrom] = useState(today.slice(0, 8) + '01');
  const [to, setTo] = useState(today);
  const [groups, setGroups] = useState<Group[]>([]);
  const [groupId, setGroupId] = useState('');
  const [plog, setPlog] = useState<PloggingStats | null>(null);
  const [zero, setZero] = useState<ZeroStats | null>(null);
  const [monthly, setMonthly] = useState<MonthRow[]>([]);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => { api.listGroups().then(setGroups).catch(() => {}); }, []);

  const draftRange = period === 'month' ? monthRange(month) : period === 'year' ? { from: `${year}-01-01`, to: `${year}-12-31` } : { from, to };
  const draftYear = period === 'year' ? year : Number((period === 'month' ? month : to).slice(0, 4));
  const [applied, setApplied] = useState({ ...draftRange, groupId, chartYear: draftYear });
  const dirty = applied.from !== draftRange.from || applied.to !== draftRange.to || applied.groupId !== groupId;
  const apply = () => setApplied({ ...draftRange, groupId, chartYear: draftYear });
  const range = { from: applied.from, to: applied.to };
  const chartYear = applied.chartYear;

  useEffect(() => {
    const f = { ...range, group_ids: applied.groupId ? [applied.groupId] : undefined };
    setError(null);
    const p = tab === 'plogging' ? api.statsPlogging(f).then(setPlog) : api.statsZero(f).then(setZero);
    Promise.all([p, api.statsMonthly({ group_ids: f.group_ids, kind: tab, year: chartYear }).then(setMonthly)]).catch(setError);
  }, [tab, range.from, range.to, applied.groupId, chartYear]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="page">
      <div className="page-head">
        <h2>통계</h2>
        <Tabs value={tab} onChange={setTab} items={[['plogging', '플로깅'], ['zero_recipe', '제로 레시피']]} />
      </div>
      <form className="filters" onSubmit={(e) => { e.preventDefault(); apply(); }}>
        <select value={period} onChange={(e) => setPeriod(e.target.value as Period)} aria-label="기간 종류">
          <option value="month">월별</option><option value="year">연별</option><option value="custom">직접 고르기</option>
        </select>
        {period === 'month' && <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} aria-label="월" />}
        {period === 'year' && <select value={year} onChange={(e) => setYear(Number(e.target.value))} aria-label="연도">
          {[0, 1, 2].map((d) => <option key={d} value={Number(today.slice(0, 4)) - d}>{Number(today.slice(0, 4)) - d}년</option>)}
        </select>}
        {period === 'custom' && <><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="시작일" /><span className="muted">~</span>
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="종료일" /></>}
        <select value={groupId} onChange={(e) => setGroupId(e.target.value)} aria-label="그룹">
          <option value="">모든 그룹</option>
          {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select>
        <Button small kind="primary" type="submit" disabled={!dirty}>적용</Button>
        <span className="muted small">최종 승인된 기록만 세요</span>
      </form>
      <ErrorText error={error} />

      {tab === 'plogging' && plog && <>
        <div className="stats">
          <Stat label="활동 횟수" value={`${fmtN(plog.summary.activity_count)}회`} />
          <Stat label="참여 인원 (그룹)" value={`${fmtN(plog.summary.people_male + plog.summary.people_female)}명`}
            sub={`남 ${fmtN(plog.summary.people_male)} · 여 ${fmtN(plog.summary.people_female)}`} />
          <Stat label="개인 회원" value={`${fmtN(plog.summary.unique_members)}명`} sub={`참여 ${fmtN(plog.summary.member_visits)}회`} />
          <Stat label="주운 쓰레기" value={`${fmtN(plog.summary.items)}개`} sub={fmtKg(plog.summary.weight_kg)} />
        </div>
        <div className="grid2">
          <Card title="종류별 개수">
            <Bars rows={plog.by_category.map((c) => ({ label: c.name, value: c.items, text: `${fmtN(c.items)}개` }))} />
          </Card>
          <Card title={`${chartYear}년 월별 무게`}>
            <Monthly rows={monthly} value={(m) => m.weight_kg} last={(m) => m.last_year_weight_kg} fmt={fmtKg} />
          </Card>
        </div>
        <Card title="그룹·하위 그룹별">
          <table className="table">
            <thead><tr><th>그룹</th><th>활동 횟수</th><th>인원</th><th>개수</th><th>무게</th></tr></thead>
            <tbody>
              {plog.by_group.flatMap((g) => [
                <tr key={g.group_id} className="strong"><td>{g.name}</td><td>{fmtN(g.activity_count)}</td><td>{fmtN(g.people)}</td><td>{fmtN(g.items)}</td><td>{fmtKg(g.weight_kg)}</td></tr>,
                ...g.subgroups.map((s) => <tr key={s.id} className="sub"><td>└ {s.name}</td><td>{fmtN(s.activity_count)}</td><td>{fmtN(s.people)}</td><td>{fmtN(s.items)}</td><td>{fmtKg(s.weight_kg)}</td></tr>),
              ])}
            </tbody>
          </table>
          <p className="muted small">그룹별 숫자에는 소속 회원의 개인 기록도 들어가므로, 모두 더하면 전체 합계보다 클 수 있어요.</p>
        </Card>
      </>}

      {tab === 'zero_recipe' && zero && <>
        <div className="stats">
          <Stat label="실천 횟수" value={`${fmtN(zero.count)}회`} />
          <Stat label="점수 합계" value={`${fmtN(zero.points)}점`} />
          <Stat label="참여 회원" value={`${fmtN(zero.unique_members)}명`} />
          <Stat label="이달의 미션 참여" value={`${fmtN(zero.mission_count)}회`} />
        </div>
        <div className="grid2">
          <Card title="항목별">
            <table className="table">
              <thead><tr><th>항목</th><th>횟수</th><th>점수</th></tr></thead>
              <tbody>{zero.items.map((i) => <tr key={i.item_id}><td>{i.name}</td><td>{fmtN(i.count)}</td><td>{fmtN(i.points)}</td></tr>)}</tbody>
            </table>
          </Card>
          <Card title={`${chartYear}년 월별 실천 횟수`}>
            <Monthly rows={monthly} value={(m) => m.activity_count} last={(m) => m.last_year_activity_count} fmt={(n) => `${fmtN(n)}회`} />
          </Card>
        </div>
      </>}
    </div>
  );
}

function Bars({ rows }: { rows: { label: string; value: number; text: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="bars">
      {rows.map((r) => (
        <div className="bar-row" key={r.label}>
          <span className="bar-label">{r.label}</span>
          <span className="bar-track"><span className="bar" style={{ width: `${(r.value / max) * 100}%` }} /></span>
          <span className="bar-value">{r.text}</span>
        </div>
      ))}
    </div>
  );
}

// 월별 막대 + 작년 같은 달 (#59, #62)
function Monthly({ rows, value, last, fmt }: { rows: MonthRow[]; value: (m: MonthRow) => number; last: (m: MonthRow) => number; fmt: (n: number) => string }) {
  const max = Math.max(1, ...rows.flatMap((m) => [Number(value(m)), Number(last(m))]));
  return (
    <div>
      <div className="months">
        {rows.map((m) => (
          <div className="month" key={m.month} title={`${m.month}월: ${fmt(Number(value(m)))} (작년 ${fmt(Number(last(m)))})`}>
            <div className="month-bars">
              <span className="mbar last" style={{ height: `${(Number(last(m)) / max) * 100}%` }} />
              <span className="mbar" style={{ height: `${(Number(value(m)) / max) * 100}%` }} />
            </div>
            <span className="month-label">{m.month}</span>
          </div>
        ))}
      </div>
      <div className="legend"><span><i className="mbar-key" />올해</span><span><i className="mbar-key last" />작년 같은 달</span></div>
    </div>
  );
}
