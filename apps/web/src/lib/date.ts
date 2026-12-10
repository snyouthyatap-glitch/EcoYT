// 기기 시간대 기준 날짜 (toISOString은 UTC라 한국 새벽 0~9시에 하루 전 날짜가 된다)
export function localDate(d: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
