// 서버 설정(그룹·종류 목록 등)이 있어야 그릴 수 있는 화면. 처음 켰는데 인터넷이 없으면 다시 받기
import { useState, type ReactNode } from 'react';
import { getConfig } from '../lib/api/client';
import { setState, useStore } from '../lib/store';
import type { AppConfig } from '../lib/types';
import { Button, errText, Screen, Sub } from './ui';

export function ConfigGate({ children }: { children: (c: AppConfig) => ReactNode }) {
  const config = useStore((s) => s.config);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (config) return children(config);
  const load = async () => {
    setBusy(true); setErr(null);
    try { setState({ config: await getConfig() }); } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  };
  return (
    <Screen footer={<Button title={busy ? '불러오는 중…' : '다시 불러오기'} kind="secondary" disabled={busy} onPress={() => void load()} />}>
      <Sub>{err ?? '준비하고 있어요. 오래 걸리면 인터넷 연결을 확인해 주세요.'}</Sub>
    </Screen>
  );
}
