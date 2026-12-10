// 찍은 사진 저장소. 예전 iOS 사파리는 IndexedDB에 Blob을 넣지 못하는 경우가 있어 ArrayBuffer로 둔다
import { idbAll, idbDelete, idbGet, idbPut } from './idb';

type Stored = { id: string; type: string; buf: ArrayBuffer; at: number };

export async function putPhoto(id: string, blob: Blob): Promise<void> {
  await idbPut('photos', id, { id, type: blob.type || 'image/jpeg', buf: await blob.arrayBuffer(), at: Date.now() } satisfies Stored);
}
export async function getPhoto(id: string): Promise<Blob | null> {
  const v = await idbGet<Stored | Blob>('photos', id);
  if (!v) return null;
  return v instanceof Blob ? v : new Blob([v.buf], { type: v.type });
}
export const deletePhoto = (id: string) => idbDelete('photos', id);

/** 어디에도 쓰이지 않는 사진을 지운다 (찍고 기록하지 않은 사진 등). 방금 찍은 것은 1시간 남겨 둔다 */
export async function cleanupPhotos(inUse: Set<string>): Promise<void> {
  const hour = Date.now() - 3600000;
  for (const p of await idbAll<Stored>('photos')) {
    if (p && p.id && !inUse.has(p.id) && (p.at ?? 0) < hour) await idbDelete('photos', p.id);
  }
}
