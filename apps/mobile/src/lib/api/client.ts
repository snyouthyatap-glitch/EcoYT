// App API 클라이언트 (docs/04_API명세서.md §2). 서버 주소는 이 파일 한 곳에서만 쓴다.
// EXPO_PUBLIC_API_URL이 없으면 서버 없이 시연 가능한 모의 모드로 동작한다.
import Constants from 'expo-constants';
import { randomUUID } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import type { AppConfig, Member } from '../types';
import { mockConfig } from './mock';
import { mockDashboard, mockGroupRecords, mockMyRecords, mockRanking } from './mockStats';

const API_URL: string = (Constants.expoConfig?.extra?.apiUrl as string) || '';
export const isMock = API_URL === '';
const APP_VERSION = Constants.expoConfig?.version ?? '0.0.0';
const TOKEN_KEY = 'member_token';
const DEVICE_KEY = 'device_id';

// 폰마다 무작위 ID (요청 제한용, 개인 식별 안 함)
let deviceId: string | null = null;
async function getDeviceId() {
  if (deviceId) return deviceId;
  deviceId = await SecureStore.getItemAsync(DEVICE_KEY);
  if (!deviceId) { deviceId = randomUUID(); await SecureStore.setItemAsync(DEVICE_KEY, deviceId); }
  return deviceId;
}

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}

async function request<T>(path: string, init: RequestInit & { auth?: boolean } = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-App-Version': APP_VERSION,
    'X-Platform': 'android',
    'X-Device-Id': await getDeviceId(),
  };
  if (init.auth) {
    const token = await SecureStore.getItemAsync(TOKEN_KEY);
    if (token) headers.Authorization = `Member ${token}`;
  }
  const res = await fetch(API_URL + path, { ...init, headers: { ...headers, ...(init.headers as object) } });
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = body?.error ?? {};
    throw new ApiError(res.status, e.code ?? 'SERVER_ERROR', e.message ?? '잠시 후 다시 해 주세요');
  }
  return body as T;
}

export async function getConfig(): Promise<AppConfig> {
  if (isMock) return mockConfig;
  return request<AppConfig>('/v1/config');
}

export type NewMember = { nickname: string; gender: 'male' | 'female'; age: number; group_id: string | null };

export async function createMember(input: NewMember, consentVersion: string): Promise<Member> {
  const birth_year = new Date().getFullYear() - input.age;
  const guardian_required = input.age < 14;
  if (isMock) {
    const group = mockConfig.groups.find((g) => g.id === input.group_id);
    await SecureStore.setItemAsync(TOKEN_KEY, 'mock-token');
    return { member_id: 'mock-member', nickname: input.nickname, gender: input.gender, birth_year,
      group: group ? { id: group.id, name: group.name } : null, guardian_required };
  }
  const r = await request<{ member_id: string; member_token: string; guardian_required?: boolean }>('/v1/members', {
    method: 'POST', body: JSON.stringify({ ...input, consent_version: consentVersion }),
  });
  await SecureStore.setItemAsync(TOKEN_KEY, r.member_token);
  return getMe();
}

export async function getMe(): Promise<Member> {
  return request<Member>('/v1/members/me', { auth: true });
}

export async function requestGuardianLink(): Promise<{ consent_url: string; expires_at: string }> {
  return request('/v1/members/me/guardian-request', { method: 'POST', auth: true, body: '{}' });
}

export async function deleteMe(): Promise<void> {
  if (!isMock) await request<void>('/v1/members/me', { method: 'DELETE', auth: true });
  await SecureStore.deleteItemAsync(TOKEN_KEY);
}

export type UploadSlot = { local_id: string; path: string; upload_url: string; method: string; headers: Record<string, string> };

export async function requestUploads(clientActivityId: string, photos: { local_id: string; bytes: number }[], auth: boolean) {
  return request<{ photos: UploadSlot[] }>('/v1/uploads', {
    method: 'POST', auth,
    body: JSON.stringify({ client_activity_id: clientActivityId, photos: photos.map((p) => ({ ...p, content_type: 'image/jpeg' })) }),
  });
}

export async function submitActivity(body: unknown, auth: boolean) {
  return request<{ activity_id: string; status: string }>('/v1/activities', { method: 'POST', auth, body: JSON.stringify(body) });
}

// ───────── 조회 (§2.6 ~ §2.8). 모의 모드는 시연용 예시 숫자 ─────────

export type MyRecords = typeof mockMyRecords;
export type GroupRecords = ReturnType<typeof mockGroupRecords>;
export type RankingKind = 'plogging' | 'zero_recipe';
export type RankingScope = 'group' | 'subgroup' | 'member';
export type RankingPeriod = 'month' | 'year' | 'all';
export type Ranking = ReturnType<typeof mockRanking>;

export type Dashboard = typeof mockDashboard;
export async function getDashboard(): Promise<Dashboard> {
  if (isMock) return mockDashboard;
  return request<Dashboard>('/v1/members/me/dashboard', { auth: true });
}
export async function getMyRecords(): Promise<MyRecords> {
  if (isMock) return mockMyRecords;
  return request<MyRecords>('/v1/members/me/records', { auth: true });
}
export async function getGroupRecords(groupId: string): Promise<GroupRecords> {
  if (isMock) return mockGroupRecords(groupId);
  return request<GroupRecords>(`/v1/groups/${groupId}/records`);
}
export async function getRanking(kind: RankingKind, scope: RankingScope, period: RankingPeriod, groupId?: string): Promise<Ranking> {
  if (isMock) return mockRanking(kind, scope, period, groupId);
  const q = new URLSearchParams({ kind, scope, period, ...(groupId ? { group_id: groupId } : {}) });
  return request<Ranking>(`/v1/ranking?${q}`);
}
