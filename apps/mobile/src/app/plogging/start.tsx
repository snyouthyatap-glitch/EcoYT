// APP-05 위치 권한 확인 → 기록 시작
import * as Location from 'expo-location';
import { randomUUID } from 'expo-crypto';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Linking } from 'react-native';
import { Button, Card, Check, Label, Screen, Sub } from '../../components/ui';
import { startTracking } from '../../lib/location/task';
import { getState, guideMode, setState, updateSession } from '../../lib/store';

export default function Start() {
  const isGroup = getState().session?.entry.type === 'group';
  const [ready, setReady] = useState(isGroup); // 그룹은 앞 화면에서 이미 확인함
  const [denied, setDenied] = useState(false);

  const begin = async (withLocation: boolean) => {
    if (!getState().session) {
      setState({
        session: { client_activity_id: randomUUID(), entry: { type: 'personal' }, started_at: '', ended_at: null, counts: {},
          location_denied: false, photos: [], weight_kg: null, photo_guide_mode: guideMode(), distance_m: 0 },
        points: [],
      });
    }
    if (withLocation) {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) { setDenied(true); return; }
      try { await startTracking(); } catch {
        Alert.alert('위치를 켜 주세요', '휴대폰 설정에서 위치(GPS)를 켜면 경로가 기록돼요.');
        return;
      }
    }
    updateSession((s) => ({ ...s, started_at: new Date().toISOString(), location_denied: !withLocation }));
    router.replace('/plogging/run');
  };

  return (
    <Screen footer={<>
      <Button title="시작" disabled={!ready} onPress={() => begin(true)} />
      {denied ? <Button title="위치 없이 시작" kind="secondary" onPress={() => begin(false)} /> : null}
    </>}>
      <Card>
        <Label>걸은 경로를 기록해요</Label>
        <Sub>위치 권한을 "앱 사용 중에만 허용"으로 골라 주세요. 화면이 꺼져도 알림이 떠 있는 동안 계속 기록해요.</Sub>
        <Sub>갤럭시는 배터리 절전 때문에 기록이 끊길 수 있어요. 설정 › 배터리 › 백그라운드 사용 제한에서 지구롭게를 "제한 없음"으로 바꿔 주세요.</Sub>
      </Card>
      {denied ? (
        <Card>
          <Label>위치 권한이 꺼져 있어요</Label>
          <Sub>설정에서 위치를 허용하거나, 위치 없이 시작할 수 있어요 (거리는 0으로 기록돼요).</Sub>
          <Button title="설정 열기" kind="secondary" onPress={() => Linking.openSettings()} />
        </Card>
      ) : null}
      {!isGroup ? <Card><Check checked={ready} onToggle={() => setReady(!ready)}>쓰레기봉투와 집게를 챙겼나요?</Check></Card> : null}
    </Screen>
  );
}
