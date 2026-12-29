// 첫 화면: 그룹으로 참여 / 개인으로 참여
import { Navigate, useNavigate } from 'react-router';
import { APP_VERSION } from '../lib/api';
import { useStore } from '../lib/store';
import { Button } from '../ui';
import { PendingBanner } from './Outbox';

export function Home() {
  const nav = useNavigate();
  const session = useStore((s) => s.session);
  const member = useStore((s) => s.member);
  // 기록 중에 창을 닫았다면 이어서
  if (session && session.started_at && !session.ended_at) return <Navigate to="/plog/run" replace />;
  if (session && session.ended_at) return <Navigate to="/plog/finish" replace />;
  return (
    <div className="home">
      <div className="hero">
        <h1 className="logo">지구롭게</h1>
        <p className="sub" style={{ fontSize: 16 }}>걸으며 줍고, 데이터로 지구를 지켜요</p>
      </div>
      <div className="home-actions">
        <PendingBanner />
        <Button onClick={() => nav('/howto?next=group')}>그룹으로 참여</Button>
        <p className="sub">학교·단체 수업에서 조별로 플로깅해요. 시작 전에 사용법을 보여 드려요</p>
        <Button kind="secondary" style={{ marginTop: 12 }} onClick={() => nav(member ? '/me' : '/login')}>개인으로 참여</Button>
        <p className="sub">{member ? `${member.nickname}님으로 로그인돼 있어요` : '로그인하면 내 기록, 순위, 제로 레시피를 볼 수 있어요'}</p>
      </div>
      <footer className="home-foot">
        <a href="#/howto">사용법</a>
        <a href="./privacy.html" target="_blank" rel="noopener">개인정보 처리방침</a>
        <span className="num">버전 {APP_VERSION}</span>
      </footer>
    </div>
  );
}
