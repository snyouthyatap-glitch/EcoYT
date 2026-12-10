import { useEffect } from 'react';
import { createHashRouter, Navigate, Outlet, RouterProvider, useLocation } from 'react-router';
import { getConfig, getToken } from './lib/api';
import { leavingMember, setState, useStore } from './lib/store';
import { startOutbox } from './lib/upload';
import { ChangePassword, Login, Signup } from './pages/Auth';
import { GroupJoin } from './pages/GroupJoin';
import { Home } from './pages/Home';
import { HowTo } from './pages/HowTo';
import { Guardian, PersonalHome, Settings } from './pages/Personal';
import { PlogFinish, PlogResult, PlogRun, PlogStart } from './pages/Plogging';
import { GroupRecordsPage, MyRecordsPage, RankingPage } from './pages/Records';
import { Zero } from './pages/Zero';
import { OutboxPage } from './pages/Outbox';
import { Toaster } from './ui';

function Root() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return <><Outlet /><Toaster /></>;
}

/** 로그인한 개인 회원만. 임시 비밀번호면 비밀번호부터, 14세 미만 보호자 동의 전이면 동의부터 */
function MemberOnly({ allow }: { allow?: 'password' | 'guardian' }) {
  const member = useStore((s) => s.member);
  if (!member) return leavingMember.current ? null : <Navigate to="/login" replace />;
  if (member.must_change_password && allow !== 'password') return <Navigate to="/password" replace />;
  if (!member.must_change_password && member.guardian_required && allow !== 'guardian') return <Navigate to="/guardian" replace />;
  return <Outlet />;
}

const router = createHashRouter([{
  element: <Root />,
  children: [
    { path: '/', element: <Home /> },
    { path: '/howto', element: <HowTo /> },
    { path: '/group', element: <GroupJoin /> },
    { path: '/login', element: <Login /> },
    { path: '/signup', element: <Signup /> },
    { path: '/plog/start', element: <PlogStart /> },
    { path: '/plog/run', element: <PlogRun /> },
    { path: '/plog/finish', element: <PlogFinish /> },
    { path: '/plog/result', element: <PlogResult /> },
    { path: '/records/group', element: <GroupRecordsPage /> },
    { path: '/ranking', element: <RankingPage /> },
    { path: '/outbox', element: <OutboxPage /> },
    { element: <MemberOnly allow="password" />, children: [{ path: '/password', element: <ChangePassword /> }] },
    { element: <MemberOnly allow="guardian" />, children: [{ path: '/guardian', element: <Guardian /> }] },
    { element: <MemberOnly />, children: [
      { path: '/me', element: <PersonalHome /> },
      { path: '/settings', element: <Settings /> },
      { path: '/zero', element: <Zero /> },
      { path: '/records/me', element: <MyRecordsPage /> },
    ] },
    { path: '*', element: <Navigate to="/" replace /> },
  ],
}]);

export function App() {
  useEffect(() => {
    getConfig().then((config) => setState({ config })).catch(() => {});
    // 토큰이 없는데 회원 정보만 남아 있으면 지운다
    if (!getToken()) setState({ member: null });
    return startOutbox();
  }, []);
  return <RouterProvider router={router} />;
}
