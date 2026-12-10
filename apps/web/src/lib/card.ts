// 결과 인증 카드를 캔버스로 그린다 (1080×1350, 인스타 세로 비율). 공유 또는 저장
import { splitSegments } from './geo';
import type { RoutePoint } from './types';

export type CardData = {
  who: string; date: string; points: RoutePoint[];
  stats: { label: string; value: string; unit: string }[];
  cats: string; compare: string | null;
};

const W = 1080, H = 1350;
const C = { green: '#1F6B45', bg: '#F4F6F1', text: '#1B2620', sub: '#5B655F', soft: '#E5F0E8' };
const FONT = '"Pretendard Variable", Pretendard, -apple-system, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';

export async function drawCard(d: CardData): Promise<Blob> {
  await document.fonts?.ready;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d')!;
  g.fillStyle = C.bg; g.fillRect(0, 0, W, H);
  round(g, 48, 48, W - 96, H - 96, 48); g.fillStyle = '#fff'; g.fill();

  let y = 140;
  g.fillStyle = C.green; g.font = `800 64px ${FONT}`; g.fillText('지구롭게', 104, y);
  y += 60; g.fillStyle = C.sub; g.font = `500 36px ${FONT}`; g.fillText(fit(g, `${d.who} · ${d.date}`, W - 208), 104, y);

  y += 40;
  const mapH = d.points.length > 1 ? 380 : 0;
  if (mapH) { drawRoute(g, d.points, 104, y, W - 208, mapH); y += mapH + 40; }

  const cw = (W - 208 - 24) / 2, ch = 170;
  d.stats.forEach((s, i) => {
    const x = 104 + (i % 2) * (cw + 24), yy = y + Math.floor(i / 2) * (ch + 24);
    round(g, x, yy, cw, ch, 28); g.fillStyle = C.bg; g.fill();
    g.fillStyle = C.sub; g.font = `600 32px ${FONT}`; g.fillText(s.label, x + 32, yy + 56);
    g.fillStyle = C.text; g.font = `800 72px ${FONT}`; g.fillText(s.value, x + 32, yy + 136);
    const vw = g.measureText(s.value).width;
    g.fillStyle = C.sub; g.font = `600 34px ${FONT}`; g.fillText(s.unit, x + 32 + vw + 10, yy + 136);
  });
  y += 2 * ch + 24 + 60;
  if (d.cats) { g.fillStyle = C.text; g.font = `500 32px ${FONT}`; y = wrap(g, d.cats, 104, y, W - 208, 44) + 20; }
  if (d.compare) { g.fillStyle = C.green; g.font = `800 40px ${FONT}`; y = wrap(g, d.compare, 104, y + 10, W - 208, 54); }

  // 내용이 끝난 곳까지만 잘라 낸다 (경로가 없으면 카드가 짧아진다)
  const h = Math.min(H, Math.ceil(y + 40));
  const outCv = document.createElement('canvas');
  outCv.width = W; outCv.height = h;
  const o = outCv.getContext('2d')!;
  o.fillStyle = C.bg; o.fillRect(0, 0, W, h);
  round(o, 48, 48, W - 96, h - 96, 48); o.fillStyle = '#fff'; o.fill();
  o.save(); round(o, 48, 48, W - 96, h - 96, 48); o.clip();
  o.drawImage(cv, 0, 0, W, h - 48, 0, 0, W, h - 48);
  o.restore();
  return new Promise((res, rej) => outCv.toBlob((b) => (b ? res(b) : rej(new Error('카드를 만들지 못했어요'))), 'image/png'));
}

function drawRoute(g: CanvasRenderingContext2D, pts: RoutePoint[], x: number, y: number, w: number, h: number) {
  round(g, x, y, w, h, 28); g.fillStyle = C.soft; g.fill();
  const proj = project(pts, w - 80, h - 80);
  g.lineCap = 'round'; g.lineJoin = 'round';
  splitSegments(pts).forEach((seg, i, all) => {
    g.strokeStyle = C.green; g.lineWidth = 10; g.setLineDash([]);
    g.beginPath();
    seg.forEach((p, j) => { const [px, py] = proj(p); j ? g.lineTo(x + 40 + px, y + 40 + py) : g.moveTo(x + 40 + px, y + 40 + py); });
    g.stroke();
    const next = all[i + 1];
    if (next) { // 끊긴 구간은 점선
      const [ax, ay] = proj(seg[seg.length - 1]), [bx, by] = proj(next[0]);
      g.setLineDash([12, 14]); g.lineWidth = 6; g.beginPath(); g.moveTo(x + 40 + ax, y + 40 + ay); g.lineTo(x + 40 + bx, y + 40 + by); g.stroke(); g.setLineDash([]);
    }
  });
  const [sx, sy] = proj(pts[0]), [ex, ey] = proj(pts[pts.length - 1]);
  dot(g, x + 40 + sx, y + 40 + sy, '#fff', C.green); dot(g, x + 40 + ex, y + 40 + ey, C.green, '#fff');
}

/** 위도·경도를 상자 안 좌표로 (가로세로 비율 유지, 가운데 정렬) */
export function project(pts: RoutePoint[], w: number, h: number): (p: RoutePoint) => [number, number] {
  const lat0 = pts.reduce((a, p) => a + p[0], 0) / pts.length;
  const k = Math.cos((lat0 * Math.PI) / 180);
  const xs = pts.map((p) => p[1] * k), ys = pts.map((p) => p[0]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const s = Math.min(w / (maxX - minX || 1e-9), h / (maxY - minY || 1e-9));
  const ox = (w - (maxX - minX) * s) / 2, oy = (h - (maxY - minY) * s) / 2;
  return (p) => [ox + (p[1] * k - minX) * s, oy + (maxY - p[0]) * s];
}

function dot(g: CanvasRenderingContext2D, x: number, y: number, fill: string, stroke: string) {
  g.beginPath(); g.arc(x, y, 14, 0, Math.PI * 2); g.fillStyle = fill; g.fill(); g.lineWidth = 6; g.strokeStyle = stroke; g.stroke();
}
function round(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  if (typeof g.roundRect === 'function') { g.roundRect(x, y, w, h, r); return; }
  // roundRect가 없는 브라우저(iOS 16 미만)
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
function fit(g: CanvasRenderingContext2D, t: string, max: number) {
  if (g.measureText(t).width <= max) return t;
  while (t.length > 1 && g.measureText(t + '…').width > max) t = t.slice(0, -1);
  return t + '…';
}
/** 띄어쓰기 단위로 줄을 바꾼다 (한글 낱말이 중간에 끊기지 않게) */
function wrap(g: CanvasRenderingContext2D, t: string, x: number, y: number, max: number, lh: number): number {
  let line = '';
  for (const word of t.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && g.measureText(next).width > max) { g.fillText(line, x, y); y += lh; line = word; } else line = next;
  }
  if (line) g.fillText(line, x, y);
  return y + lh;
}

/** 공유가 되면 공유 시트, 안 되면 내려받기 */
export async function shareOrSave(blob: Blob, name: string): Promise<'shared' | 'saved' | 'cancel'> {
  const file = new File([blob], name, { type: blob.type });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: '지구롭게 플로깅' }); return 'shared'; }
    catch (e) { if (e instanceof DOMException && e.name === 'AbortError') return 'cancel'; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  return 'saved';
}
