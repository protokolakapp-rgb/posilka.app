import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { supabase } from './supabase';
import type { Exercise, Measurement, Profile, Role, Session, SessionStatus, Workout } from './types';

// ---------- čtení ----------

async function unwrap<T>(p: PromiseLike<{ data: T | null; error: unknown }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw error;
  return data as T;
}

export const getMyProfile = (userId: string) =>
  unwrap<Profile | null>(supabase.from('profiles').select('*').eq('id', userId).maybeSingle());

export const getProfile = (id: string) =>
  unwrap<Profile | null>(supabase.from('profiles').select('*').eq('id', id).maybeSingle());

export const getClients = (trainerId: string) =>
  unwrap<Profile[]>(
    supabase.from('profiles').select('*').eq('trainer_id', trainerId).eq('role', 'client').order('name')
  );

export const getWorkouts = (clientIds: string[], since?: string) => {
  let q = supabase.from('workouts').select('*').in('client_id', clientIds);
  if (since) q = q.gte('date', since);
  return unwrap<Workout[]>(q.order('date', { ascending: false }).order('created_at', { ascending: false }));
};

export const getMeasurements = (clientId: string) =>
  unwrap<Measurement[]>(supabase.from('measurements').select('*').eq('client_id', clientId).order('date'));

export const getSessions = (user: Profile, clientId?: string) => {
  let q = supabase.from('sessions').select('*').eq(user.role === 'trainer' ? 'trainer_id' : 'client_id', user.id);
  if (clientId) q = q.eq('client_id', clientId);
  return unwrap<Session[]>(q.order('start_at'));
};

/** Profily lidí, se kterými uživatel spolupracuje (pro jména u termínů a tréninků) */
export async function getPeople(): Promise<Record<string, Profile>> {
  const list = await unwrap<Profile[]>(supabase.from('profiles').select('*')); // RLS vrátí jen viditelné
  return Object.fromEntries(list.map(p => [p.id, p]));
}

// ---------- zápis ----------

export async function createProfile(p: { id: string; role: Role; name: string; contact?: string; goal?: string }) {
  await unwrap(supabase.from('profiles').insert(p).select().single());
}

export async function updateMyProfile(id: string, patch: { name?: string; contact?: string | null; goal?: string | null }) {
  await unwrap(supabase.from('profiles').update(patch).eq('id', id).select().single());
}

export const joinTrainer = (code: string) => unwrap<string>(supabase.rpc('join_trainer', { p_code: code }));

export async function updateClientPlan(clientId: string, goal: string, plan: string) {
  await unwrap(supabase.rpc('update_client_plan', { p_client: clientId, p_goal: goal, p_plan: plan }));
}

export async function createWorkout(w: { client_id: string; created_by: string; date: string; title: string; note: string; exercises: Exercise[] }) {
  await unwrap(supabase.from('workouts').insert(w).select().single());
}

export async function deleteWorkout(id: string) {
  await unwrap(supabase.from('workouts').delete().eq('id', id));
}

export async function createMeasurement(m: { client_id: string; created_by: string; date: string; weight: number }) {
  await unwrap(supabase.from('measurements').insert(m).select().single());
}

export async function proposeSession(s: Omit<Session, 'id' | 'status' | 'created_at'>) {
  return unwrap<Session>(supabase.from('sessions').insert(s).select().single());
}

export const setSessionStatus = (id: string, status: SessionStatus) =>
  unwrap<Session>(supabase.rpc('set_session_status', { p_session: id, p_status: status }));

// ---------- výpočty ----------

export type PR = { weight: number; reps: number; date: string };

/** Osobní rekordy: nejvyšší váha na cvik (při shodě víc opakování) */
export function personalRecords(workouts: Workout[]): Record<string, PR> {
  const best: Record<string, PR> = {};
  [...workouts].sort((a, b) => a.date.localeCompare(b.date)).forEach(w =>
    w.exercises.forEach(e => {
      if (!e.name) return;
      const cur = best[e.name];
      if (!cur || e.weight > cur.weight || (e.weight === cur.weight && e.reps > cur.reps)) {
        best[e.name] = { weight: e.weight, reps: e.reps, date: w.date };
      }
    })
  );
  return best;
}

/** Nejvyšší váha cviku v jednotlivých dnech */
export function exerciseSeries(workouts: Workout[], name: string) {
  const byDate: Record<string, number> = {};
  workouts.forEach(w => w.exercises.forEach(e => {
    if (e.name === name) byDate[w.date] = Math.max(byDate[w.date] ?? 0, e.weight);
  }));
  return Object.entries(byDate).sort(([a], [b]) => a.localeCompare(b)).map(([x, y]) => ({ x, y }));
}

export const isPast = (s: Session) => new Date(s.start_at).getTime() < Date.now();
const endOf = (s: Session) => new Date(s.start_at).getTime() + s.duration * 60_000;

/** Potvrzené termíny trenéra, které se časově kryjí s daným termínem */
export function conflicts(s: Session, all: Session[]) {
  const start = new Date(s.start_at).getTime();
  return all.filter(o =>
    o.id !== s.id && o.trainer_id === s.trainer_id && o.status === 'confirmed' &&
    new Date(o.start_at).getTime() < endOf(s) && start < endOf(o)
  );
}

export function statusInfo(s: Session): { key: 'proposed' | 'confirmed' | 'declined' | 'cancelled' | 'done'; label: string } {
  if (s.status === 'confirmed' && isPast(s)) return { key: 'done', label: 'Proběhlo' };
  return {
    proposed: { key: 'proposed' as const, label: 'Čeká na potvrzení' },
    confirmed: { key: 'confirmed' as const, label: 'Potvrzeno' },
    declined: { key: 'declined' as const, label: 'Odmítnuto' },
    cancelled: { key: 'cancelled' as const, label: 'Zrušeno' },
  }[s.status];
}

export const pendingFor = (userId: string, sessions: Session[]) =>
  sessions.filter(s => s.status === 'proposed' && s.proposed_by !== userId && !isPast(s));

export const DEFAULT_EXERCISES = ['Dřep', 'Bench press', 'Mrtvý tah', 'Tlaky nad hlavu', 'Shyby', 'Kliky', 'Výpady', 'Veslování s činkou'];

// ---------- hook pro načítání dat ----------

/** Načte data při každém zobrazení obrazovky; reload() načte znovu. Při změně `deps` se načte nanovo. */
export function useLoad<T>(loader: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);
  const loaderRef = useRef(loader);
  useEffect(() => { loaderRef.current = loader; });
  const key = JSON.stringify(deps);

  const reload = useCallback(async () => {
    const my = ++seq.current;
    setLoading(true);
    try {
      const d = await loaderRef.current();
      if (my === seq.current) { setData(d); setError(null); }
    } catch (e) {
      if (my === seq.current) setError(e);
    } finally {
      if (my === seq.current) setLoading(false);
    }
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  useFocusEffect(useCallback(() => { reload(); }, [reload]));

  return { data, error, loading, reload };
}
