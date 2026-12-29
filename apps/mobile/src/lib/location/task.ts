// 화면이 꺼져도 위치를 받는 백그라운드 작업.
// 이 파일은 앱 시작 때(루트 _layout) 반드시 불러와야 한다: 작업 정의가 먼저 있어야 함.
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { PermissionsAndroid, Platform } from 'react-native';
import { addPoint } from '../db';
import { getState, maxEndMs, setState } from '../store';
import type { RoutePoint } from '../types';
import { acceptPoint, totalDistance } from './filter';

export const LOCATION_TASK = 'jigurobge-location';

TaskManager.defineTask<{ locations: Location.LocationObject[] }>(LOCATION_TASK, async ({ data, error }) => {
  if (error || !data) return;
  const { session, points } = getState();
  if (!session || !session.started_at || session.ended_at) return;
  // 끝내기를 잊고 최대 시간이 지나면 위치를 더 모으지 않는다
  if (Date.now() > maxEndMs(session)) { await stopTracking().catch(() => {}); return; }
  let pts = points;
  for (const loc of data.locations) {
    const p: RoutePoint = [loc.coords.latitude, loc.coords.longitude, Math.round(loc.timestamp / 1000), loc.coords.accuracy ?? 999];
    if (!acceptPoint(pts[pts.length - 1], p)) continue;
    addPoint(session.client_activity_id, p);
    pts = [...pts, p];
  }
  if (pts !== points) setState({ points: pts, session: { ...session, distance_m: totalDistance(pts) } });
});

export type LocationAnswer = 'ok' | 'approximate' | 'denied' | 'blocked' | 'off';

/** 위치 권한을 묻는다. 정확한 위치가 꺼져 있으면(approximate) 경로를 그릴 수 없다 */
export async function askLocation(): Promise<LocationAnswer> {
  const perm = await Location.requestForegroundPermissionsAsync();
  if (!perm.granted) return perm.canAskAgain ? 'denied' : 'blocked';
  if (!(await Location.hasServicesEnabledAsync())) return 'off';
  if (perm.android?.accuracy === 'coarse' || perm.ios?.accuracy === 'reduced') return 'approximate';
  // 안드로이드 13부터는 '기록 중' 알림에도 허락이 필요하다. 거절해도 기록은 된다
  if (Platform.OS === 'android' && Platform.Version >= 33) {
    await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS).catch(() => {});
  }
  return 'ok';
}

export async function startTracking(): Promise<void> {
  if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) return;
  await Location.startLocationUpdatesAsync(LOCATION_TASK, {
    accuracy: Location.Accuracy.High,
    timeInterval: 5000,
    distanceInterval: 5,
    pausesUpdatesAutomatically: false,
    activityType: Location.LocationActivityType.Fitness,
    showsBackgroundLocationIndicator: true,
    foregroundService: {
      notificationTitle: '지구롭게 플로깅 중',
      notificationBody: '걸은 경로를 기록하고 있어요. 끝내기를 누르면 멈춰요',
      notificationColor: '#1F6B45',
    },
  });
}

export async function stopTracking(): Promise<void> {
  if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) {
    await Location.stopLocationUpdatesAsync(LOCATION_TASK);
  }
}
