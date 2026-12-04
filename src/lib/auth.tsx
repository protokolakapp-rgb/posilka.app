import type { Session as AuthSession } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { getMyProfile } from './data';
import { unregisterToken } from './notifications';
import { supabase } from './supabase';
import type { Profile } from './types';

type AuthState = {
  /** true, dokud se načítá přihlášení z úložiště */
  initializing: boolean;
  session: AuthSession | null;
  profile: Profile | null;
  /** true, dokud se načítá profil přihlášeného uživatele */
  profileLoading: boolean;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [profileLoading, setProfileLoading] = useState(false);

  const loadProfile = useCallback(async (s: AuthSession | null) => {
    if (!s) { setProfile(null); return; }
    setProfileLoading(true);
    try {
      setProfile(await getMyProfile(s.user.id));
    } catch {
      setProfile(null);
    } finally {
      setProfileLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!active) return;
      setSession(data.session);
      await loadProfile(data.session);
      if (active) setInitializing(false);
    });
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
    signOut: async () => { await unregisterToken(); await supabase.auth.signOut(); setProfile(null); },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth musí být uvnitř AuthProvider');
  return ctx;
}

/** Přihlášený uživatel s profilem – jen pro obrazovky za přihlášením */
export function useMe(): Profile {
  const { profile } = useAuth();
  if (!profile) throw new Error('Chybí profil');
  return profile;
}
