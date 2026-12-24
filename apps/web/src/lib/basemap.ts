// 경로 아래에 까는 지도 그림 (수정목록 26번). 오픈스트리트맵 자료로 CARTO가 그린 지도 조각(타일)을 받아 캔버스에 붙인다.
// 키가 필요 없고, 인터넷이 없거나 조각을 못 받으면 연한 초록 바탕만 그린다 (경로는 그대로).
import { splitSegments } from './geo';
import type { RoutePoint } from './types';

export const MAP_CREDIT = '© OpenStreetMap © CARTO';
const TILE = 256; // 지도 조각 한 칸의 크기 (@2x 그림은 512px이라 선명하다)
const MIN_Z = 3, MAX_Z = 18;
const url = (z: number, x: number, y: number) =>
  `https://${'abcd'[(x + y) % 4]}.basemaps.cartocdn.com/rastertiles/voyager/${z}/${x}/${y}@2x.png`;

/** 위도·경도 → 확대 단계 z의 세계 픽셀 좌표 (웹 메르카토르) */
function world(p: RoutePoint, z: number): [number, number] {
  const n = TILE * 2 ** z;
  const lat = Math.max(-85, Math.min(85, p[0])) * Math.PI / 180;
  return [((p[1] + 180) / 360) * n, ((1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2) * n];
}

export type MapView = { z: number; scale: number; left: number; top: number; w: number; h: number };

/** 경로 전체가 w×h 상자 안에 여백 pad를 두고 들어오는 보기 (가운데 맞춤) */
export function fitView(pts: RoutePoint[], w: number, h: number, pad: number): MapView {
  const at0 = pts.map((p) => world(p, 0));
  const xs = at0.map((q) => q[0]), ys = at0.map((q) => q[1]);
  const bw = Math.max(...xs) - Math.min(...xs), bh = Math.max(...ys) - Math.min(...ys);
  const fz = Math.min(Math.log2((w - 2 * pad) / (bw || 1e-12)), Math.log2((h - 2 * pad) / (bh || 1e-12)), MAX_Z + 2);
  const z = Math.max(MIN_Z, Math.min(MAX_Z, Math.floor(fz)));
  // 정수 단계 사이는 조각을 늘려서 맞춘다. 아주 짧은 경로는 가장 큰 단계를 4배까지 늘린다
  const scale = Math.min(z === MAX_Z ? 4 : 2, Math.max(1, 2 ** (fz - z)));
  const k = 2 ** z * scale;
  const cx = ((Math.max(...xs) + Math.min(...xs)) / 2) * k, cy = ((Math.max(...ys) + Math.min(...ys)) / 2) * k;
  return { z, scale, left: cx - w / 2, top: cy - h / 2, w, h };
}

/** 보기 안 좌표 (상자 왼쪽 위가 0,0) */
export function toView(v: MapView, p: RoutePoint): [number, number] {
  const [x, y] = world(p, v.z);
  return [x * v.scale - v.left, y * v.scale - v.top];
}

const cache = new Map<string, Promise<HTMLImageElement | null>>();
function tile(src: string): Promise<HTMLImageElement | null> {
  let p = cache.get(src);
  if (!p) {
    p = new Promise((res) => {
      const img = new Image();
      img.crossOrigin = 'anonymous'; // 카드 저장(캔버스 내보내기)에 쓰려면 꼭 필요
      const t = setTimeout(() => res(null), 6000);
      img.onload = () => { clearTimeout(t); res(img); };
      img.onerror = () => { clearTimeout(t); cache.delete(src); res(null); };
      img.src = src;
    });
    cache.set(src, p);
  }
  return p;
}

/** 보기에 필요한 지도 조각을 받아 (x, y) 위치에 그린다. 못 받은 조각은 건너뛴다 */
export async function drawTiles(g: CanvasRenderingContext2D, v: MapView, x: number, y: number) {
  const size = TILE * v.scale, n = 2 ** v.z;
  const x0 = Math.floor(v.left / size), x1 = Math.floor((v.left + v.w) / size);
  const y0 = Math.max(0, Math.floor(v.top / size)), y1 = Math.min(n - 1, Math.floor((v.top + v.h) / size));
  const jobs: Promise<void>[] = [];
  for (let tx = x0; tx <= x1; tx++) for (let ty = y0; ty <= y1; ty++) {
    const wx = ((tx % n) + n) % n;
    jobs.push(tile(url(v.z, wx, ty)).then((img) => {
      if (img) g.drawImage(img, x + tx * size - v.left, y + ty * size - v.top, size, size);
    }));
  }
  await Promise.all(jobs);
}

/** 경로 선: 끊긴 구간은 점선, 출발은 흰 점, 끝은 초록 점. lw는 선 굵기 기준 */
export function drawPath(g: CanvasRenderingContext2D, pts: RoutePoint[], at: (p: RoutePoint) => [number, number], lw: number) {
  const green = '#1F6B45';
  g.save();
  g.lineCap = 'round'; g.lineJoin = 'round';
  const segs = splitSegments(pts);
  const stroke = (seg: RoutePoint[], color: string, width: number) => {
    g.strokeStyle = color; g.lineWidth = width; g.beginPath();
    seg.forEach((p, j) => { const [px, py] = at(p); if (j) g.lineTo(px, py); else g.moveTo(px, py); });
    g.stroke();
  };
  segs.forEach((seg, i) => {
    if (seg.length > 1) { stroke(seg, '#fff', lw * 1.8); stroke(seg, green, lw); } // 흰 테두리로 지도 위에서도 잘 보이게
    const next = segs[i + 1];
    if (next) {
      g.setLineDash([lw * 1.2, lw * 1.4]);
      stroke([seg[seg.length - 1], next[0]], green, lw * 0.6);
      g.setLineDash([]);
    }
  });
  const dot = (p: RoutePoint, fill: string, ring: string) => {
    const [px, py] = at(p);
    g.beginPath(); g.arc(px, py, lw * 1.4, 0, Math.PI * 2); g.fillStyle = fill; g.fill();
    g.lineWidth = lw * 0.6; g.strokeStyle = ring; g.stroke();
  };
  dot(pts[0], '#fff', green);
  dot(pts[pts.length - 1], green, '#fff');
  g.restore();
}

/** 지도 바탕 + 경로를 (x, y, w, h) 칸에 그린다. 바탕색은 미리 칠해 두고 부른다 */
export async function drawMap(g: CanvasRenderingContext2D, pts: RoutePoint[], x: number, y: number, w: number, h: number, lw: number) {
  const v = fitView(pts, w, h, Math.max(lw * 4, Math.min(w, h) * 0.12));
  await drawTiles(g, v, x, y);
  drawPath(g, pts, (p) => { const [px, py] = toView(v, p); return [x + px, y + py]; }, lw);
}
