// 내 기록 · 그룹 기록 · 순위
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { getGroupRecords, getMyRecords, getRanking, type GroupRecords, type MyRecords, type Ranking, type RankingKind, type RankingPeriod, type RankingScope } from '../lib/api';
import { formatKm } from '../lib/carbon';
import { useStore } from '../lib/store';
import type { Group } from '../lib/types';
import { Button, Card, Chip, errText, GroupPicker, Label, Screen, Sub } from '../ui';

const STATUS: Record<string, [string, string, string]> = {
  pending: ['확인 중', 'var(--warn-bg)', 'var(--warn-fg)'],
  instructor_approved: ['확인 중', 'var(--warn-bg)', 'var(--warn-fg)'],
  approved: ['반영됨', 'var(--green-soft)', 'var(--green)'],
  rejected: ['반려', 'var(--danger-bg)', 'var(--danger)'],
};
const Num = ({ v, u }: { v: string; u: string }) => <span className="stat">{v}<small>{u}</small></span>;

export function MyRecordsPage() {
  const [data, setData] = useState<MyRecords | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  useEffect(() => { getMyRecords().then(setData).catch((e) => setErr(errText(e))); }, []);
  const loadMore = async () => {
    if (!data?.next_cursor) return;
    setMore(true);
    try { const n = await getMyRecords(data.next_cursor); setData({ ...data, items: [...data.items, ...n.items], next_cursor: n.next_cursor }); }
    catch (e) { setErr(errText(e)); } finally { setMore(false); }
  };
  if (!data) return <Screen title="내 기록"><Sub>{err ?? '불러오는 중…'}</Sub></Screen>;
  const p = data.totals.plogging, z = data.totals.zero_recipe;
  return (
    <Screen title="내 기록">
      <Card>
        <Label>플로깅</Label>
        <div className="stat-row"><Num v={String(p.count)} u="번" /><Num v={formatKm(p.distance_m)} u="km" /><Num v={p.items.toLocaleString()} u="개" /></div>
        <div className="stat-row"><Num v={p.weight_kg.toFixed(2)} u="kg" /><Num v={p.carbon_kg.toFixed(2)} u="kg 탄소" /></div>
      </Card>
      <Card>
        <Label>제로 레시피</Label>
        <div className="stat-row"><Num v={String(z.count)} u="번" /><Num v={String(z.points)} u="점" /><Num v={z.carbon_kg.toFixed(2)} u="kg 탄소" /></div>
      </Card>
      <h2 className="label" style={{ marginTop: 8 }}>최근 활동</h2>
      {data.items.length === 0 ? <Sub>아직 기록이 없어요.</Sub> : null}
      {data.items.map((it) => {
        const [t, bg, fg] = STATUS[it.status] ?? STATUS.pending;
        return (
          <Card key={it.activity_id} style={{ flexDirection: 'row', alignItems: 'center' }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <p style={{ fontWeight: 600 }} className="num">{it.type === 'plogging' ? `플로깅 · ${it.items ?? 0}개 · ${(it.weight_kg ?? 0).toFixed(2)}kg` : `${it.item_name} · ${it.points}점`}</p>
              <Sub>{it.date}{it.status === 'rejected' && it.reject_reason ? ` · ${it.reject_reason}` : ''}</Sub>
            </div>
            <span className="badge" style={{ background: bg, color: fg }}>{t}</span>
          </Card>
        );
      })}
      {data.next_cursor ? <Button kind="secondary" disabled={more} onClick={loadMore}>더 보기</Button> : null}
    </Screen>
  );
}

export function GroupRecordsPage() {
  const [params] = useSearchParams();
  const id = params.get('id');
  const groups = useStore((s) => s.config?.groups ?? []);
  const [group, setGroup] = useState<Group | null>(null);
  const [data, setData] = useState<GroupRecords | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const groupId = id ?? group?.id;
  useEffect(() => {
    setData(null); setErr(null);
    if (groupId) getGroupRecords(groupId).then(setData).catch((e) => setErr(errText(e)));
  }, [groupId]);
  return (
    <Screen title="그룹 기록">
      {!id ? <Card><Label>그룹 찾기</Label><GroupPicker groups={groups} value={group} onChange={setGroup} /></Card> : null}
      {data ? (
        <>
          <Card>
            <p style={{ fontSize: 20, fontWeight: 800, color: 'var(--green)' }}>{data.group.name}</p>
            <div className="stat-row">
              <Num v={String(data.totals.activity_count)} u="번" /><Num v={String(data.totals.people)} u="명" />
              <Num v={data.totals.items.toLocaleString()} u="개" /><Num v={data.totals.weight_kg.toFixed(1)} u="kg" />
            </div>
            <Sub>줄인 탄소 {data.totals.carbon_kg.toFixed(1)}kg · 센터가 확인한 기록만 세요</Sub>
          </Card>
          {data.subgroups.map((sg) => (
            <Card key={sg.id} style={{ gap: 4 }}>
              <p style={{ fontWeight: 700 }}>{sg.name}</p>
              <p className="sub num">{sg.activity_count}번 · {sg.people}명 · {sg.items.toLocaleString()}개 · {sg.weight_kg.toFixed(1)}kg</p>
            </Card>
          ))}
        </>
      ) : groupId ? <Sub>{err ?? '불러오는 중…'}</Sub> : null}
    </Screen>
  );
}

export function RankingPage() {
  const [kind, setKind] = useState<RankingKind>('plogging');
  const [scope, setScope] = useState<RankingScope>('group');
  const [period, setPeriod] = useState<RankingPeriod>('month');
  const [parent, setParent] = useState<{ id: string; label: string } | null>(null);
  const [data, setData] = useState<Ranking | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setData(null); setErr(null);
    getRanking(kind, parent ? 'subgroup' : scope, period, parent?.id).then((d) => alive && setData(d)).catch((e) => alive && setErr(errText(e)));
    return () => { alive = false; };
  }, [kind, scope, period, parent]);

  const t = data?.totals;
  const drill = scope === 'group' && !parent && kind === 'plogging';
  return (
    <Screen title="순위">
      <div className="tabs" role="tablist">
        {(['plogging', 'zero_recipe'] as const).map((k) => (
          <button type="button" key={k} role="tab" aria-selected={kind === k} className={`tab${kind === k ? ' on' : ''}`} onClick={() => { setKind(k); setParent(null); }}>
            {k === 'plogging' ? '플로깅' : '제로 레시피'}
          </button>
        ))}
      </div>
      {t ? (
        <div className="total-card">
          <div className="k">다 함께 이룬 숫자</div>
          <div className="v">{kind === 'plogging'
            ? `${(t.items ?? 0).toLocaleString()}개 · ${(t.weight_kg ?? 0).toFixed(1)}kg · 탄소 ${t.carbon_kg.toFixed(1)}kg`
            : `실천 ${(t.practice_count ?? 0).toLocaleString()}번 · 탄소 ${t.carbon_kg.toFixed(1)}kg`}</div>
        </div>
      ) : null}
      <div className="row">
        {(['month', 'year', 'all'] as const).map((p) => <Chip key={p} title={{ month: '이번 달', year: '올해', all: '전체' }[p]} selected={period === p} onClick={() => setPeriod(p)} />)}
      </div>
      {!parent ? (
        <div className="row">
          <Chip title="그룹" selected={scope === 'group'} onClick={() => setScope('group')} />
          <Chip title="개인" selected={scope === 'member'} onClick={() => setScope('member')} />
        </div>
      ) : (
        <Button kind="ghost" style={{ justifyContent: 'flex-start' }} onClick={() => setParent(null)}>‹ 그룹 순위로 · {parent.label} 반·팀 순위</Button>
      )}
      {err ? <p className="err">{err}</p> : !data ? <Sub>불러오는 중…</Sub> : data.rows.length === 0 ? <Sub>아직 기록이 없어요.</Sub> : null}
      {data?.rows.map((r) => {
        const inner = (
          <>
            <span className={`rk${r.rank <= 3 ? ' top' : ''}`}>{r.rank}</span>
            <span className="mid"><b>{r.label}</b><span className="sub num">{kind === 'plogging' ? `${(r.items ?? 0).toLocaleString()}개 · ${r.activity_count ?? 0}번` : `실천 ${r.practice_count ?? 0}번`}</span></span>
            <span className="val">{kind === 'plogging' ? `${(r.weight_kg ?? 0).toFixed(2)}kg` : `${r.points ?? 0}점`}</span>
          </>
        );
        return drill
          ? <button type="button" key={r.id} className="card rank-row" onClick={() => setParent({ id: r.id, label: r.label })}>{inner}<span className="chev" aria-hidden>›</span></button>
          : <div key={r.id} className="card rank-row">{inner}</div>;
      })}
      {drill ? <Sub>그룹을 누르면 반·팀끼리 순위를 볼 수 있어요</Sub> : null}
    </Screen>
  );
}
