// 경로 지도 계산 (웹앱 basemap.ts와 같은 방식). 오픈스트리트맵 지도 조각을 쓴다: 키가 필요 없고 출처 표기는 꼭 필요
import type { RoutePoint } from './types';

export const MAP_CREDIT = '© OpenStreetMap';
export const TILE = 256;
const MIN_Z = 3, MAX_Z = 19;
export const tileUrl = (z: number, x: number, y: number) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;

/** 위도·경도 → 확대 단계 z의 세계 픽셀 좌표 (웹 메르카토르) */
function world(p: RoutePoint, z: number): [number, number] {
  const n = TILE * 2 ** z;
  const lat = (Math.max(-85, Math.min(85, p[0])) * Math.PI) / 180;
  return [((p[1] + 180) / 360) * n, ((1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2) * n];
}

export type MapView = { z: number; scale: number; left: number; top: number; w: number; h: number };

/** 경로 전체가 w×h 상자 안에 여백 pad를 두고 들어오는 보기 (가운데 맞춤). maxZoom보다 더 확대하지 않는다 */
export function fitView(pts: RoutePoint[], w: number, h: number, pad: number, maxZoom = MAX_Z + 2): MapView {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of pts) {
    const [x, y] = world(p, 0);
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  const fz = Math.min(Math.log2((w - 2 * pad) / (x1 - x0 || 1e-12)), Math.log2((h - 2 * pad) / (y1 - y0 || 1e-12)), maxZoom);
  const z = Math.max(MIN_Z, Math.min(MAX_Z, Math.floor(fz)));
  const scale = Math.min(z === MAX_Z ? 4 : 2, Math.max(1, 2 ** (fz - z)));
  const k = 2 ** z * scale;
  return { z, scale, left: ((x0 + x1) / 2) * k - w / 2, top: ((y0 + y1) / 2) * k - h / 2, w, h };
}

/** 보기 안 좌표 (상자 왼쪽 위가 0,0) */
export function toView(v: MapView, p: RoutePoint): [number, number] {
  const [x, y] = world(p, v.z);
  return [x * v.scale - v.left, y * v.scale - v.top];
}

export type Tile = { key: string; url: string; x: number; y: number; size: number };
/** 보기에 필요한 지도 조각들 */
export function tilesFor(v: MapView): Tile[] {
  const size = TILE * v.scale, n = 2 ** v.z;
  const out: Tile[] = [];
  const y0 = Math.max(0, Math.floor(v.top / size)), y1 = Math.min(n - 1, Math.floor((v.top + v.h) / size));
  for (let tx = Math.floor(v.left / size); tx <= Math.floor((v.left + v.w) / size); tx++) {
    for (let ty = y0; ty <= y1; ty++) {
      const wx = ((tx % n) + n) % n;
      out.push({ key: `${v.z}/${tx}/${ty}`, url: tileUrl(v.z, wx, ty), x: tx * size - v.left, y: ty * size - v.top, size });
    }
  }
  return out;
}

/** svg path 문자열. 화면에서 1px도 안 움직인 점은 건너뛴다 (긴 경로도 가볍게) */
export function pathOf(v: MapView, pts: RoutePoint[]): string {
  let d = '', px = NaN, py = NaN;
  pts.forEach((p, i) => {
    const [x, y] = toView(v, p);
    if (i && i < pts.length - 1 && Math.hypot(x - px, y - py) < 1) return;
    d += `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
    px = x; py = y;
  });
  return d;
}
