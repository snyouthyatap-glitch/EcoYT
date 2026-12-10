// 플로깅 중 화면이 꺼지지 않게 (웹은 화면이 꺼지면 위치를 받지 못한다). 탭을 다시 보면 다시 켠다
type Sentinel = { release: () => Promise<void>; released: boolean };
let lock: Sentinel | null = null;
let wanted = false;

export const wakeLockSupported = () => 'wakeLock' in navigator;

async function acquire() {
  if (!wanted || !wakeLockSupported() || document.visibilityState !== 'visible') return;
  if (lock && !lock.released) return;
  try { lock = await (navigator as unknown as { wakeLock: { request: (t: 'screen') => Promise<Sentinel> } }).wakeLock.request('screen'); } catch { lock = null; }
}

const onVisible = () => { void acquire(); };

export async function keepScreenOn(): Promise<void> {
  wanted = true;
  document.addEventListener('visibilitychange', onVisible);
  await acquire();
}

export async function releaseScreen(): Promise<void> {
  wanted = false;
  document.removeEventListener('visibilitychange', onVisible);
  await lock?.release().catch(() => {});
  lock = null;
}
