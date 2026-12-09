// 환경 변수 → 어댑터. Deno·Node 둘 다 이 함수 하나로 앱을 만든다.
import { postgresDb } from './adapters/db.ts';
import { memoryStorage, s3Storage } from './adapters/storage.ts';
import { createApp } from './app.ts';

export function appFromEnv(get: (k: string) => string | undefined) {
  const need = (k: string) => {
    const v = get(k);
    if (!v) throw new Error(`환경 변수 ${k}가 없어요`);
    return v;
  };
  const dbUrl = get('APP_DB_URL') ?? need('SUPABASE_DB_URL');
  // S3 열쇠가 아직 없으면 메모리 저장소 (사진 올리기는 안 되지만 나머지는 동작)
  const storage = get('S3_ENDPOINT') && get('S3_ACCESS_KEY_ID')
    ? s3Storage({
        endpoint: need('S3_ENDPOINT'), region: need('S3_REGION'), bucket: get('S3_BUCKET') ?? 'photos',
        accessKeyId: need('S3_ACCESS_KEY_ID'), secretAccessKey: need('S3_SECRET_ACCESS_KEY'),
      })
    : memoryStorage(); // 로컬 개발용. 운영에서는 S3 열쇠를 꼭 넣는다
  return createApp({
    db: postgresDb(dbUrl), storage, publicBaseUrl: need('PUBLIC_BASE_URL'),
    guardianPageUrl: get('GUARDIAN_PAGE_URL') || undefined,
  });
}
