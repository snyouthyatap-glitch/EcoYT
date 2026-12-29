// 러닝 앱처럼 그리는 경로 지도 (APP-06 #17).
// 네이버 지도 키가 없는 빌드에서는 오픈스트리트맵(RouteMap)으로 그린다.
import {
  NaverMapMarkerOverlay, NaverMapPathOverlay, NaverMapPolylineOverlay, NaverMapView, type NaverMapViewRef,
} from '@mj-studio/react-native-naver-map';
import Constants from 'expo-constants';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { splitSegments } from '../lib/location/filter';
import { color } from '../lib/theme';
import type { RoutePoint } from '../lib/types';
import { RouteMap } from './RouteMap';

const hasMap = Boolean(Constants.expoConfig?.extra?.hasNaverMap);
const YATAP = { latitude: 37.4113, longitude: 127.1286 };

export function TrailMap({ points, emptyText }: { points: RoutePoint[]; emptyText?: string }) {
  return hasMap ? <NaverTrail points={points} /> : <RouteMap points={points} live emptyText={emptyText} />;
}

function NaverTrail({ points }: { points: RoutePoint[] }) {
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
        isScrollGesturesEnabled
        isZoomGesturesEnabled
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
      {!follow ? (
        <Pressable style={st.follow} onPress={() => setFollow(true)} accessibilityRole="button">
          <Text style={st.followText}>내 위치로</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  fill: { flex: 1 },
  follow: { position: 'absolute', right: 12, bottom: 12, backgroundColor: '#fff', borderRadius: 20, paddingHorizontal: 14, height: 44, justifyContent: 'center', elevation: 3, shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } },
  followText: { fontSize: 14, fontWeight: '700', color: color.green },
});
