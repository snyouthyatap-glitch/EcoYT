// GPS 점 거르기와 거리 계산 (docs/02_시스템설계서.md §6.3)
// 앱(apps/mobile/src/lib/location/filter.ts)과 같은 규칙. 서버는 받은 경로로 거리를 다시 계산한다.
export type RoutePoint = [number, number, number, number];

export const MAX_ACCURACY_M = 50;
export const MAX_SPEED_MPS = 25 / 3.6;
export const GAP_SECONDS = 60;
export const MAX_POINTS = 5000;

export function haversine(a: RoutePoint, b: RoutePoint): number {
  const r = Math.PI / 180;
  const dLat = (b[0] - a[0]) * r;
  const dLng = (b[1] - a[1]) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

/** 새 점을 받아들일지. 정확도가 나쁘거나 순간이동(시속 25km 초과)이면 버린다. */
export function acceptPoint(prev: RoutePoint | undefined, p: RoutePoint): boolean {
  if (p[3] > MAX_ACCURACY_M) return false;
  if (!prev) return true;
  const dt = p[2] - prev[2];
  if (dt <= 0) return false;
  if (dt >= GAP_SECONDS) return true; // 끊긴 뒤 다시 잡힌 점은 속도 검사 안 함
  return haversine(prev, p) / dt <= MAX_SPEED_MPS;
}

/** 60초 이상 공백으로 나눈 구간들. 지도에서 구간 사이는 점선으로 그린다. */
export function splitSegments(points: RoutePoint[]): RoutePoint[][] {
  const segs: RoutePoint[][] = [];
  let cur: RoutePoint[] = [];
  for (const p of points) {
    const last = cur[cur.length - 1];
    if (last && p[2] - last[2] >= GAP_SECONDS) { segs.push(cur); cur = []; }
    cur.push(p);
  }
  if (cur.length) segs.push(cur);
  return segs;
}

export function totalDistance(points: RoutePoint[]): number {
  let s = 0;
  for (const seg of splitSegments(points)) {
    for (let i = 1; i < seg.length; i++) s += haversine(seg[i - 1], seg[i]);
  }
  return Math.round(s);
}

export function gapCount(points: RoutePoint[]): number {
  return Math.max(0, splitSegments(points).length - 1);
}

/** 서버로 보낼 때 5,000점이 넘으면 고르게 줄인다 (처음·끝 점은 남김). */
export function downsample(points: RoutePoint[], max = MAX_POINTS): RoutePoint[] {
  if (points.length <= max) return points;
  const out: RoutePoint[] = [];
  const step = (points.length - 1) / (max - 1);
  for (let i = 0; i < max; i++) out.push(points[Math.round(i * step)]);
  return out;
}

/** 서버 재계산: 앱과 같은 필터를 다시 적용한 뒤의 거리 */
export function serverDistance(route: RoutePoint[]): number {
  const kept: RoutePoint[] = [];
  for (const p of route) if (acceptPoint(kept[kept.length - 1], p)) kept.push(p);
  return totalDistance(kept);
}
