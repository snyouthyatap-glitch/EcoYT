// 모의 모드 조회 결과 (시연용 예시 데이터와 비슷한 규모의 숫자)
import { mockConfig } from './mock';

export const mockMyRecords = {
  totals: {
    plogging: { count: 5, distance_m: 8120, items: 214, weight_kg: 9.4, carbon_kg: 1.92 },
    zero_recipe: { count: 12, points: 190, carbon_kg: 3.1 },
  },
  items: [
    { activity_id: 'a1', type: 'zero_recipe', date: '2026-12-08', item_name: '대중교통 이용', points: 20, items: null, weight_kg: null, status: 'pending' },
    { activity_id: 'a2', type: 'plogging', date: '2026-12-06', item_name: null, points: null, items: 41, weight_kg: 1.85, status: 'approved' },
    { activity_id: 'a3', type: 'zero_recipe', date: '2026-12-03', item_name: '텀블러 사용', points: 10, items: null, weight_kg: null, status: 'approved' },
    { activity_id: 'a4', type: 'plogging', date: '2026-11-29', item_name: null, points: null, items: 38, weight_kg: 2.1, status: 'approved' },
    { activity_id: 'a5', type: 'zero_recipe', date: '2026-11-21', item_name: '텀블러 사용', points: 15, items: null, weight_kg: null, status: 'rejected' },
  ] as { activity_id: string; type: 'plogging' | 'zero_recipe'; date: string; item_name: string | null; points: number | null; items: number | null; weight_kg: number | null; status: string }[],
  next_cursor: null as string | null,
};

export const mockDashboard = {
  month: '2026-12',
  plogging: { count: 2, items: 79, weight_kg: 3.95 },
  zero_recipe: { count: 4, points: 55 },
  carbon_total_kg: 5.02,
  mission: { title: '12월은 대중교통 타기!', bonus_points: 5, done: true } as { title: string; bonus_points: number; done: boolean } | null,
  rank: { rank: 7, total: 31 } as { rank: number; total: number } | null,
  status: { pending: 2, rejected: 1 },
};

export function mockGroupRecords(groupId: string) {
  const g = mockConfig.groups.find((x) => x.id === groupId) ?? mockConfig.groups[0];
  const subs = g.subgroups.map((s, i) => ({ id: s.id, name: s.name, activity_count: 10 - i, people: 52 - i * 4, items: 1800 - i * 210, weight_kg: 26.4 - i * 3.1 }));
  return {
    group: { id: g.id, name: g.name },
    totals: { activity_count: 42, people: 198, items: 6120, weight_kg: 105.04, carbon_kg: 40.2 },
    subgroups: subs,
  };
}

const groupRows = [
  ['g-yatap', '야탑초등학교', 105.04, 12900, 169, 1320],
  ['g-haneul', '하늘중학교', 88.31, 10350, 129, 980],
  ['g-club', '야탑유스센터 동아리', 32.42, 3810, 60, 640],
  ['g-saessak', '새싹지역아동센터', 12.2, 1490, 21, 120],
  ['g-family', '탄천가족봉사단', 6.05, 588, 7, 0],
] as const;
const memberRows = [['지구용사', 320], ['에코히어로', 315], ['탄소제로', 230], ['맑은바람', 230], ['느린거북', 225], ['초록발자국', 190]] as const;

export function mockRanking(kind: 'plogging' | 'zero_recipe', scope: 'group' | 'subgroup' | 'member', period: string, groupId?: string) {
  const f = period === 'month' ? 0.3 : 1;
  type Row = { rank: number; id: string; label: string; weight_kg?: number; items?: number; activity_count?: number; points?: number; practice_count?: number };
  let rows: Row[];
  if (scope === 'subgroup') {
    const g = mockConfig.groups.find((x) => x.id === groupId) ?? mockConfig.groups[0];
    rows = g.subgroups.map((s, i) => ({ rank: i + 1, id: s.id, label: s.name, weight_kg: +((30 - i * 4) * f).toFixed(2), items: Math.round((3600 - i * 400) * f), activity_count: Math.round((44 - i * 4) * f) }));
  } else if (scope === 'member') {
    rows = memberRows.map(([n, p], i) => kind === 'zero_recipe'
      ? { rank: i + 1, id: n, label: n, points: Math.round(p * f), practice_count: Math.round(p / 15 * f) }
      : { rank: i + 1, id: n, label: n, weight_kg: +((9.4 - i * 1.2) * f).toFixed(2), items: Math.round((214 - i * 20) * f), activity_count: 5 - (i % 3) });
  } else {
    rows = groupRows.map(([id, label, kg, items, acts, pts], i) => kind === 'zero_recipe'
      ? { rank: i + 1, id, label, points: Math.round(pts * f), practice_count: Math.round(pts / 12 * f) }
      : { rank: i + 1, id, label, weight_kg: +(kg * f).toFixed(2), items: Math.round(items * f), activity_count: Math.round(acts * f) });
    if (kind === 'zero_recipe') rows = rows.filter((r) => (r.points ?? 0) > 0).sort((a, b) => (b.points ?? 0) - (a.points ?? 0)).map((r, i) => ({ ...r, rank: i + 1 }));
  }
  const totals = kind === 'plogging'
    ? { items: Math.round(29138 * f), weight_kg: +(242.51 * f).toFixed(2), carbon_kg: +(204.95 * f).toFixed(2) }
    : { practice_count: Math.round(294 * f), carbon_kg: +(72.4 * f).toFixed(2) };
  return { totals: totals as { items?: number; weight_kg?: number; carbon_kg: number; practice_count?: number }, rows };
}
