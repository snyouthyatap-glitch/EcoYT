import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { me as fetchMe } from './api/admin';
import { getSession, onAuthChange, signOut } from './api/client';
import type { Me } from './api/types';

type Auth = { me: Me | null; loading: boolean; error: string | null; refresh: () => Promise<void>; logout: () => Promise<void>; can: (p: string) => boolean };
const Ctx = createContext<Auth>(null as never);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const s = await getSession();
      setMe(s ? await fetchMe() : null);
    } catch (e) {
      setMe(null);
      setError(e instanceof Error ? e.message : '로그인 정보를 확인하지 못했어요');
      await signOut();
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    return onAuthChange((s) => { if (!s) setMe(null); });
  }, [refresh]);

  const logout = async () => { await signOut(); setMe(null); };
  const can = (p: string) => !!me?.permissions.includes(p);
  return <Ctx.Provider value={{ me, loading, error, refresh, logout, can }}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);

/** 강사 화면인지: 최종 승인 권한 없이 강사 승인만 있는 계정 */
export const useIsInstructor = () => {
  const { can } = useAuth();
  return can('records.instructor_approve') && !can('records.final_approve');
};
