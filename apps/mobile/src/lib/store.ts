// 앱 전체 상태. 외부 라이브러리 없이 useSyncExternalStore로 구독한다.
import { useSyncExternalStore } from 'react';
import { randomUUID } from 'expo-crypto';
import { onPasswordRequired, onSignedOut, onUpgradeRequired } from './api/client';
import { kvGet, kvSet, loadPoints } from './db';
import type { AppConfig, Member, PhotoGuide, PhotoGuideMode, RoutePoint } from './types';

export type GroupEntry = {
  type: 'group'; group_id: string; group_name: string;
  subgroup_id: string | null; subgroup_name: string | null; male: number; female: number;
};
export type PersonalEntry = { type: 'personal' };

/** 사진 파일은 문서 폴더(photos.ts)에 두고 여기에는 이름만 */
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
  points: RoutePoint[];      // 진행 중 기록의 위치 점 (폰 DB에도 저장됨)
  lastResult: LastResult | null;
  upgrade: boolean;          // 앱 업데이트가 필요함
};

const savedSession = kvGet<PloggingSession>('session');
let state: State = {
  config: kvGet<AppConfig>('config'), // 지난번 설정으로 먼저 그리고, 새 설정이 오면 바꾼다 (인터넷이 약해도 시작 가능)
  member: kvGet<Member>('member'),
  session: savedSession,
  // 화면 없이 위치 작업만 다시 켜질 때도 이어서 계산하도록 처음부터 불러온다
  points: savedSession ? loadPoints(savedSession.client_activity_id) : [],
  lastResult: kvGet<LastResult>('last_result'),
  upgrade: false,
};
const listeners = new Set<() => void>();

export function getState(): State { return state; }

export function setState(patch: Partial<State>): void {
  state = { ...state, ...patch };
  if ('config' in patch) kvSet('config', patch.config);
  if ('member' in patch) kvSet('member', patch.member);
  if ('session' in patch) kvSet('session', patch.session);
  if ('lastResult' in patch) kvSet('last_result', patch.lastResult);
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

export const guideMode = (): PhotoGuideMode => state.config?.rules.photo_guide_mode ?? 'bag';

export function newSession(entry: GroupEntry | PersonalEntry): PloggingSession {
  return {
    client_activity_id: randomUUID(), entry, started_at: '', ended_at: null, counts: {},
    location_denied: false, photos: [], photo_guide_mode: guideMode(), distance_m: 0,
  };
}

/** 이 시각을 넘기면 서버가 기록을 받지 않는다 (센터 설정의 최대 시간) */
export function maxEndMs(s: PloggingSession): number {
  return new Date(s.started_at).getTime() + (state.config?.rules.max_hours ?? 4) * 3600000;
}

/** 로그아웃·탈퇴로 나가는 중. 이때는 '로그인 필요' 이동을 하지 않는다 */
export const leavingMember = { current: false };

// 다른 곳에서 비밀번호가 초기화돼 로그인이 풀리면 회원 정보를 지운다
onSignedOut.current = () => setState({ member: null });
onPasswordRequired.current = () => { if (state.member) setState({ member: { ...state.member, must_change_password: true } }); };
onUpgradeRequired.current = () => setState({ upgrade: true });
