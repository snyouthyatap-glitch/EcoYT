// 걸은 경로를 지도 위에 그린다 (수정목록 26번). 지도를 못 받으면 연한 초록 바탕에 경로만. 끊긴 구간은 점선
import { useEffect, useRef, useState } from 'react';
import { MAP_CREDIT, drawMap } from '../lib/basemap';
import type { RoutePoint } from '../lib/types';

export function Route({ points, emptyText }: { points: RoutePoint[]; emptyText?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState<[number, number]>([0, 0]);
  const has = points.length >= 2;

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize([Math.round(e.contentRect.width), Math.round(e.contentRect.height)]));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const cv = canvas.current;
    const [w, h] = size;
    if (!cv || !has || !w || !h) return;
    let stale = false;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const paint = (src: HTMLCanvasElement) => {
      if (stale) return;
      cv.width = src.width; cv.height = src.height;
      cv.getContext('2d')!.drawImage(src, 0, 0);
    };
    const layer = () => {
      const off = document.createElement('canvas');
      off.width = w * dpr; off.height = h * dpr;
      const g = off.getContext('2d')!;
      g.scale(dpr, dpr);
      g.fillStyle = '#E5F0E8'; g.fillRect(0, 0, w, h);
      return { off, g };
    };
    // 먼저 경로만 바로 그리고, 지도 조각을 다 받으면 지도와 함께 다시 그린다
    const quick = layer();
    let done = false;
    void drawMap(quick.g, points, 0, 0, w, h, 5, false).then(() => { if (!done) paint(quick.off); });
    const full = layer();
    void drawMap(full.g, points, 0, 0, w, h, 5).then(() => { done = true; paint(full.off); });
    return () => { stale = true; };
  }, [points, size, has]);

  return (
    <div ref={box} className="route" role="img" aria-label="걸은 경로">
      {has ? <canvas ref={canvas} /> : null}
      {has ? <span className="map-credit">{MAP_CREDIT}</span> : null}
      {!has && emptyText ? <div className="route-empty">{emptyText}</div> : null}
    </div>
  );
}
