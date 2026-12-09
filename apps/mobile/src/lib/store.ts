// 앱 전체 상태. 외부 라이브러리 없이 useSyncExternalStore로 구독한다.
import { useSyncExternalStore } from 'react';
import { kvGet, kvSet } from './db';
import type { AppConfig, Member, PhotoGuide, PhotoGuideMode, RoutePoint } from './types';

export type GroupEntry = {
  type: 'group'; group_id: string; group_name: string;
  subgroup_id: string | null; subgroup_name: string | null; male: number; female: number;
};
export type PersonalEntry = { type: 'personal' };

export type PloggingSession = {
  client_activity_id: string;
  entry: GroupEntry | PersonalEntry;
  started_at: string;
  ended_at: string | null;
  counts: Record<string, number>;
  location_denied: boolean;
  photos: { uri: string; taken_at: string }[];
  weight_kg: number | null;
  photo_guide_mode: PhotoGuideMode;
  distance_m: number;
};

export type LastResult = {
  client_activity_id: string; entry: GroupEntry | PersonalEntry; counts: Record<string, number>;
  distance_m: number; weight_kg: number; points: RoutePoint[];
};

type State = {
  config: AppConfig | null;
  member: Member | null;
  session: PloggingSession | null;
  points: RoutePoint[];      // 진행 중 기록의 위치 점 (폰 DB에도 저장됨)
  lastResult: LastResult | null;
  demoGuideMode: PhotoGuideMode | null; // 시연 메뉴에서 덮어쓴 사진 안내 방식
};

let state: State = {
  config: null,
  member: kvGet<Member>('member'),
  session: kvGet<PloggingSession>('session'),
  points: [],
  lastResult: kvGet<LastResult>('last_result'),
  demoGuideMode: kvGet<PhotoGuideMode>('demo_guide_mode'),
};
const listeners = new Set<() => void>();

export function getState(): State { return state; }

export function setState(patch: Partial<State>): void {
  state = { ...state, ...patch };
  if ('member' in patch) kvSet('member', patch.member);
  if ('session' in patch) kvSet('session', patch.session);
  if ('lastResult' in patch) kvSet('last_result', patch.lastResult);
  if ('demoGuideMode' in patch) kvSet('demo_guide_mode', patch.demoGuideMode);
  listeners.forEach((l) => l());
}

export function updateSession(fn: (s: PloggingSession) => PloggingSession): void {
  if (state.session) setState({ session: fn(state.session) });
}

function subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; }

export function useStore<T>(select: (s: State) => T): T {
  return useSyncExternalStore(subscribe, () => select(state));
}

// 기록할 때 쓴 방식의 안내 문구를 찾는다. 서버가 목록을 안 주면(예전 서버) 기본 두 방식으로
const FALLBACK_GUIDES: PhotoGuide[] = [
  { code: 'bag', name: '봉투 사진', camera_text: '주운 쓰레기 봉투를 찍어 주세요', box_text: null },
  { code: 'scale', name: '저울 사진', camera_text: '봉투를 저울에 올리고, 저울 숫자가 보이게 찍어 주세요', box_text: '저울 숫자를 이 칸에' },
];
export function photoGuides(config: AppConfig | null): PhotoGuide[] {
  const list = config?.rules.photo_guides;
  return list && list.length ? list : FALLBACK_GUIDES;
}
export function findGuide(config: AppConfig | null, code: PhotoGuideMode): PhotoGuide {
  const cur = config?.rules.photo_guide;
  if (cur && cur.code === code) return cur;
  return photoGuides(config).find((g) => g.code === code) ?? cur ?? FALLBACK_GUIDES[0];
}

export function guideMode(): PhotoGuideMode {
  return state.demoGuideMode ?? state.config?.rules.photo_guide_mode ?? 'bag';
}
