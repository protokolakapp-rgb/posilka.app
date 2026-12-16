/**
 * Režim aplikace: Sportovec / Trenér / Posilovna / Admin (přepínač jen v telefonu, `adminMode`, posilovna `gymModeId`). Admin úroveň (owner / admin) určuje databáze
 * (tabulka app_admins), roli trenéra `profiles.trainer_at`. V režimu Admin přibude záložka Admin, v Režimu Trenér trenérské záložky.
 *   owner: všechno + moduly aplikace + jmenování adminů + e-maily
 *   admin: moderování, sezóny, uživatelé a statistiky, blokování
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import type { GcMetric } from './competitions';
import { RoleContext, useAuth } from './auth';
import { useModules } from './modules';
import { getLocal, setLocal } from './local';
import { supabase } from './supabase';

export type AdminLevel = 'owner' | 'admin';
/** Režim aplikace: Sportovec, Trenér (role trenéra + modul Trenéři), Posilovna (tým ověřené posilovny + modul Účty posiloven), Admin */
export type AppMode = 'athlete' | 'trainer' | 'gym' | 'admin';
export type StaffGym = { id: string; name: string; role: 'owner' | 'manager' | 'trainer'; test?: boolean };
type Ctx = {
  level: AdminLevel | null; mode: AppMode; setMode: (m: AppMode) => void; active: boolean;
  /** může přepnout na Režim Trenér */
  canTrain: boolean;
  /** ověřené posilovny, které spravuji (Režim Posilovna) */
  gyms: StaffGym[];
  /** posilovna v Režimu Posilovna */
  gym: StaffGym | null;
  setGym: (id: string) => void;
  /** znovu načíst posilovny (po schválení převzetí, přijetí pozvánky do týmu) */
  reloadGyms: () => void;
};
const AdminContext = createContext<Ctx>({
  level: null, mode: 'athlete', setMode: () => {}, active: false, canTrain: false, gyms: [], gym: null, setGym: () => {}, reloadGyms: () => {},
});

export function AdminProvider({ children }: { children: ReactNode }) {
  const { profile } = useAuth();
  const { app } = useModules();
  const [level, setLevel] = useState<AdminLevel | null>(null);
  const [stored, setStored] = useState<AppMode | 'none' | null>(null);
  const [gymsState, setGyms] = useState<StaffGym[]>([]);
  const [gymId, setGymId] = useState<string | null>(null);
  const uid = profile?.id;
  const canTrain = !!profile?.trainer_at && app.trainers;
  const clubsOn = app.clubs && app.social;

  useEffect(() => {
    let alive = true;
    if (!uid) return;
    Promise.all([
      supabase.rpc('my_admin').then(r => (r.error ? null : (r.data as AdminLevel | null))),
      getLocal('adminMode').catch(() => null),
      getLocal('gymModeId').catch(() => null),
      getLocal('gymModeList').catch(() => null),
    ]).then(([lv, m, g, list]) => {
      if (!alive) return;
      setLevel(lv);
      // posilovny z minula, ať Režim Posilovna naskočí hned (a bez sítě); čerstvé přijdou z my_gyms
      try { if (list) setGyms(prev => (prev.length ? prev : JSON.parse(list) as StaffGym[])); } catch { /* nic */ }
      setStored(m === 'admin' || m === 'trainer' || m === 'athlete' || m === 'gym' ? m : 'none');
      setGymId(g);
    }).catch(() => {});
    return () => { alive = false; };
  }, [uid]);

  const reloadGyms = useCallback(() => {
    if (!uid || !clubsOn) return;
    supabase.rpc('my_gyms').then(r => {
      if (r.error) return;
      const staff = ((r.data as { staff?: (StaffGym & { verified: boolean })[] })?.staff ?? []).filter(x => x.verified);
      const next = staff.map(({ id, name, role, test }) => ({ id, name, role, test }));
      setGyms(next);
      setLocal('gymModeList', JSON.stringify(next)).catch(() => {});
    }, () => {});
  }, [uid, clubsOn]);
  useEffect(() => {
    reloadGyms();
    const sub = AppState.addEventListener('change', st => { if (st === 'active') reloadGyms(); });
    return () => sub.remove();
  }, [reloadGyms]);

  const gyms = useMemo(() => (uid && clubsOn ? gymsState : []), [uid, clubsOn, gymsState]);
  const gym = gyms.find(g => g.id === gymId) ?? gyms[0] ?? null;
  // bez uložené volby: trenér začíná v Režimu Trenér (jako dřív trenérský účet), ostatní jako sportovec
  const mode: AppMode = stored === 'admin' && level ? 'admin'
    : stored === 'gym' && gym ? 'gym'
    : stored === 'trainer' || (stored === 'none' && profile?.trainer_at) ? (canTrain ? 'trainer' : 'athlete') : 'athlete';
  const setMode = useCallback((m: AppMode) => { setStored(m); setLocal('adminMode', m).catch(() => {}); }, []);
  const setGym = useCallback((id: string) => { setGymId(id); setLocal('gymModeId', id).catch(() => {}); }, []);
  const value = useMemo(() => ({ level: uid ? level : null, mode, setMode, active: !!uid && !!level && mode === 'admin', canTrain,
    gyms, gym, setGym, reloadGyms }), [uid, level, mode, setMode, canTrain, gyms, gym, setGym, reloadGyms]);
  return (
    <AdminContext.Provider value={value}>
      <RoleContext.Provider value={mode === 'trainer' ? 'trainer' : 'client'}>{children}</RoleContext.Provider>
    </AdminContext.Provider>
  );
}
export const useAdmin = () => useContext(AdminContext);

// ---------- volání databáze ----------
async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data as T;
}

export type AdminStats = Record<'users' | 'clients' | 'trainers' | 'trainer_requests' | 'new_7' | 'active_7' | 'active_30' | 'workouts_7' | 'community'
  | 'posts_7' | 'friendships' | 'open_reports' | 'banned' | 'admins' | 'season_members', number>;
export type AdminUser = {
  id: string; name: string; nick: string | null; role: 'client' | 'trainer' | 'verified_trainer' | string; created_at: string; last_workout: string | null; workouts: number;
  community: boolean; banned: boolean; admin: AdminLevel | null; email: string | null;
};
export type LangText = { cs: string; en?: string; uk?: string; ru?: string };
export type AdminSeason = {
  id: string; key: string; title: LangText; description: LangText; icon: string; starts_on: string; ends_on: string;
  members: number; finished: number; goals: { metric: GcMetric; target: number }[];
};

export const adminStats = () => rpc<AdminStats>('admin_stats');

/** Souhrnné statistiky z dat, která aplikace už má (žádné sledování navíc, žádná jména) */
export type AnalyticsFeature = 'strength' | 'sport' | 'food' | 'water' | 'body' | 'community' | 'messages' | 'groups' | 'mealplan' | 'templates' | 'classes';
export type AdminAnalytics = {
  dau: number; wau: number; mau: number; profiles: number;
  daily: { day: string; n: number }[];
  signups: { week: string; n: number; profile: number }[];
  funnel: { registered: number; profile: number; first_entry: number; week2_base: number; week2: number };
  retention: { week: string; n: number; w: Record<'1' | '2' | '4' | '8', number | null> }[];
  features: Record<AnalyticsFeature, number>;
  modules_off: Record<string, number>;
  gyms: { verified: number; test: number; members: number; checkins_30: number; bookings_30: number; occupancy_30: number | null };
};
export const adminAnalytics = () => rpc<AdminAnalytics>('admin_analytics');
export const adminUsers = (q: string) => rpc<AdminUser[]>('admin_users', { p_q: q });
export const adminSetBan = (id: string, banned: boolean) => rpc<void>('admin_set_ban', { p_user: id, p_banned: banned });
export const adminSetAdmin = (id: string, admin: boolean) => rpc<void>('admin_set_admin', { p_user: id, p_admin: admin });
export const adminSetModule = (key: string, enabled: boolean) => rpc<void>('admin_set_module', { p_key: key, p_enabled: enabled });
export const adminSeasons = async () =>
  (await rpc<AdminSeason[]>('admin_seasons')).map(s => ({ ...s, goals: s.goals.map(g => ({ ...g, target: Number(g.target) })) }));
export const adminSaveSeason = (s: Omit<AdminSeason, 'id' | 'key' | 'members' | 'finished'> & { id?: string }) => rpc<string>('admin_save_season', { p: s });
export const adminDeleteSeason = (id: string) => rpc<void>('admin_delete_season', { p_id: id });

// ---------- ověření trenérů ----------
export type AdminTrainerRequest = {
  id: string; note: string; created_at: string;
  user: { id: string; name: string; nick: string | null; city: string | null; gym: string | null; specializations: string[] | null;
    experience_years: number | null; bio: string | null; listed: boolean; clients: number; since: string; email: string | null };
  gyms: { name: string; role: string }[];
};
export const adminTrainerRequests = () => rpc<AdminTrainerRequest[]>('admin_trainer_requests');
export const adminTrainerDecide = (id: string, ok: boolean, reason?: string) => rpc<void>('admin_trainer_decide', { p_id: id, p_ok: ok, p_reason: reason ?? null });
