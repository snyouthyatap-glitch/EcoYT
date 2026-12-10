// 플로깅 중 위치 받기. 웹은 화면이 켜져 있을 때만 위치를 받으므로 화면 켜두기(wake.ts)와 함께 쓴다
import { acceptPoint, totalDistance } from './geo';
import { getState, setState } from './store';
import type { RoutePoint } from './types';

let watchId: number | null = null;

export const geoSupported = () => 'geolocation' in navigator;

/** 위치 권한을 묻고 첫 위치를 받는다. 거절·실패면 이유를 돌려준다 */
export function askLocation(): Promise<'ok' | 'denied' | 'unavailable'> {
  if (!geoSupported()) return Promise.resolve('unavailable');
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      () => resolve('ok'),
      (e) => resolve(e.code === e.PERMISSION_DENIED ? 'denied' : 'unavailable'),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 },
    );
  });
}

export function startTracking(): void {
  if (watchId !== null || !geoSupported()) return;
  watchId = navigator.geolocation.watchPosition((pos) => {
    const { session, points } = getState();
    if (!session || session.ended_at || session.location_denied) return;
    const p: RoutePoint = [pos.coords.latitude, pos.coords.longitude, Math.round(pos.timestamp / 1000), pos.coords.accuracy ?? 999];
    if (!acceptPoint(points[points.length - 1], p)) return;
    const next = [...points, p];
    setState({ points: next, session: { ...session, distance_m: totalDistance(next) } });
  }, () => { /* 잠깐 못 받아도 계속 기다린다 */ }, { enableHighAccuracy: true, maximumAge: 3000, timeout: 30000 });
}

export function stopTracking(): void {
  if (watchId !== null) navigator.geolocation.clearWatch(watchId);
  watchId = null;
}
