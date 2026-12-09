// 러닝 앱처럼 그리는 경로 지도 (APP-06 #17).
// 네이버 지도 키가 없는 빌드에서는 지도 대신 안내 상자를 보여준다.
import {
  NaverMapMarkerOverlay, NaverMapPathOverlay, NaverMapPolylineOverlay, NaverMapView, type NaverMapViewRef,
} from '@mj-studio/react-native-naver-map';
import Constants from 'expo-constants';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { splitSegments } from '../lib/location/filter';
import { color } from '../lib/theme';
import type { RoutePoint } from '../lib/types';

const hasMap = Boolean(Constants.expoConfig?.extra?.hasNaverMap);
const YATAP = { latitude: 37.4113, longitude: 127.1286 };

export function TrailMap({ points, interactive = true }: { points: RoutePoint[]; interactive?: boolean }) {
  const ref = useRef<NaverMapViewRef>(null);
  const [follow, setFollow] = useState(true);
  const segments = useMemo(() => splitSegments(points), [points]);
  const last = points[points.length - 1];
  const prev = points[points.length - 2];

  useEffect(() => {
    if (follow && last && ref.current) {
      ref.current.animateCameraTo({ latitude: last[0], longitude: last[1], duration: 400 });
    }
  }, [follow, last]);

  if (!hasMap) {
    return (
      <View style={[st.fill, st.placeholder]}>
        <Text style={st.phTitle}>지도</Text>
        <Text style={st.phText}>네이버 지도 키를 넣고 빌드하면 여기에 경로가 보여요</Text>
        <Text style={st.phText}>위치 점 {points.length}개 · 끊긴 구간 {Math.max(0, segments.length - 1)}개</Text>
      </View>
    );
  }

  const heading = last && prev ? (Math.atan2(last[1] - prev[1], last[0] - prev[0]) * 180) / Math.PI : 0;
  const coord = (p: RoutePoint) => ({ latitude: p[0], longitude: p[1] });

  return (
    <View style={st.fill}>
      <NaverMapView
        ref={ref}
        style={st.fill}
        initialCamera={{ ...(last ? coord(last) : YATAP), zoom: 16 }}
        isShowZoomControls={false}
        isShowCompass={false}
        isShowScaleBar={false}
        isScrollGesturesEnabled={interactive}
        isZoomGesturesEnabled={interactive}
        isRotateGesturesEnabled={false}
        isTiltGesturesEnabled={false}
        onCameraChanged={({ reason }) => { if (reason === 'Gesture') setFollow(false); }}
      >
        {segments.filter((s) => s.length >= 2).map((seg, i) => (
          <NaverMapPathOverlay key={`seg${i}`} coords={seg.map(coord)} width={8} outlineWidth={2}
            color={color.green} outlineColor="#FFFFFF" />
        ))}
        {segments.slice(1).map((seg, i) => (
          <NaverMapPolylineOverlay key={`gap${i}`} coords={[coord(segments[i][segments[i].length - 1]), coord(seg[0])]}
            width={4} color={color.sub} pattern={[8, 8]} />
        ))}
        {points[0] ? <NaverMapMarkerOverlay {...coord(points[0])} caption={{ text: '출발' }} width={28} height={36} /> : null}
        {last ? <NaverMapMarkerOverlay {...coord(last)} angle={heading} width={22} height={22}
          image={{ symbol: 'green' }} anchor={{ x: 0.5, y: 0.5 }} /> : null}
      </NaverMapView>
      {interactive && !follow ? (
        <Pressable style={st.follow} onPress={() => setFollow(true)} accessibilityRole="button">
          <Text style={st.followText}>내 위치로</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  fill: { flex: 1 },
  placeholder: { backgroundColor: color.greenSoft, alignItems: 'center', justifyContent: 'center', gap: 6, padding: 16 },
  phTitle: { fontSize: 18, fontWeight: '700', color: color.green },
  phText: { fontSize: 13, color: color.sub, textAlign: 'center' },
  follow: { position: 'absolute', right: 12, bottom: 12, backgroundColor: '#fff', borderRadius: 20, paddingHorizontal: 14, height: 44, justifyContent: 'center', elevation: 3, shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } },
  followText: { fontSize: 14, fontWeight: '700', color: color.green },
});
