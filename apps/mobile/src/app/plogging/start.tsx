// APP-05 위치 권한 확인 → 기록 시작
import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { Linking, Platform } from 'react-native';
import { ConfigGate } from '../../components/ConfigGate';
import { Button, Card, Check, Label, Notice, Screen, Sub } from '../../components/ui';
import { askLocation, startTracking, type LocationAnswer } from '../../lib/location/task';
import { updateSession, useStore } from '../../lib/store';

const PROBLEM: Record<Exclude<LocationAnswer, 'ok'>, [string, string]> = {
  denied: ['위치를 쓸 수 없어요', '위치 권한이 없으면 걸은 경로와 거리를 기록하지 못해요.'],
  blocked: ['위치를 쓸 수 없어요', '폰 설정에서 지구롭게의 위치 권한을 바꿀 수 있어요.'],
  approximate: ['정확한 위치가 꺼져 있어요', '대략적인 위치로는 걸은 경로를 그릴 수 없어요. 폰 설정에서 지구롭게의 "정확한 위치"를 켤 수 있어요.'],
  off: ['폰의 위치(GPS)가 꺼져 있어요', '위치를 켠 다음 다시 시작해 주세요.'],
};

export default function StartScreen() { return <ConfigGate>{() => <Start />}</ConfigGate>; }

function Start() {
  const session = useStore((s) => s.session);
  const isGroup = session?.entry.type === 'group';
  const [ready, setReady] = useState(isGroup); // 그룹은 앞 화면에서 이미 확인함
  const [problem, setProblem] = useState<Exclude<LocationAnswer, 'ok'> | null>(null);
  const [busy, setBusy] = useState(false);
  if (!session) return <Redirect href="/" />;

  const begin = async (withLocation: boolean) => {
    if (busy) return;
    setBusy(true);
    try {
      if (withLocation) {
        const r = await askLocation();
        if (r !== 'ok') { setProblem(r); return; }
        try { await startTracking(); } catch { setProblem('off'); return; }
      }
      updateSession((s) => ({ ...s, started_at: new Date().toISOString(), location_denied: !withLocation }));
      router.replace('/plogging/run');
    } finally { setBusy(false); }
  };

  return (
    <Screen footer={<>
      <Button title={busy ? '위치 확인 중…' : problem ? '다시 시작해 보기' : '시작'} disabled={!ready || busy} onPress={() => void begin(true)} />
      {problem ? <Button title="위치 없이 시작" kind="secondary" disabled={!ready || busy} onPress={() => void begin(false)} /> : null}
    </>}>
      <Card>
        <Label>걸은 경로를 기록해요</Label>
        <Sub>시작부터 끝내기를 누를 때까지 위치를 모아 걸은 거리와 경로를 기록해요. 화면을 끄거나 다른 앱을 쓰는 동안에도 기록하고, 끝내면 바로 멈춰요.</Sub>
        <Sub>경로는 활동 기록과 함께 야탑유스센터로 보내요. 광고에는 쓰지 않아요.</Sub>
      </Card>
      {Platform.OS === 'android' ? <Sub>갤럭시에서 경로가 끊기면 설정 › 배터리 › 백그라운드 앱 사용 제한에서 지구롭게를 빼 주세요.</Sub> : null}
      {problem ? (
        <Card>
          <Label>{PROBLEM[problem][0]}</Label>
          <Notice tone="warn">{PROBLEM[problem][1]}</Notice>
          <Sub>위치 없이 시작할 수도 있어요 (거리는 0으로 기록돼요).</Sub>
          {problem !== 'off' ? <Button title="설정 열기" kind="secondary" onPress={() => void Linking.openSettings()} /> : null}
        </Card>
      ) : null}
      {!isGroup ? <Card><Check checked={ready} onToggle={() => setReady(!ready)}>쓰레기봉투와 집게를 챙겼나요?</Check></Card> : null}
    </Screen>
  );
}
