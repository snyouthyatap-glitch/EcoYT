// 순위 사이트: 앱 순위 화면과 같은 내용 (로그인 없음)
import { useEffect, useState } from 'react';
import { ranking, type RankingQuery } from '../api/public';
import type { Ranking as R } from '../api/types';
import { Empty, ErrorText, Tabs } from '../components/ui';

type Kind = RankingQuery['kind']; type Period = RankingQuery['period'];

export default function Ranking() {
  const [kind, setKind] = useState<Kind>('plogging');
  const [scope, setScope] = useState<'group' | 'member'>('group');
  const [period, setPeriod] = useState<Period>('month');
  const [parent, setParent] = useState<{ id: string; label: string } | null>(null);
  const [data, setData] = useState<R | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    setData(null); setError(null);
    ranking({ kind, scope: parent ? 'subgroup' : scope, period, group_id: parent?.id }).then(setData).catch(setError);
  }, [kind, scope, period, parent]);
  useEffect(() => { document.title = '지구롭게 순위'; }, []);

  const t = data?.totals;
  const clickable = scope === 'group' && !parent && kind === 'plogging';
  return (
    <div className="public">
      <header className="public-head">
        <div className="brand"><img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width={32} height={32} />지구롭게 순위</div>
        <span className="muted small">야탑유스센터 데이터플로깅</span>
      </header>
      <div className="public-body">
        <Tabs value={kind} onChange={(k) => { setKind(k); setParent(null); }} items={[['plogging', '플로깅'], ['zero_recipe', '제로 레시피']]} />
        {t && (
          <div className="total-card">
            <span>다 함께 이룬 숫자</span>
            <strong>{kind === 'plogging'
              ? `${(t.items ?? 0).toLocaleString()}개 · ${Number(t.weight_kg ?? 0).toFixed(1)}kg · 탄소 ${Number(t.carbon_kg).toFixed(1)}kg`
              : `실천 ${(t.practice_count ?? 0).toLocaleString()}번 · 탄소 ${Number(t.carbon_kg).toFixed(1)}kg`}</strong>
          </div>
        )}
        <div className="chips">
          {(['month', 'year', 'all'] as const).map((p) => (
            <button key={p} className={`chip${period === p ? ' on' : ''}`} onClick={() => setPeriod(p)}>{{ month: '이번 달', year: '올해', all: '전체' }[p]}</button>
          ))}
        </div>
        {!parent ? (
          <div className="chips">
            <button className={`chip${scope === 'group' ? ' on' : ''}`} onClick={() => setScope('group')}>그룹</button>
            <button className={`chip${scope === 'member' ? ' on' : ''}`} onClick={() => setScope('member')}>개인</button>
          </div>
        ) : <button className="link strong" onClick={() => setParent(null)}>‹ 그룹 순위로 · {parent.label} 반·팀 순위</button>}
        <ErrorText error={error} />
        {data && data.rows.length === 0 && <Empty>아직 순위가 없어요</Empty>}
        <ol className="rank-list">
          {data?.rows.map((r) => (
            <li key={r.id}>
              <button className="rank-item" disabled={!clickable} onClick={() => setParent({ id: r.id, label: r.label })}>
                <span className={`rank-no${r.rank <= 3 ? ' podium' : ''}`}>{r.rank}</span>
                <span className="rank-main"><strong>{r.label}</strong>
                  <span className="muted small">{kind === 'plogging' ? `${(r.items ?? 0).toLocaleString()}개 · ${r.activity_count}번` : `실천 ${r.practice_count}번`}</span></span>
                <span className="rank-val">{kind === 'plogging' ? `${Number(r.weight_kg ?? 0).toFixed(2)}kg` : `${r.points}점`}</span>
              </button>
            </li>
          ))}
        </ol>
        {clickable && <p className="muted small center">그룹을 누르면 반·팀끼리 순위를 볼 수 있어요</p>}
      </div>
    </div>
  );
}
