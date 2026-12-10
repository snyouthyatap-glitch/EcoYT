// 그룹 검색: 이름·별칭·초성 부분 일치 (#3). 'ㅇㅌㅊ' → 야탑초등학교
import type { Group } from './types';

const CHO = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];

export function chosung(t: string): string {
  let r = '';
  for (const ch of t) {
    const c = ch.charCodeAt(0);
    r += c >= 0xac00 && c <= 0xd7a3 ? CHO[Math.floor((c - 0xac00) / 588)] : ch;
  }
  return r;
}

export function searchGroups(groups: Group[], query: string): Group[] {
  const q = query.replace(/\s/g, '').toLowerCase();
  if (!q) return groups;
  return groups.filter((g) => {
    const names = [g.name, ...g.aliases].map((n) => n.replace(/\s/g, '').toLowerCase());
    return names.some((n) => n.includes(q) || chosung(n).includes(q));
  });
}
