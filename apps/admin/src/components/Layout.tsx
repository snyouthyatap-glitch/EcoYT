import { NavLink, Outlet } from 'react-router';
import { useAuth, useIsInstructor } from '../auth';

export default function Layout() {
  const { me, can, logout } = useAuth();
  const instructor = useIsInstructor();
  const menu: [string, string, boolean][] = [
    ['/records', instructor ? '승인' : '기록 확인', can('records.instructor_approve') || can('records.final_approve')],
    ['/schedules', '일정', can('schedules.view') || can('schedules.manage')],
    ['/stats', '숫자 보기', can('stats.view')],
    ['/groups', '그룹', can('groups.manage')],
    ['/settings', '설정', can('settings.manage')],
  ];
  return (
    <div className={`shell${instructor ? ' shell-mobile' : ''}`}>
      <header className="top">
        <div className="brand"><img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width={28} height={28} />지구롭게 <span className="muted">{instructor ? '강사' : '관리자'}</span></div>
        <nav className="nav">
          {menu.filter((m) => m[2]).map(([to, label]) => <NavLink key={to} to={to}>{label}</NavLink>)}
          <a href="#/ranking" target="_blank" rel="noreferrer">순위 사이트</a>
        </nav>
        <div className="who"><span>{me?.name}</span><button className="link" onClick={logout}>로그아웃</button></div>
      </header>
      <main className="main"><Outlet /></main>
    </div>
  );
}
