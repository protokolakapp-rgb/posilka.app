import type { Session as AuthSession } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { clearLooks } from './avatar';
import { getMyProfile } from './data';
import { unregisterToken } from './notifications';
import { errorText, supabase } from './supabase';
import type { Profile, Role } from './types';
import { tx } from './i18n';

type AuthState = {
  /** true, dokud se načítá přihlášení z úložiště */
  initializing: boolean;
  session: AuthSession | null;
  profile: Profile | null;
  /** true, dokud se načítá profil přihlášeného uživatele */
  profileLoading: boolean;
  /** co se právě načítá (pro obrazovku „načítání trvá dlouho“) */
  stage: 'session' | 'profile' | null;
  /** proč se nepodařilo načíst přihlášení nebo profil */
  loadError: string | null;
  /** odhlásit jen v tomto telefonu, bez spojení se serverem (záchrana, když se nic nenačte) */
  resetLocal: () => Promise<void>;
  /** znovu načíst přihlášení a profil (bez restartu aplikace) */
  retry: () => void;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [profileLoading, setProfileLoading] = useState(false);
  const [stage, setStage] = useState<'session' | 'profile' | null>('session');
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadProfile = useCallback(async (s: AuthSession | null) => {
    if (!s) { setProfile(null); setStage(null); return; }
    setProfileLoading(true);
    setStage('profile');
    try {
      setProfile(await withTimeout(getMyProfile(s.user.id), 25_000, tx('Profil se nenačetl (server neodpovídá).')));
      setLoadError(null);
    } catch (e) {
      setLoadError(describe(e));
      // profil necháváme, jak byl: při chybě sítě nesmí přihlášený člověk skončit v onboardingu
    } finally {
      setProfileLoading(false);
      setStage(null);
    }
  }, []);

  useEffect(() => {
    let active = true;
    withTimeout(supabase.auth.getSession(), 25_000, tx('Přihlášení se nenačetlo (server neodpovídá).'))
      .then(async ({ data }) => {
        if (!active) return;
        setSession(data.session);
        await loadProfile(data.session);
      })
      .catch(e => { if (active) { setLoadError(describe(e)); setStage(null); } })
      .finally(() => { if (active) setInitializing(false); });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      if (s) setProfileLoading(true);
      // načtení profilu mimo callback (doporučení supabase-js – žádné await uvnitř)
      setTimeout(() => { loadProfile(s); }, 0);
    });
    return () => { active = false; sub.subscription.unsubscribe(); };
  }, [loadProfile]);

  const value: AuthState = {
    initializing,
    session,
    profile,
    profileLoading,
    refreshProfile: () => loadProfile(session),
    stage,
    loadError,
    signOut: async () => { await unregisterToken(); await supabase.auth.signOut(); clearLooks(); setProfile(null); },
    retry: () => {
      setLoadError(null); setStage('session');
      withTimeout(supabase.auth.getSession(), 25_000, tx('Přihlášení se nenačetlo (server neodpovídá).'))
        .then(({ data }) => { setSession(data.session); return loadProfile(data.session); })
        .catch(e => { setLoadError(describe(e)); setStage(null); });
    },
    resetLocal: async () => {
      await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
      setSession(null); setProfile(null); setLoadError(null); setStage(null); setInitializing(false);
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error(tx('useAuth musí být uvnitř AuthProvider'));
  return ctx;
}

/**
 * Role, ve které aplikace právě je (Režim Sportovec / Trenér – `src/lib/admin.tsx`). V databázi je každý sportovec
 * (`role = 'client'`) a trenérem je navíc (`trainer_at`); obrazovky ale dál rozhodují podle `me.role`.
 */
export const RoleContext = createContext<Role | null>(null);

/** Přihlášený uživatel s profilem – jen pro obrazovky za přihlášením; `role` = role podle zvoleného režimu */
export function useMe(): Profile {
  const { profile } = useAuth();
  const role = useContext(RoleContext);
  const me = useMemo(() => (profile && role && role !== profile.role ? { ...profile, role } : profile), [profile, role]);
  if (!me) throw new Error(tx('Chybí profil'));
  return me;
}

function withTimeout<T>(p: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(message)), ms);
    p.then(v => { clearTimeout(t); resolve(v); }, e => { clearTimeout(t); reject(e); });
  });
}

/** česky + technický text (podle něj se dá dohledat příčina) */
function describe(e: unknown) {
  const raw = e instanceof Error ? `${e.name}: ${e.message}`
    : e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message) : String(e);
  const cz = errorText(e);
  return raw.includes(cz) ? raw : `${cz} (${raw})`;
}
