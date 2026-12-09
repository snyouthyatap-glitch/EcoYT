// 사진 저장소 어댑터: S3 호환 방식만 쓴다 (docs/02_시스템설계서.md §9.1 규칙 2).
// Supabase Storage의 S3 주소, 국내 클라우드 오브젝트 스토리지 모두 같은 코드로 동작한다.
import { AwsClient } from 'aws4fetch';

export interface Storage {
  /** 앱이 직접 PUT으로 올릴 서명 주소 */
  signedPutUrl(path: string, contentType: string, expiresSec: number): Promise<string>;
  /** 있으면 크기, 없으면 null */
  head(path: string): Promise<{ bytes: number } | null>;
  /** 앞부분만 읽기 (EXIF 확인용) */
  readStart(path: string, bytes: number): Promise<Uint8Array>;
  copy(from: string, to: string): Promise<void>;
  remove(path: string): Promise<void>;
}

export type S3Config = { endpoint: string; region: string; bucket: string; accessKeyId: string; secretAccessKey: string };

export function s3Storage(cfg: S3Config): Storage {
  const aws = new AwsClient({ accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey, region: cfg.region, service: 's3' });
  const base = `${cfg.endpoint.replace(/\/$/, '')}/${cfg.bucket}`;
  const url = (path: string) => `${base}/${path.split('/').map(encodeURIComponent).join('/')}`;
  const ok = async (res: Response, what: string) => {
    if (!res.ok) throw new Error(`storage ${what} ${res.status}: ${(await res.text()).slice(0, 200)}`);
  };

  return {
    async signedPutUrl(path, contentType, expiresSec) {
      const u = new URL(url(path));
      u.searchParams.set('X-Amz-Expires', String(expiresSec));
      const signed = await aws.sign(u.toString(), { method: 'PUT', headers: { 'Content-Type': contentType }, aws: { signQuery: true } });
      return signed.url;
    },
    async head(path) {
      const res = await aws.fetch(url(path), { method: 'HEAD' });
      if (res.status === 404 || res.status === 400) return null;
      await ok(res, 'head');
      return { bytes: Number(res.headers.get('content-length') ?? 0) };
    },
    async readStart(path, bytes) {
      const res = await aws.fetch(url(path), { headers: { Range: `bytes=0-${bytes - 1}` } });
      await ok(res, 'read');
      return new Uint8Array(await res.arrayBuffer());
    },
    async copy(from, to) {
      const res = await aws.fetch(url(to), {
        method: 'PUT',
        headers: { 'x-amz-copy-source': `/${cfg.bucket}/${from.split('/').map(encodeURIComponent).join('/')}` },
      });
      await ok(res, 'copy');
    },
    async remove(path) {
      const res = await aws.fetch(url(path), { method: 'DELETE' });
      if (res.status !== 404) await ok(res, 'remove');
    },
  };
}

/** 테스트·로컬 개발용 메모리 저장소 */
export function memoryStorage() {
  const files = new Map<string, Uint8Array>();
  const s: Storage & { files: Map<string, Uint8Array> } = {
    files,
    async signedPutUrl(path) { return `memory://${path}`; },
    async head(path) { const f = files.get(path); return f ? { bytes: f.byteLength } : null; },
    async readStart(path, bytes) { return (files.get(path) ?? new Uint8Array()).slice(0, bytes); },
    async copy(from, to) { const f = files.get(from); if (!f) throw new Error('missing ' + from); files.set(to, f); },
    async remove(path) { files.delete(path); },
  };
  return s;
}
