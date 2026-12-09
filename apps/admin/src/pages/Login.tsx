import { useState, type FormEvent } from 'react';
import { Navigate } from 'react-router';
import { signIn } from '../api/client';
import { useAuth } from '../auth';
import { Button, Field } from '../components/ui';
import { homeOf } from '../home';

export default function Login() {
  const { me, refresh, error: authError } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (me) return <Navigate to={homeOf(me.permissions)} replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    const id = email.trim();
    try { await signIn(id.includes('@') ? id : `${id}@jigurobge.app`, password); await refresh(); }
    catch { setError('아이디나 비밀번호가 맞지 않아요'); }
    finally { setBusy(false); }
  };
  return (
    <div className="login">
      <form className="card login-card" onSubmit={submit}>
        <div className="brand big"><img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width={40} height={40} />지구롭게</div>
        <p className="muted">야탑유스센터 데이터플로깅 관리</p>
        <Field label="아이디"><input type="text" autoCapitalize="none" autoComplete="username" placeholder="teacher1" value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>
        <Field label="비밀번호"><input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></Field>
        {(error || authError) && <div className="error">{error ?? '이 계정은 관리자 웹을 쓸 수 없어요. 센터에 문의해 주세요.'}</div>}
        <Button kind="primary" type="submit" disabled={busy}>{busy ? '확인 중…' : '로그인'}</Button>
        <a className="link small" href="#/ranking">순위 사이트 보기</a>
      </form>
    </div>
  );
}
