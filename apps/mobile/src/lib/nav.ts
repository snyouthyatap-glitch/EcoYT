// 화면 이동 규칙
import { router, type Href } from 'expo-router';
import { leavingMember, setState } from './store';
import type { Member } from './types';

/** 로그인한 다음 갈 곳: 임시 비밀번호면 비밀번호부터, 보호자 동의 전이면 동의부터 */
export function memberHref(m: Member): Href {
  if (m.must_change_password) return '/auth/password';
  if (m.guardian_required) return '/personal/guardian';
  return '/personal';
}

/** 뒤로 가도 로그인·가입 화면이 다시 나오지 않게 첫 화면까지 접고 들어간다 */
export function enter(m: Member): void {
  setState({ member: m });
  router.dismissTo('/');
  router.push(memberHref(m));
}

/** 회원에서 나가기 (로그아웃·탈퇴): 첫 화면까지 돌아간 뒤 회원 정보를 비운다 */
export function leave(): void {
  leavingMember.current = true;
  router.dismissTo('/');
  setState({ member: null });
  setTimeout(() => { leavingMember.current = false; }, 800);
}
