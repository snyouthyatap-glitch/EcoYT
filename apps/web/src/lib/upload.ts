// 보낼 기록 대기열 (docs/02_시스템설계서.md §5.4). 같은 기록을 여러 번 보내도 서버는 한 번만 저장한다
import { ApiError, requestUploads, submitActivity } from './api';
import { idbAll, idbDelete, idbGet, idbPut } from './idb';

export type OutboxBody = {
  auth: boolean;
  photos: { local_id: string; photo_id: string; taken_at: string; bytes: number }[];
  payload: Record<string, unknown>; // POST /v1/activities 본문 (photos 제외)
};
export type OutboxRow = {
  activity_id: string; body: OutboxBody; status: 'waiting' | 'sending' | 'done' | 'failed';
  tries: number; next_try_at: number; last_error: string | null; created_at: number;
};

const RETRY_MIN = [1, 5, 15, 60];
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

/** 앱을 열 때, 인터넷이 연결될 때, 화면이 다시 보일 때, 1분마다 부른다 */
export async function flush(force = false): Promise<void> {
  if (running || !navigator.onLine) return;
  running = true;
  try {
    const now = Date.now();
    const rows = (await outboxRows()).filter((r) => r.status === 'waiting' || r.status === 'sending' || (force && r.status === 'failed'));
    for (const row of rows) {
      if (!force && row.next_try_at > now) continue;
      try {
        await idbPut('outbox', row.activity_id, { ...row, status: 'sending' });
        changed();
        await send(row.activity_id, row.body);
        await idbPut('outbox', row.activity_id, { ...row, status: 'done', last_error: null });
        for (const p of row.body.photos) await idbDelete('photos', p.photo_id);
      } catch (e) {
        // 잘못된 값·없는 그룹은 다시 보내도 안 된다. 나머지(인터넷, 보호자 동의 대기, 서버 오류)는 다시 시도
        const permanent = e instanceof ApiError && (e.status === 400 || e.status === 404);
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

async function send(activityId: string, body: OutboxBody): Promise<void> {
  const photos: { path: string; taken_at: string }[] = [];
  if (body.photos.length) {
    const blobs = await Promise.all(body.photos.map((p) => idbGet<Blob>('photos', p.photo_id)));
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

/** 보낸 지 7일 지난 줄은 지운다 */
async function cleanup() {
  const old = Date.now() - 7 * 86400000;
  for (const r of await outboxRows()) if (r.status === 'done' && r.created_at < old) await idbDelete('outbox', r.activity_id);
}

export function startOutbox(): () => void {
  const kick = () => void flush();
  window.addEventListener('online', kick);
  document.addEventListener('visibilitychange', kick);
  const t = setInterval(kick, 60000);
  kick();
  return () => { window.removeEventListener('online', kick); document.removeEventListener('visibilitychange', kick); clearInterval(t); };
}
