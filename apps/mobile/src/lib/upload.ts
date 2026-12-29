// 보낼 기록 대기열 (docs/02_시스템설계서.md §5.4). 같은 기록을 여러 번 보내도 서버는 한 번만 저장한다
import { useSyncExternalStore } from 'react';
import { ApiError, getToken, requestUploads, submitActivity } from './api/client';
import { deletePoints, outboxAdd, outboxAll, outboxDelete, outboxGet, outboxUpdate, type OutboxRow } from './db';
import { cleanupPhotos, deletePhoto, photoFile } from './photos';
import { getState } from './store';

export type { OutboxRow } from './db';
export type OutboxBody = {
  auth: boolean;
  /** 개인 기록은 만든 회원으로만 보낸다 (다른 사람이 로그인한 뒤 그 사람 기록으로 들어가지 않게) */
  member_id: string | null;
  photos: { local_id: string; photo_id: string; taken_at: string }[];
  payload: Record<string, unknown>; // POST /v1/activities 본문 (photos 제외)
};

const RETRY_MIN = [1, 5, 15, 60];
// 다시 보내도 같은 결과인 오류: 잘못된 값, 없는 그룹, 하루 횟수 초과 등
const PERMANENT = new Set(['VALIDATION_FAILED', 'NOT_FOUND', 'DAILY_LIMIT', 'PHOTO_LOST']);
const listeners = new Set<() => void>();
let running = false;
let version = 0;
const changed = () => { version++; listeners.forEach((l) => l()); };
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
/** 대기열이 바뀔 때마다 화면을 다시 그린다 */
export const useOutboxVersion = () => useSyncExternalStore(subscribe, () => version);

export const bodyOf = (r: OutboxRow) => JSON.parse(r.body) as OutboxBody;

export function enqueue(activityId: string, body: OutboxBody): void {
  outboxAdd(activityId, body);
  changed();
  void flush();
}

/** 아직 못 보낸 기록 (화면 표시용). 개인 기록은 지금 로그인한 회원 것만 */
export function pendingRows(): OutboxRow[] {
  const me = getState().member?.member_id;
  return outboxAll().filter((r) => {
    if (r.status === 'done') return false;
    const b = bodyOf(r);
    return !b.auth || b.member_id === me;
  });
}

/** 앱을 열 때, 인터넷이 연결될 때, 앱으로 돌아올 때, 1분마다 부른다 */
export async function flush(force = false): Promise<void> {
  if (running) return;
  running = true;
  try {
    const token = await getToken().catch(() => null);
    for (const row of outboxAll().reverse()) {
      if (row.status === 'done' || (row.status === 'failed' && !force)) continue;
      if (!force && row.next_try_at > Date.now()) continue;
      const body = bodyOf(row);
      if (body.auth && (!token || body.member_id !== getState().member?.member_id)) continue;
      try {
        outboxUpdate(row.activity_id, { status: 'sending' });
        changed();
        await send(row.activity_id, body);
        outboxUpdate(row.activity_id, { status: 'done', last_error: null });
        deletePoints(row.activity_id);
        body.photos.forEach((p) => deletePhoto(p.photo_id));
      } catch (e) {
        const permanent = e instanceof ApiError && (PERMANENT.has(e.code) || e.status === 400 || e.status === 404);
        const tries = row.tries + 1;
        outboxUpdate(row.activity_id, {
          status: permanent ? 'failed' : 'waiting', tries,
          next_try_at: Date.now() + RETRY_MIN[Math.min(tries - 1, RETRY_MIN.length - 1)] * 60000,
          last_error: e instanceof ApiError ? e.message : '인터넷 연결을 확인해 주세요',
        });
      }
      changed();
    }
    cleanup();
  } finally {
    running = false;
  }
}

/** 못 보낸 기록을 지금 다시 보낸다 */
export async function retry(id: string): Promise<void> {
  outboxUpdate(id, { status: 'waiting', next_try_at: 0 });
  changed();
  await flush();
}

/** 못 보낸 기록을 버린다 (사진과 경로도 같이) */
export function discard(id: string): void {
  const r = outboxGet(id);
  if (!r) return;
  bodyOf(r).photos.forEach((p) => deletePhoto(p.photo_id));
  deletePoints(id);
  outboxDelete(id);
  changed();
}

/** 이 회원의 못 보낸 기록을 모두 버린다 (탈퇴할 때) */
export function discardMember(memberId: string): void {
  for (const r of outboxAll()) if (bodyOf(r).member_id === memberId) discard(r.activity_id);
}

async function send(activityId: string, body: OutboxBody): Promise<void> {
  const photos: { path: string; taken_at: string }[] = [];
  if (body.photos.length) {
    // 서버는 사진 크기(1바이트~1MB)를 미리 받는다
    const files = body.photos.map((p) => photoFile(p.photo_id));
    if (files.some((f) => !f.exists || !f.size)) throw new ApiError(400, 'PHOTO_LOST', '사진을 찾지 못했어요');
    const slots = await requestUploads(activityId, body.photos.map((p, i) => ({ local_id: p.local_id, bytes: files[i].size })), body.auth);
    for (const slot of slots.photos) {
      const i = body.photos.findIndex((p) => p.local_id === slot.local_id);
      const res = await fetch(slot.upload_url, { method: slot.method, headers: slot.headers, body: files[i] });
      if (!res.ok) throw new ApiError(res.status === 400 ? 0 : res.status, 'UPLOAD_FAILED', '사진을 보내지 못했어요');
      photos.push({ path: slot.path, taken_at: body.photos[i].taken_at });
    }
  }
  await submitActivity({ ...body.payload, photos }, body.auth);
}

/** 보낸 지 7일 지난 줄과, 어디에도 쓰이지 않는 사진을 지운다 */
function cleanup() {
  const old = Date.now() - 7 * 86400000;
  const inUse = new Set<string>(getState().session?.photos.map((p) => p.id) ?? []);
  for (const r of outboxAll()) {
    if (r.status !== 'done') bodyOf(r).photos.forEach((p) => inUse.add(p.photo_id));
    else if (r.created_at < old) outboxDelete(r.activity_id);
  }
  cleanupPhotos(inUse);
}
