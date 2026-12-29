// 앱을 켤 때 한 번: 설정 받기, 로그인 상태 맞추기, 못 보낸 기록 보내기
import NetInfo from '@react-native-community/netinfo';
import { AppState, Platform } from 'react-native';
import { APP_VERSION, getConfig, getToken, setToken } from './api/client';
import { compareVersion } from './date';
import { stopTracking } from './location/task';
import { getState, setState } from './store';
import { flush } from './upload';

async function refreshConfig() {
  try {
    const config = await getConfig();
    const min = config.app?.min_version?.[Platform.OS === 'ios' ? 'ios' : 'android'];
    setState({ config, upgrade: !!config.app?.force_update && !!min && compareVersion(APP_VERSION, min) < 0 });
  } catch { /* 지난번 설정으로 계속 */ }
}

export function boot(): () => void {
  void refreshConfig();
  void (async () => {
    // 아이폰은 앱을 지워도 토큰이 남는다. 회원 정보와 토큰 중 하나만 있으면 로그아웃된 것으로 맞춘다
    const token = await getToken().catch(() => null);
    const member = getState().member;
    if (token && !member) await setToken(null);
    if (!token && member) setState({ member: null });
    void flush();
  })();
  const s = getState().session;
  if (!s?.started_at || s.ended_at) void stopTracking().catch(() => {});

  let last = Date.now();
  const net = NetInfo.addEventListener((n) => { if (n.isConnected) { if (!getState().config) void refreshConfig(); void flush(); } });
  const app = AppState.addEventListener('change', (a) => {
    if (a !== 'active') return;
    void flush();
    if (Date.now() - last > 10 * 60000) { last = Date.now(); void refreshConfig(); }
  });
  const timer = setInterval(() => void flush(), 60000);
  return () => { net(); app.remove(); clearInterval(timer); };
}
