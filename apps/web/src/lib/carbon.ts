// 줄인 탄소 계산 (docs/03_DB설계서.md §5). 서버 통계와 같은 정의.
import type { AppConfig } from './types';

export function ploggingCarbonKg(
  counts: Record<string, number>, distanceM: number, carbon: AppConfig['carbon'],
): number {
  let kg = 0;
  for (const [categoryId, n] of Object.entries(counts)) kg += n * (carbon.per_item[categoryId] ?? 0);
  kg += (distanceM / 1000) * carbon.walk_per_km;
  return Math.round(kg * 100) / 100;
}

/** 쉬운 비유: 결과가 1 이상인 것 중 가장 큰 단위. 없으면 가장 작은 단위. */
export function comparisonText(kg: number, items: AppConfig['comparison']): string | null {
  if (!items.length || kg <= 0) return null;
  const sorted = [...items].sort((a, b) => b.unit_kg - a.unit_kg);
  const hit = sorted.find((c) => kg / c.unit_kg >= 1) ?? sorted[sorted.length - 1];
  const n = kg / hit.unit_kg;
  const shown = n >= 10 ? Math.round(n) : Math.round(n * 10) / 10;
  return hit.text.replace('{n}', String(shown));
}

export function formatKm(m: number): string {
  return (m / 1000).toFixed(2);
}
