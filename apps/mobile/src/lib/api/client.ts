// App API 클라이언트 (docs/04_API명세서.md §2). 서버 주소는 이 파일 한 곳에서만 쓴다.
import Constants from 'expo-constants';
import { randomUUID } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import type { AppConfig, Member } from '../types';

const API_URL: string = (Constants.expoConfig?.extra?.apiUrl as string) || 'https://ynkqpjslnwimeycjfctl.supabase.co/functions/v1/app-api';
export const APP_VERSION = Constants.expoConfig?.version ?? '0.0.0';
const TOKEN_KEY = 'member_token';
const DEVICE_KEY = 'device_id';

// 폰마다 무작위 ID (요청 제한용, 개인 식별 안 함)
let deviceId: string | null = null;
async function getDeviceId() {
  if (deviceId) return deviceId;
  deviceId = await SecureStore.getItemAsync(DEVICE_KEY).catch(() => null);
  if (!deviceId) { deviceId = randomUUID(); await SecureStore.setItemAsync(DEVICE_KEY, deviceId).catch(() => {}); }
  return deviceId;
}

// 화면이 꺼진 채 기록을 보낼 때도 읽을 수 있게 '첫 잠금 해제 뒤' 접근으로 둔다. 다른 기기로 옮겨지지 않는다
const TOKEN_OPT = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
export const getToken = () => SecureStore.getItemAsync(TOKEN_KEY, TOKEN_OPT);
export const setToken = (t: string | null) => (t ? SecureStore.setItemAsync(TOKEN_KEY, t, TOKEN_OPT) : SecureStore.deleteItemAsync(TOKEN_KEY, TOKEN_OPT));

export class ApiError extends Error {
  status: number; code: string; field?: string;
  constructor(status: number, code: string, message: string, field?: string) {
    super(message); this.status = status; this.code = code; this.field = field;
  }
}

/** 로그인이 풀렸을 때(다른 곳에서 비밀번호 초기화 등) 앱 상태를 비우는 곳. store.ts가 채운다 */
export const onSignedOut: { current: () => void } = { current: () => {} };
/** 임시 비밀번호로 들어와 새 비밀번호를 정해야 할 때. store.ts가 채운다 */
export const onPasswordRequired: { current: () => void } = { current: () => {} };
/** 앱이 너무 오래돼 서버가 받지 않을 때. store.ts가 채운다 */
export const onUpgradeRequired: { current: () => void } = { current: () => {} };

async function request<T>(path: string, init: { method?: string; body?: string; auth?: boolean } = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-App-Version': APP_VERSION,
    'X-Platform': Platform.OS === 'ios' ? 'ios' : 'android',
    'X-Device-Id': await getDeviceId(),
  };
  const token = init.auth ? await getToken() : null;
  if (token) headers.Authorization = `Member ${token}`;
  let res: Response;
  try {
    res = await fetch(API_URL + path, { method: init.method, body: init.body, headers });
  } catch {
    throw new ApiError(0, 'OFFLINE', '인터넷 연결을 확인해 주세요');
  }
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = body?.error ?? {};
    if (res.status === 401 && token && e.code === 'MEMBER_REQUIRED') { await setToken(null); onSignedOut.current(); }
    if (token && e.code === 'PASSWORD_CHANGE_REQUIRED') onPasswordRequired.current();
    if (e.code === 'UPGRADE_REQUIRED') onUpgradeRequired.current();
    throw new ApiError(res.status, e.code ?? 'SERVER_ERROR', e.message ?? '잠시 후 다시 해 주세요', e.details?.field);
  }
  return body as T;
}

export const getConfig = () => request<AppConfig>('/v1/config');

// ───────── 회원가입·로그인 ─────────

export type SignupInput = {
  name: string; gender: 'male' | 'female'; birth_date: string; phone: string; phone_owner: 'self' | 'guardian';
  nickname: string; password: string; group_id: string | null; consent_version: string;
};

export async function signup(input: SignupInput): Promise<Member> {
  const r = await request<{ member_token: string; member: Member }>('/v1/auth/signup', { method: 'POST', body: JSON.stringify(input) });
  await setToken(r.member_token);
  return r.member;
}

export type LoginResult = { member: Member } | { choose: { member_id: string; nickname: string }[] };

export async function login(phone: string, password: string, memberId?: string): Promise<LoginResult> {
  const r = await request<{ member_token?: string; member?: Member; choose?: { member_id: string; nickname: string }[] }>('/v1/auth/login', {
    method: 'POST', body: JSON.stringify({ phone, password, member_id: memberId ?? null }),
  });
  if (r.choose) return { choose: r.choose };
  await setToken(r.member_token!);
  return { member: r.member! };
}

export async function logout(): Promise<void> {
  try { await request<void>('/v1/auth/logout', { method: 'POST', auth: true, body: '{}' }); } finally { await setToken(null); }
}

export const changePassword = (current: string | null, next: string) =>
  request<Member>('/v1/members/me/password', { method: 'POST', auth: true, body: JSON.stringify({ current_password: current, new_password: next }) });

export const getMe = () => request<Member>('/v1/members/me', { auth: true });

export const updateMe = (patch: Partial<{ nickname: string; name: string; phone: string; phone_owner: 'self' | 'guardian'; group_id: string | null }>) =>
  request<Member>('/v1/members/me', { method: 'PATCH', auth: true, body: JSON.stringify(patch) });

export const requestGuardianLink = () =>
  request<{ consent_url: string; expires_at: string }>('/v1/members/me/guardian-request', { method: 'POST', auth: true, body: '{}' });

export async function deleteMe(): Promise<void> {
  await request<void>('/v1/members/me', { method: 'DELETE', auth: true });
  await setToken(null);
}

// ───────── 기록 보내기 ─────────

export type UploadSlot = { local_id: string; path: string; upload_url: string; method: string; headers: Record<string, string> };

export const requestUploads = (clientActivityId: string, photos: { local_id: string; bytes: number }[], auth: boolean) =>
  request<{ photos: UploadSlot[] }>('/v1/uploads', {
    method: 'POST', auth,
    body: JSON.stringify({ client_activity_id: clientActivityId, photos: photos.map((p) => ({ ...p, content_type: 'image/jpeg' })) }),
  });

export const submitActivity = (body: unknown, auth: boolean) =>
  request<{ activity_id: string; status: string }>('/v1/activities', { method: 'POST', auth, body: JSON.stringify(body) });

// ───────── 조회 ─────────

export type Dashboard = {
  month: string;
  plogging: { count: number; items: number; weight_kg: number };
  zero_recipe: { count: number; points: number };
  carbon_total_kg: number;
  mission: { title: string; bonus_points: number; done: boolean } | null;
  rank: { rank: number; total: number } | null;
  status: { pending: number; rejected: number };
};
export type MyRecords = {
  totals: {
    plogging: { count: number; distance_m: number; items: number; weight_kg: number; carbon_kg: number };
    zero_recipe: { count: number; points: number; carbon_kg: number };
  };
  items: { activity_id: string; type: 'plogging' | 'zero_recipe'; date: string; item_name: string | null; points: number | null;
    items: number | null; weight_kg: number | null; status: string; reject_reason?: string | null }[];
  next_cursor: string | null;
};
export type GroupRecords = {
  group: { id: string; name: string };
  totals: { activity_count: number; people: number; items: number; weight_kg: number; carbon_kg: number };
  subgroups: { id: string; name: string; activity_count: number; people: number; items: number; weight_kg: number }[];
};
export type RankingKind = 'plogging' | 'zero_recipe';
export type RankingScope = 'group' | 'subgroup' | 'member';
export type RankingPeriod = 'month' | 'year' | 'all';
export type Ranking = {
  totals: { items?: number; weight_kg?: number; carbon_kg: number; practice_count?: number };
  rows: { rank: number; id: string; label: string; weight_kg?: number; items?: number; activity_count?: number; points?: number; practice_count?: number }[];
};

export const getDashboard = () => request<Dashboard>('/v1/members/me/dashboard', { auth: true });
export const getMyRecords = (cursor?: string) =>
  request<MyRecords>(`/v1/members/me/records${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`, { auth: true });
export const getGroupRecords = (groupId: string) => request<GroupRecords>(`/v1/groups/${groupId}/records`);
export function getRanking(kind: RankingKind, scope: RankingScope, period: RankingPeriod, groupId?: string) {
  const q = new URLSearchParams({ kind, scope, period, ...(groupId ? { group_id: groupId } : {}) });
  return request<Ranking>(`/v1/ranking?${q}`);
}
