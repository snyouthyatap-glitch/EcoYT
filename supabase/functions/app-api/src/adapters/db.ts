// DB 어댑터: App API가 DB에 닿는 유일한 파일. 모든 데이터 규칙은 DB 함수(api.*)에 있다.
// 다른 PostgreSQL(국내 클라우드 관리형 DB)로 옮겨도 연결 주소만 바뀐다.
import postgres from 'postgres';
import { AppError, isErrorCode } from '../errors.ts';

export interface Db {
  /** api.<fn>(args...)를 불러 결과 한 값을 돌려준다 */
  call<T = unknown>(fn: string, args: unknown[]): Promise<T>;
  close(): Promise<void>;
}

const FN = /^[a-z_]+$/;

export function postgresDb(url: string): Db {
  // prepare: false — Supabase 연결 풀러(트랜잭션 모드)와 같이 쓰려면 필요
  const sql = postgres(url, { prepare: false, max: 5, idle_timeout: 20, onnotice: () => {} });
  return {
    async call<T>(fn: string, args: unknown[]) {
      if (!FN.test(fn)) throw new Error(`bad function name ${fn}`);
      const ph = args.map((_, i) => `$${i + 1}`).join(', ');
      try {
        const rows = await sql.unsafe(`select api.${fn}(${ph}) as r`, args.map(toParam) as never[]);
        return rows[0]?.r as T;
      } catch (e) {
        throw mapDbError(e);
      }
    },
    close: () => sql.end({ timeout: 5 }),
  };
}

// 객체는 그대로 넘긴다: 함수 인자가 jsonb면 라이브러리가 JSON으로 한 번 바꾼다
function toParam(v: unknown) {
  return v === undefined ? null : v;
}

/** DB 함수가 올린 오류(message=코드, hint=문장, detail=필드)를 AppError로 */
export function mapDbError(e: unknown): unknown {
  const err = e as { message?: string; hint?: string; detail?: string; code?: string };
  if (err?.message && isErrorCode(err.message)) {
    return new AppError(err.message, err.hint ?? '', err.detail || undefined);
  }
  // 제약 조건 위반(23xxx)·형식 오류(22xxx)는 잘못된 값
  if (err?.code && /^2[23]/.test(err.code)) {
    console.warn('db validation', err.code, err.message);
    return new AppError('VALIDATION_FAILED', '값을 확인해 주세요');
  }
  return e;
}
