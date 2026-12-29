// 날짜·연락처를 적고 보여 주는 규칙. 웹앱(apps/web Auth.tsx)과 같다

export function localDate(d: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export const digits = (s: string) => s.replace(/\D/g, '');

/** 숫자만 적어도 1995-04-12 꼴로 */
export function formatBirth(s: string): string {
  const d = digits(s).slice(0, 8);
  if (d.length <= 4) return d;
  if (d.length <= 6) return `${d.slice(0, 4)}-${d.slice(4)}`;
  return `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`;
}

/** 만 나이 */
export function ageOf(birth: string, today = new Date()): number {
  const [y, m, d] = birth.split('-').map(Number);
  let a = today.getFullYear() - y;
  if (today.getMonth() + 1 < m || (today.getMonth() + 1 === m && today.getDate() < d)) a--;
  return a;
}

/** 달력에 있는 날이고, 오늘까지이고, 만 3~110세인지 */
export function birthOk(birth: string, today = new Date()): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birth)) return false;
  const [y, m, d] = birth.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return false;
  if (birth > localDate(today)) return false;
  const a = ageOf(birth, today);
  return a >= 3 && a <= 110;
}

export const phoneOk = (s: string) => /^01[0-9]{8,9}$/.test(digits(s));
/** 010-1234-5678 꼴로 보이게 */
export function formatPhone(s: string): string {
  const d = digits(s).slice(0, 11);
  if (d.length < 4) return d;
  if (d.length < 8) return `${d.slice(0, 3)}-${d.slice(3)}`;
  return `${d.slice(0, 3)}-${d.slice(3, d.length - 4)}-${d.slice(-4)}`;
}

export const nickOk = (s: string) => /^[가-힣a-zA-Z0-9]{2,10}$/.test(s);
export const nameOk = (s: string) => /^[가-힣a-zA-Z ]{2,20}$/.test(s.trim());
export const pwOk = (s: string) => s.length >= 6 && s.length <= 64;

/** a가 b보다 옛 버전이면 음수 (1.2.0 < 1.10.0) */
export function compareVersion(a: string, b: string): number {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d; }
  return 0;
}
