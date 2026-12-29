// 찍은 사진 보관. 임시 폴더는 폰이 비울 수 있고, 아이폰은 앱을 업데이트하면 폴더 주소가 바뀐다.
// 그래서 앱 문서 폴더에 옮겨 두고 상태에는 파일 이름만 적는다
import { Directory, File, Paths } from 'expo-file-system';
import { randomUUID } from 'expo-crypto';

function dir(): Directory {
  const d = new Directory(Paths.document, 'photos');
  if (!d.exists) d.create({ intermediates: true, idempotent: true });
  return d;
}

export const photoFile = (id: string) => new File(dir(), `${id}.jpg`);
export const photoUri = (id: string) => photoFile(id).uri;

export async function keepPhoto(tempUri: string): Promise<string> {
  const id = randomUUID();
  await new File(tempUri).copy(photoFile(id));
  return id;
}

export function deletePhoto(id: string): void {
  try { const f = photoFile(id); if (f.exists) f.delete(); } catch { /* 이미 없으면 그만 */ }
}

/** 어디에도 쓰이지 않는 사진을 지운다 (찍고 기록하지 않은 사진 등). 방금 찍은 것은 1시간 남겨 둔다 */
export function cleanupPhotos(inUse: Set<string>): void {
  const hour = Date.now() - 3600000;
  for (const f of dir().list()) {
    if (!(f instanceof File) || inUse.has(f.name.replace(/\.jpg$/, ''))) continue;
    if ((f.modificationTime ?? 0) < hour) try { f.delete(); } catch { /* 다음에 다시 */ }
  }
}
