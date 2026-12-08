/**
 * Admin režim. Úroveň (owner / admin) určuje databáze (tabulka app_admins);
 * přepínač Sportovec ↔ Admin je jen v telefonu (v režimu Admin přibude záložka Admin).
 *   owner: všechno + moduly aplikace + jmenování adminů + e-maily
 *   admin: moderování, sezóny, uživatelé a statistiky, blokování
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { GcMetric } from './competitions';
import { useAuth } from './auth';
import { getLocal, setLocal } from './local';
import { supabase } from './supabase';

export type AdminLevel = 'owner' | 'admin';
type Ctx = { level: AdminLevel | null; mode: 'athlete' | 'admin'; setMode: (m: 'athlete' | 'admin') => void; active: boolean };
const AdminContext = createContext<Ctx>({ level: null, mode: 'athlete', setMode: () => {}, active: false });

export function AdminProvider({ children }: { children: ReactNode }) {
  const { profile } = useAuth();
  const [level, setLevel] = useState<AdminLevel | null>(null);
  const [mode, setModeState] = useState<'athlete' | 'admin'>('athlete');
  const uid = profile?.id;

  useEffect(() => {
    let alive = true;
    if (!uid) return;
    Promise.all([
      supabase.rpc('my_admin').then(r => (r.error ? null : (r.data as AdminLevel | null))),
      getLocal('adminMode').catch(() => null),
    ]).then(([lv, m]) => {
      if (!alive) return;
      setLevel(lv);
      setModeState(lv && m === 'admin' ? 'admin' : 'athlete');
    }).catch(() => {});
    return () => { alive = false; };
  }, [uid]);

  const setMode = useCallback((m: 'athlete' | 'admin') => { setModeState(m); setLocal('adminMode', m).catch(() => {}); }, []);
  const value = useMemo(() => ({ level: uid ? level : null, mode, setMode, active: !!uid && !!level && mode === 'admin' }), [uid, level, mode, setMode]);
  return <AdminContext.Provider value={value}>{children}</AdminContext.Provider>;
}
export const useAdmin = () => useContext(AdminContext);

// ---------- volání databáze ----------
async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data as T;
}

export type AdminStats = Record<'users' | 'clients' | 'trainers' | 'new_7' | 'active_7' | 'active_30' | 'workouts_7' | 'community'
  | 'posts_7' | 'friendships' | 'open_reports' | 'banned' | 'admins' | 'season_members', number>;
export type AdminUser = {
  id: string; name: string; nick: string | null; role: string; created_at: string; last_workout: string | null; workouts: number;
  community: boolean; banned: boolean; admin: AdminLevel | null; email: string | null;
};
export type LangText = { cs: string; en?: string; uk?: string; ru?: string };
export type AdminSeason = {
  id: string; key: string; title: LangText; description: LangText; icon: string; starts_on: string; ends_on: string;
  members: number; finished: number; goals: { metric: GcMetric; target: number }[];
};

export const adminStats = () => rpc<AdminStats>('admin_stats');
export const adminUsers = (q: string) => rpc<AdminUser[]>('admin_users', { p_q: q });
export const adminSetBan = (id: string, banned: boolean) => rpc<void>('admin_set_ban', { p_user: id, p_banned: banned });
export const adminSetAdmin = (id: string, admin: boolean) => rpc<void>('admin_set_admin', { p_user: id, p_admin: admin });
export const adminSetModule = (key: string, enabled: boolean) => rpc<void>('admin_set_module', { p_key: key, p_enabled: enabled });
export const adminSeasons = async () =>
  (await rpc<AdminSeason[]>('admin_seasons')).map(s => ({ ...s, goals: s.goals.map(g => ({ ...g, target: Number(g.target) })) }));
export const adminSaveSeason = (s: Omit<AdminSeason, 'id' | 'key' | 'members' | 'finished'> & { id?: string }) => rpc<string>('admin_save_season', { p: s });
export const adminDeleteSeason = (id: string) => rpc<void>('admin_delete_season', { p_id: id });
