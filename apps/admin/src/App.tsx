import { lazy, Suspense, type ReactNode } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router';
import { AuthProvider, useAuth } from './auth';
import Layout from './components/Layout';
import { homeOf } from './home';
import Login from './pages/Login';
import Ranking from './pages/Ranking';
import Guardian from './pages/Guardian';

const Records = lazy(() => import('./pages/Records'));
const Schedules = lazy(() => import('./pages/Schedules'));
const Stats = lazy(() => import('./pages/Stats'));
const Groups = lazy(() => import('./pages/Groups'));
const Settings = lazy(() => import('./pages/Settings'));
const Members = lazy(() => import('./pages/Members'));

function Protected({ children }: { children: ReactNode }) {
  const { me, loading } = useAuth();
  if (loading) return <p className="muted center pad">불러오는 중…</p>;
  if (!me) return <Navigate to="/login" replace />;
  return <>{children}</>;
}
function Need({ any, children }: { any: string[]; children: ReactNode }) {
  const { me } = useAuth();
  if (!me) return null;
  return any.some((p) => me.permissions.includes(p)) ? <>{children}</> : <Navigate to={homeOf(me.permissions)} replace />;
}
function Home() {
  const { me } = useAuth();
  return <Navigate to={me ? homeOf(me.permissions) : '/login'} replace />;
}

export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route path="/ranking" element={<Ranking />} />
        <Route path="/g/:token" element={<Guardian />} />
        <Route path="/*" element={
          <AuthProvider>
            <Routes>
              <Route path="/login" element={<Login />} />
              <Route element={<Protected><Layout /></Protected>}>
                <Route index element={<Home />} />
                <Route path="records" element={<Need any={['records.instructor_approve', 'records.final_approve']}><Suspense><Records /></Suspense></Need>} />
                <Route path="schedules" element={<Need any={['schedules.view', 'schedules.manage']}><Suspense><Schedules /></Suspense></Need>} />
                <Route path="stats" element={<Need any={['stats.view']}><Suspense><Stats /></Suspense></Need>} />
                <Route path="groups" element={<Need any={['groups.manage']}><Suspense><Groups /></Suspense></Need>} />
                <Route path="members" element={<Need any={['members.manage']}><Suspense><Members /></Suspense></Need>} />
                <Route path="settings" element={<Need any={['settings.manage']}><Suspense><Settings /></Suspense></Need>} />
                <Route path="*" element={<Home />} />
              </Route>
            </Routes>
          </AuthProvider>
        } />
      </Routes>
    </HashRouter>
  );
}
