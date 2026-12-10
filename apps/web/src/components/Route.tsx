// 걸은 경로를 선으로 그린다 (지도 없이). 끊긴 구간은 점선
import { useMemo } from 'react';
import { project } from '../lib/card';
import { splitSegments } from '../lib/geo';
import type { RoutePoint } from '../lib/types';

const W = 400, H = 300, PAD = 24;

export function Route({ points, emptyText }: { points: RoutePoint[]; emptyText?: string }) {
  const d = useMemo(() => {
    if (points.length < 2) return null;
    const proj = project(points, W - PAD * 2, H - PAD * 2);
    const xy = (p: RoutePoint) => { const [x, y] = proj(p); return `${(x + PAD).toFixed(1)},${(y + PAD).toFixed(1)}`; };
    const segs = splitSegments(points);
    return {
      lines: segs.map((s) => s.map(xy).join(' ')),
      gaps: segs.slice(1).map((s, i) => [xy(segs[i][segs[i].length - 1]), xy(s[0])]),
      start: xy(points[0]).split(',').map(Number), end: xy(points[points.length - 1]).split(',').map(Number),
    };
  }, [points]);
  return (
    <>
      <svg className="route" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" role="img" aria-label="걸은 경로">
        {d ? (
          <g fill="none" stroke="#1F6B45" strokeLinecap="round" strokeLinejoin="round">
            {d.gaps.map(([a, b], i) => <polyline key={`g${i}`} points={`${a} ${b}`} strokeWidth={3} strokeDasharray="6 7" />)}
            {d.lines.map((l, i) => (l.includes(' ') ? <polyline key={i} points={l} strokeWidth={5} /> : null))}
            <circle cx={d.start[0]} cy={d.start[1]} r={7} fill="#fff" strokeWidth={3} />
            <circle cx={d.end[0]} cy={d.end[1]} r={7} fill="#1F6B45" stroke="#fff" strokeWidth={3} />
          </g>
        ) : null}
      </svg>
      {!d && emptyText ? <div className="route-empty">{emptyText}</div> : null}
    </>
  );
}
