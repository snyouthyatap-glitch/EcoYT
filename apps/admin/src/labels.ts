import type { EntryType, Status } from './api/types';

export const STATUS: Record<Status, string> = {
  pending: '승인 대기', instructor_approved: '센터 확인 중', approved: '최종 승인', rejected: '반려',
};
/** 보는 사람에 맞춘 상태 이름. 강사가 승인한 기록은 센터 관리자에게는 '내가 처리할 차례'다 */
export const statusLabel = (st: Status, instructor: boolean) =>
  st === 'instructor_approved' && !instructor ? '최종 승인 필요' : STATUS[st];
export const statusTone = (st: Status, instructor: boolean): 'yellow' | 'blue' | 'green' | 'red' =>
  st === 'approved' ? 'green' : st === 'rejected' ? 'red'
    : st === 'pending' ? 'yellow' : instructor ? 'blue' : 'yellow';
export const ENTRY: Record<EntryType, string> = { group: '그룹', personal: '개인', manual: '직접 입력' };
export const FLAGS: Record<string, string> = {
  no_photo: '사진 없음', too_short: '너무 짧음', zero_distance: '거리 0', too_many: '개수 과다',
  weight_abnormal: '무게 이상', gps_gap: 'GPS 끊김',
};
export const GROUP_TYPES: Record<string, string> = {
  school: '학교', institution: '기관', family: '가족', club: '동아리', etc: '기타',
};
export const REJECT_REASONS = ['사진이 확인되지 않아요', '같은 기록이 두 번 올라왔어요', '개수나 무게가 사진과 달라요', '활동으로 보기 어려워요'];

export const fmtKg = (n: number | null | undefined) => (n == null ? '-' : `${Number(n).toLocaleString('ko-KR', { maximumFractionDigits: 2 })}kg`);
export const fmtKm = (m: number | null | undefined) => (m == null ? '-' : `${(m / 1000).toLocaleString('ko-KR', { maximumFractionDigits: 1 })}km`);
export const fmtN = (n: number | null | undefined) => (n == null ? '-' : Number(n).toLocaleString('ko-KR'));
export const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Seoul' });

// 서울 기준 오늘 날짜와 날짜 계산
export const todayKst = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
export const addDays = (d: string, n: number) => {
  const t = new Date(d + 'T00:00:00Z');
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};
export const monthRange = (ym: string) => {
  const [y, m] = ym.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${ym}-01`, to: `${ym}-${String(last).padStart(2, '0')}` };
};
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
export const fmtDate = (d: string) => {
  const t = new Date(d + 'T00:00:00Z');
  return `${t.getUTCMonth() + 1}월 ${t.getUTCDate()}일 (${WEEK[t.getUTCDay()]})`;
};
