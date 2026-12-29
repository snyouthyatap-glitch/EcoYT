// 걸은 경로를 지도 위에 그린다. 기본 그림(Image+SVG)이라 인증 카드로 저장할 때도 지도가 같이 찍힌다.
// 네이버 지도는 화면 저장에 찍히지 않아 결과·카드에는 쓰지 않는다. 지도를 못 받으면 연한 초록 바탕에 경로만
import { useEffect, useMemo, useRef, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { APP_VERSION } from '../lib/api/client';
import { splitSegments } from '../lib/location/filter';
import { color } from '../lib/theme';
import { fitView, MAP_CREDIT, pathOf, tilesFor, toView } from '../lib/tiles';
import type { RoutePoint } from '../lib/types';

// 오픈스트리트맵 이용 조건: 어떤 앱인지 밝힌다
const HEADERS = { 'User-Agent': `Jigurobge/${APP_VERSION} (kr.or.snyouth.jigurobge)` };

export function RouteMap({ points, live, emptyText, onReady }: {
  points: RoutePoint[]; live?: boolean; emptyText?: string;
  /** 지도 조각을 다 받았을 때 (카드 저장이 기다린다) */
  onReady?: () => void;
}) {
  const [size, setSize] = useState<[number, number]>([0, 0]);
  const [w, h] = size;
  const left = useRef(new Set<string>());
  const draw = useMemo(() => {
    if (!points.length || !w || !h) return null;
    const v = fitView(points, w, h, Math.max(20, Math.min(w, h) * 0.12), live ? 18 : undefined);
    const segs = splitSegments(points);
    return {
      tiles: tilesFor(v),
      lines: segs.filter((s) => s.length > 1).map((s) => pathOf(v, s)),
      gaps: segs.slice(1).map((s, i) => pathOf(v, [segs[i][segs[i].length - 1], s[0]])),
      from: toView(v, points[0]), to: toView(v, points[points.length - 1]),
    };
  }, [points, w, h, live]);

  useEffect(() => { left.current = new Set(draw?.tiles.map((t) => t.key)); }, [draw]);
  const settled = (key: string) => { if (left.current.delete(key) && left.current.size === 0) onReady?.(); };

  return (
    <View style={st.fill} accessible accessibilityRole="image" accessibilityLabel="걸은 경로"
      onLayout={(e) => { const l = e.nativeEvent.layout; setSize([Math.round(l.width), Math.round(l.height)]); }}>
      {draw ? (
        <>
          {draw.tiles.map((t) => (
            <Image key={t.key} source={{ uri: t.url, headers: HEADERS }} fadeDuration={0} resizeMode="stretch"
              onLoad={() => settled(t.key)} onError={() => settled(t.key)}
              style={{ position: 'absolute', left: t.x, top: t.y, width: t.size + 0.5, height: t.size + 0.5 }} />
          ))}
          <Svg width={w} height={h} style={StyleSheet.absoluteFill}>
            {draw.lines.map((d, i) => <Path key={`o${i}`} d={d} stroke="#fff" strokeWidth={9} strokeLinecap="round" strokeLinejoin="round" fill="none" />)}
            {draw.gaps.map((d, i) => <Path key={`g${i}`} d={d} stroke={color.green} strokeWidth={3} strokeDasharray={[6, 7]} fill="none" />)}
            {draw.lines.map((d, i) => <Path key={`l${i}`} d={d} stroke={color.green} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" fill="none" />)}
            <Circle cx={draw.from[0]} cy={draw.from[1]} r={7} fill="#fff" stroke={color.green} strokeWidth={3} />
            <Circle cx={draw.to[0]} cy={draw.to[1]} r={7} fill={color.green} stroke="#fff" strokeWidth={3} />
          </Svg>
          <Text style={st.credit} maxFontSizeMultiplier={1}>{MAP_CREDIT}</Text>
        </>
      ) : emptyText ? <View style={st.empty}><Text style={st.emptyText}>{emptyText}</Text></View> : null}
    </View>
  );
}

const st = StyleSheet.create({
  fill: { flex: 1, backgroundColor: color.greenSoft, overflow: 'hidden' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16 },
  emptyText: { fontSize: 15, color: color.sub, textAlign: 'center' },
  credit: { position: 'absolute', right: 0, bottom: 0, fontSize: 10, color: color.sub, backgroundColor: 'rgba(255,255,255,0.85)', paddingHorizontal: 6, paddingVertical: 2 },
});
