// 서버 호출은 이 폴더(src/api)에서만 한다 (docs/02_시스템설계서.md §9.1 규칙 4).
// 지금은 Supabase(로그인 + DB 함수 호출). 다른 서버로 옮기면 이 파일만 바꾼다.
import { createClient, type Session } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string;
export const APP_API_URL = (import.meta.env.VITE_APP_API_URL as string) ?? '';

export const supabase = createClient(url, key, { db: { schema: 'api' } });

export class ApiError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

/** DB 함수 호출. 모든 관리자 함수는 인자를 args 하나로 받는다 */
export async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(fn, { args });
  if (error) {
    // DB 함수가 올린 오류: message = 코드, hint = 화면 문장
    throw new ApiError(error.message, error.hint || friendly(error.message));
  }
  return data as T;
}

function friendly(code: string) {
  if (code === 'FORBIDDEN') return '권한이 없어요';
  if (code.includes('JWT')) return '다시 로그인해 주세요';
  return '잠시 후 다시 해 주세요';
}

// ───────── 로그인 ─────────

export async function signIn(email: string, password: string) {
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw new ApiError('LOGIN', '이메일이나 비밀번호가 맞지 않아요');
}
export async function signOut() {
  await supabase.auth.signOut();
}
export async function getSession(): Promise<Session | null> {
  return (await supabase.auth.getSession()).data.session;
}
export function onAuthChange(cb: (s: Session | null) => void) {
  const { data } = supabase.auth.onAuthStateChange((_e, s) => cb(s));
  return () => data.subscription.unsubscribe();
}

// ───────── 사진 (비공개 저장소, 10분짜리 링크) ─────────

export async function photoUrls(paths: string[]): Promise<Record<string, string>> {
  if (!paths.length) return {};
  const { data, error } = await supabase.storage.from('photos').createSignedUrls(paths, 600);
  if (error || !data) return {};
  const out: Record<string, string> = {};
  for (const d of data) if (d.signedUrl && d.path) out[d.path] = d.signedUrl;
  return out;
}
