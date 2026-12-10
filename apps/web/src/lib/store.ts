// 앱 전체 상태. useSyncExternalStore로 구독하고, 작은 값은 localStorage에 남긴다 (새로고침·앱 다시 열기에도 이어짐)
import { useSyncExternalStore } from 'react';
import { onPasswordRequired, onSignedOut } from './api';
import { uuid } from './uuid';
import type { AppConfig, Member, PhotoGuide, PhotoGuideMode, RoutePoint } from './types';

export type GroupEntry = {
  type: 'group'; group_id: string; group_name: string;
  subgroup_id: string | null; subgroup_name: string | null; male: number; female: number;
};
export type PersonalEntry = { type: 'personal' };

/** 사진 원본은 IndexedDB(photos)에 두고 여기에는 키만 */
export type PhotoRef = { id: string; taken_at: string };

export type PloggingSession = {
  client_activity_id: string;
  entry: GroupEntry | PersonalEntry;
  started_at: string;
  ended_at: string | null;
  counts: Record<string, number>;
  location_denied: boolean;
  photos: PhotoRef[];
  photo_guide_mode: PhotoGuideMode;
  distance_m: number;
};

export type LastResult = {
  client_activity_id: string; entry: GroupEntry | PersonalEntry; counts: Record<string, number>;
  distance_m: number; weight_kg: number; points: RoutePoint[]; finished_at: string;
};

type State = {
  config: AppConfig | null;
  member: Member | null;
  session: PloggingSession | null;
  points: RoutePoint[];
  lastResult: LastResult | null;
};

const KEYS = { config: 'jg.config', member: 'jg.member', session: 'jg.session', points: 'jg.points', lastResult: 'jg.last_result' } as const;

function load<T>(key: string): T | null {
  try { const v = localStorage.getItem(key); return v ? (JSON.parse(v) as T) : null; } catch { return null; }
}
function save(key: string, v: unknown) {
  try {
    if (v === null || v === undefined) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(v));
  } catch { /* 저장 공간이 꽉 차도 화면은 계속 */ }
}

let state: State = {
  config: load<AppConfig>(KEYS.config), // 지난번 설정으로 먼저 그리고, 새 설정이 오면 바꾼다 (인터넷이 약해도 시작 가능)
  member: load<Member>(KEYS.member),
  session: load<PloggingSession>(KEYS.session),
  points: load<RoutePoint[]>(KEYS.points) ?? [],
  lastResult: load<LastResult>(KEYS.lastResult),
};
const listeners = new Set<() => void>();

export const getState = (): State => state;

export function setState(patch: Partial<State>): void {
  state = { ...state, ...patch };
  for (const k of Object.keys(patch) as (keyof State)[]) save(KEYS[k], state[k]);
  listeners.forEach((l) => l());
}

export function updateSession(fn: (s: PloggingSession) => PloggingSession): void {
  if (state.session) setState({ session: fn(state.session) });
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

export function useStore<T>(select: (s: State) => T): T {
  return useSyncExternalStore(subscribe, () => select(state));
}

/** 로그아웃·탈퇴로 나가는 중. 이때는 '로그인 필요' 이동을 하지 않는다 (화면 전환이 늦게 반영돼서) */
export const leavingMember = { current: false };

// 다른 곳에서 비밀번호가 초기화돼 로그인이 풀리면 회원 정보를 지운다
onSignedOut.current = () => setState({ member: null });
onPasswordRequired.current = () => { if (state.member) setState({ member: { ...state.member, must_change_password: true } }); };

// 사진 안내 문구. 서버가 목록을 안 주면 기본 두 방식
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
export const guideMode = (): PhotoGuideMode => state.config?.rules.photo_guide_mode ?? 'bag';

export function newSession(entry: GroupEntry | PersonalEntry): PloggingSession {
  return {
    client_activity_id: uuid(), entry, started_at: '', ended_at: null, counts: {},
    location_denied: false, photos: [], photo_guide_mode: guideMode(), distance_m: 0,
  };
}
