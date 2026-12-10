// 업로드 대기열 (docs/02_시스템설계서.md §5.4). 같은 기록을 여러 번 보내도 서버는 한 번만 저장한다.
import { ApiError, isMock, requestUploads, submitActivity } from './api/client';
import { deletePoints, outboxAdd, outboxDue, outboxUpdate } from './db';

export type OutboxBody = {
  auth: boolean;
  photos: { local_id: string; uri: string; taken_at: string; bytes: number }[];
  payload: Record<string, unknown>; // POST /v1/activities 본문 (photos 제외)
};

const RETRY_MIN = [1, 5, 15, 60];
let running = false;

export function enqueue(activityId: string, body: OutboxBody): void {
  outboxAdd(activityId, body);
  void flush();
}

/** 앱을 열 때, 인터넷이 연결될 때, 기록을 끝냈을 때 부른다. */
export async function flush(): Promise<void> {
  if (running) return;
  running = true;
  try {
    for (const row of outboxDue(Date.now())) {
      const body = JSON.parse(row.body) as OutboxBody;
      try {
        outboxUpdate(row.activity_id, { status: 'sending' });
        await send(row.activity_id, body);
        outboxUpdate(row.activity_id, { status: 'done', last_error: null });
        deletePoints(row.activity_id);
      } catch (e) {
        // 잘못된 값·없는 그룹은 다시 보내도 안 된다. 나머지(사진 미완료, 보호자 동의 대기, 서버 오류)는 다시 시도
        const permanent = e instanceof ApiError && (e.status === 400 || e.status === 404);
        const tries = row.tries + 1;
        outboxUpdate(row.activity_id, {
          status: permanent ? 'failed' : 'waiting',
          tries,
          next_try_at: Date.now() + RETRY_MIN[Math.min(tries - 1, RETRY_MIN.length - 1)] * 60000,
          last_error: e instanceof Error ? e.message : String(e),
        });
      }
    }
  } finally {
    running = false;
  }
}

async function send(activityId: string, body: OutboxBody): Promise<void> {
  if (isMock) { await new Promise((r) => setTimeout(r, 600)); return; }
  const photos: { path: string; taken_at: string }[] = [];
  if (body.photos.length) {
    // 서버는 사진 크기(1바이트~1MB)를 미리 받는다. 파일을 먼저 읽어 크기를 잰다
    const files = await Promise.all(body.photos.map(async (p) => (await fetch(p.uri)).blob()));
    const slots = await requestUploads(activityId, body.photos.map((p, i) => ({ local_id: p.local_id, bytes: files[i].size })), body.auth);
    for (const slot of slots.photos) {
      const i = body.photos.findIndex((p) => p.local_id === slot.local_id);
      const res = await fetch(slot.upload_url, { method: slot.method, headers: slot.headers, body: files[i] });
      if (!res.ok) throw new Error('사진을 보내지 못했어요');
      photos.push({ path: slot.path, taken_at: body.photos[i].taken_at });
    }
  }
  await submitActivity({ ...body.payload, photos }, body.auth);
}
