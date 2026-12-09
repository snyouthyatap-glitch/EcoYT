// 로그인 없이 부르는 것: 순위 사이트(DB public_* 함수), 보호자 동의 페이지(App API)
import { APP_API_URL, ApiError, rpc } from './client';
import type { Ranking } from './types';

export type RankingQuery = { kind: 'plogging' | 'zero_recipe'; scope: 'group' | 'subgroup' | 'member'; period: 'month' | 'year' | 'all';
  group_id?: string; month?: string; year?: number };
export const ranking = (q: RankingQuery) => rpc<Ranking>('public_ranking', q);
export const publicGroups = () => rpc<{ id: string; name: string; subgroups: { id: string; name: string }[] }[]>('public_groups');

async function appApi<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(APP_API_URL + path, { ...init, headers: { 'Content-Type': 'application/json' } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(body?.error?.code ?? 'SERVER_ERROR', body?.error?.message ?? '잠시 후 다시 해 주세요');
  return body as T;
}
export const guardianInfo = (token: string) => appApi<{ nickname: string; consented: boolean }>(`/v1/guardian/${encodeURIComponent(token)}`);
export const guardianConsent = (token: string) =>
  appApi<{ consented: boolean }>(`/v1/guardian/${encodeURIComponent(token)}`, { method: 'POST', body: JSON.stringify({ agree: true }) });
