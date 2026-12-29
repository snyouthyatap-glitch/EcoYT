// 로그인한 개인 회원만 볼 수 있는 화면을 감싼다
import { Redirect } from 'expo-router';
import type { ReactNode } from 'react';
import { memberHref } from '../lib/nav';
import { leavingMember, useStore } from '../lib/store';
import type { Member } from '../lib/types';

export function MemberOnly({ allow = '/personal', children }: { allow?: '/personal' | '/auth/password' | '/personal/guardian'; children: (m: Member) => ReactNode }) {
  const member = useStore((s) => s.member);
  if (!member) return leavingMember.current ? null : <Redirect href="/auth/login" />;
  const need = memberHref(member);
  // 비밀번호 바꾸기는 설정에서도 들어오므로 막지 않는다
  if (need !== '/personal' && need !== allow) return <Redirect href={need} />;
  return children(member);
}
