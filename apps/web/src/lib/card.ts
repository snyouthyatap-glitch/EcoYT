// 결과 인증 카드를 캔버스로 그린다 (1080×1350, 인스타 세로 비율). 공유 또는 저장
import { MAP_CREDIT, drawMap } from './basemap';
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
  if (mapH) { await drawRoute(g, d.points, 104, y, W - 208, mapH); y += mapH + 40; }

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

async function drawRoute(g: CanvasRenderingContext2D, pts: RoutePoint[], x: number, y: number, w: number, h: number) {
  g.save();
  round(g, x, y, w, h, 28); g.fillStyle = C.soft; g.fill(); g.clip();
  await drawMap(g, pts, x, y, w, h, 10);
  // 지도 출처 (오픈스트리트맵 이용 조건)
  g.font = `500 20px ${FONT}`;
  const tw = g.measureText(MAP_CREDIT).width;
  g.fillStyle = 'rgba(255,255,255,0.85)'; g.fillRect(x + w - tw - 28, y + h - 36, tw + 28, 36);
  g.fillStyle = C.sub; g.fillText(MAP_CREDIT, x + w - tw - 14, y + h - 11);
  g.restore();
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
