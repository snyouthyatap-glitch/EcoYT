// 보낼 기록 대기열 (docs/02_시스템설계서.md §5.4). 같은 기록을 여러 번 보내도 서버는 한 번만 저장한다
import { ApiError, getToken, requestUploads, submitActivity } from './api';
import { idbAll, idbDelete, idbGet, idbPut } from './idb';
import { cleanupPhotos, deletePhoto, getPhoto } from './photos';
import { getState } from './store';

export type OutboxBody = {
  auth: boolean;
  /** 개인 기록은 만든 회원으로만 보낸다 (다른 사람이 로그인한 뒤 그 사람 기록으로 들어가지 않게) */
  member_id: string | null;
  photos: { local_id: string; photo_id: string; taken_at: string; bytes: number }[];
  payload: Record<string, unknown>; // POST /v1/activities 본문 (photos 제외)
};
export type OutboxRow = {
  activity_id: string; body: OutboxBody; status: 'waiting' | 'sending' | 'done' | 'failed';
  tries: number; next_try_at: number; last_error: string | null; created_at: number;
};

const RETRY_MIN = [1, 5, 15, 60];
// 다시 보내도 같은 결과인 오류: 잘못된 값, 없는 그룹, 하루 횟수 초과 등
const PERMANENT = new Set(['VALIDATION_FAILED', 'NOT_FOUND', 'DAILY_LIMIT', 'PHOTO_LOST']);
const listeners = new Set<() => void>();
let running = false;

export const onOutboxChange = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const changed = () => listeners.forEach((l) => l());

export async function enqueue(activityId: string, body: OutboxBody): Promise<void> {
  const row: OutboxRow = { activity_id: activityId, body, status: 'waiting', tries: 0, next_try_at: 0, last_error: null, created_at: Date.now() };
  await idbPut('outbox', activityId, row);
  changed();
  void flush();
}

export const outboxRow = (id: string) => idbGet<OutboxRow>('outbox', id);
export const outboxRows = () => idbAll<OutboxRow>('outbox');

/** 이 회원(또는 그룹 기록)이 지금 보낼 수 있는 줄인가 */
function sendable(r: OutboxRow): boolean {
  if (!r.body.auth) return true;
  const me = getState().member;
  return !!me && !!getToken() && (r.body.member_id === null || r.body.member_id === me.member_id);
}

/** 아직 못 보낸 기록 (화면 표시용). 개인 기록은 지금 로그인한 회원 것만 */
export async function pendingRows(): Promise<OutboxRow[]> {
  const me = getState().member?.member_id;
  return (await outboxRows())
    .filter((r) => r.status !== 'done' && (!r.body.auth || r.body.member_id === me || r.body.member_id === null))
    .sort((a, b) => b.created_at - a.created_at);
}

/** 앱을 열 때, 인터넷이 연결될 때, 화면이 다시 보일 때, 1분마다 부른다 */
export async function flush(force = false): Promise<void> {
  if (running || !navigator.onLine) return;
  running = true;
  try {
    const now = Date.now();
    const rows = (await outboxRows()).filter((r) => r.status === 'waiting' || r.status === 'sending' || (force && r.status === 'failed'));
    for (const row of rows) {
      if (!force && row.next_try_at > now) continue;
      if (!sendable(row)) continue;
      try {
        await idbPut('outbox', row.activity_id, { ...row, status: 'sending' });
        changed();
        await send(row.activity_id, row.body);
        await idbPut('outbox', row.activity_id, { ...row, status: 'done', last_error: null });
        for (const p of row.body.photos) await deletePhoto(p.photo_id);
      } catch (e) {
        const permanent = e instanceof ApiError && (PERMANENT.has(e.code) || e.status === 400 || e.status === 404);
        const tries = row.tries + 1;
        await idbPut('outbox', row.activity_id, {
          ...row, status: permanent ? 'failed' : 'waiting', tries,
          next_try_at: Date.now() + RETRY_MIN[Math.min(tries - 1, RETRY_MIN.length - 1)] * 60000,
          last_error: e instanceof Error ? e.message : String(e),
        });
      }
      changed();
    }
    await cleanup();
  } finally {
    running = false;
  }
}

/** 못 보낸 기록을 지금 다시 보낸다 */
export async function retry(id: string): Promise<void> {
  const r = await outboxRow(id);
  if (!r) return;
  await idbPut('outbox', id, { ...r, status: 'waiting', next_try_at: 0 });
  changed();
  await flush();
}

/** 못 보낸 기록을 버린다 (사진도 같이) */
export async function discard(id: string): Promise<void> {
  const r = await outboxRow(id);
  if (!r) return;
  for (const p of r.body.photos) await deletePhoto(p.photo_id);
  await idbDelete('outbox', id);
  changed();
}

async function send(activityId: string, body: OutboxBody): Promise<void> {
  const photos: { path: string; taken_at: string }[] = [];
  if (body.photos.length) {
    const blobs = await Promise.all(body.photos.map((p) => getPhoto(p.photo_id)));
    if (blobs.some((b) => !b)) throw new ApiError(400, 'PHOTO_LOST', '사진을 찾지 못했어요');
    const slots = await requestUploads(activityId, body.photos.map((p, i) => ({ local_id: p.local_id, bytes: blobs[i]!.size })), body.auth);
    for (const slot of slots.photos) {
      const i = body.photos.findIndex((p) => p.local_id === slot.local_id);
      const res = await fetch(slot.upload_url, { method: slot.method, headers: slot.headers, body: blobs[i]! });
      if (!res.ok) throw new Error('사진을 보내지 못했어요');
      photos.push({ path: slot.path, taken_at: body.photos[i].taken_at });
    }
  }
  await submitActivity({ ...body.payload, photos }, body.auth);
}

/** 보낸 지 7일 지난 줄과, 어디에도 쓰이지 않는 사진을 지운다 */
async function cleanup() {
  const old = Date.now() - 7 * 86400000;
  const rows = await outboxRows();
  for (const r of rows) if (r.status === 'done' && r.created_at < old) await idbDelete('outbox', r.activity_id);
  const inUse = new Set<string>(getState().session?.photos.map((p) => p.id) ?? []);
  for (const r of rows) if (r.status !== 'done') for (const p of r.body.photos) inUse.add(p.photo_id);
  await cleanupPhotos(inUse);
}

export function startOutbox(): () => void {
  const kick = () => void flush();
  window.addEventListener('online', kick);
  document.addEventListener('visibilitychange', kick);
  const t = setInterval(kick, 60000);
  kick();
  return () => { window.removeEventListener('online', kick); document.removeEventListener('visibilitychange', kick); clearInterval(t); };
}
