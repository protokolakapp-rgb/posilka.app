import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { supabase } from './supabase';
import type { Combat, Exercise, Measurement, Profile, Role, Session, SessionStatus, TrainerFilters, TrainerPublic, TrainerRequest, Workout } from './types';
import { tx, u } from './i18n';
import { dataVersion } from './dataVersion';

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
/** Jedna stránka historie tréninků (nejnovější první) – záložka Tréninky načítá po 30 */
export const WORKOUT_PAGE = 30;
export const getWorkoutsPage = (clientId: string, offset: number, limit = WORKOUT_PAGE) =>
  unwrap<Workout[]>(supabase.from('workouts').select('*').eq('client_id', clientId)
    .order('date', { ascending: false }).order('created_at', { ascending: false }).range(offset, offset + limit - 1));

export const getWorkout = (id: string) =>
  unwrap<Workout | null>(supabase.from('workouts').select('*').eq('id', id).maybeSingle());

/** Celkem zvednuto v tréninku (série × opakování × kg) */
export const workoutTonnage = (w: Workout) =>
  w.exercises.reduce((a, e) => a + (Number(e.sets) || 0) * (Number(e.reps) || 0) * (Number(e.weight) || 0), 0);

/** Souhrn pro Přehled sportovce (jedno malé jsonb místo celé historie tréninků) */
export type HomeSummary = {
  workouts: number; week: number; exercises: number; last: Workout | null;
  /** dnešek podle místního data z aplikace: kcal, bílkoviny, počet položek jídla, voda v ml */
  today?: { kcal: number; protein: number; entries: number; water: number };
  goals?: { kcal: number | null; protein: number | null; water_ml: number | null } | null;
  weight?: { weight: number; date: string } | null;
};
/** weekStart = pondělí tohoto týdne, today = dnešek (místní čas, RRRR-MM-DD) */
export const homeSummary = (weekStart: string, today: string) =>
  unwrap<HomeSummary>(supabase.rpc('home_summary', { p_week_start: weekStart, p_today: today }));

export async function getPeople(): Promise<Record<string, Profile>> {
  const list = await unwrap<Profile[]>(supabase.from('profiles').select('*')); // RLS vrátí jen viditelné
  return Object.fromEntries(list.map(p => [p.id, p]));
}

// ---------- zápis ----------

export async function createProfile(p: { id: string; role: Role; name: string; contact?: string; goal?: string }) {
  await unwrap(supabase.from('profiles').insert(p).select().single());
}

export type ProfilePatch = Partial<Pick<Profile,
  'name' | 'contact' | 'goal' | 'bio' | 'city' | 'gym' | 'specializations' | 'price_per_session' | 'experience_years' |
  'offers_online' | 'offers_in_person' | 'accepting_clients' | 'free_trial' | 'listed' | 'leaderboard_opt_in' | 'notify_prefs' | 'session_durations' | 'max_clients'>>;

export async function updateMyProfile(id: string, patch: ProfilePatch) {
  await unwrap(supabase.from('profiles').update(patch).eq('id', id).select().single());
}

export const joinTrainer = (code: string) => unwrap<string>(supabase.rpc('join_trainer', { p_code: code }));

export async function updateClientPlan(clientId: string, goal: string, plan: string) {
  await unwrap(supabase.rpc('update_client_plan', { p_client: clientId, p_goal: goal, p_plan: plan }));
}

export async function createWorkout(w: {
  client_id: string; created_by: string; date: string; title: string; note: string; exercises: Exercise[]; duration_min?: number;
  kind?: 'strength' | 'sport'; sport?: string; rpe?: number; distance_km?: number; combat?: Combat;
}) {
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

// ---------- katalog trenérů a žádosti ----------

/** Zaměření trenérů – nabídka pro profil i filtr */
export const SPECIALIZATIONS = [
  'Silový trénink', 'Hubnutí', 'Kondice', 'Nabírání svalů', 'Funkční trénink',
  'Rehabilitace', 'Mobilita a protahování', 'Běh', 'Kruhový trénink', 'Senioři', 'Těhotné a po porodu',
];

export const searchTrainers = (f: TrainerFilters) =>
  unwrap<TrainerPublic[]>(supabase.rpc('search_trainers', {
    p_query: f.query?.trim() || null,
    p_city: f.city || null,
    p_specialization: f.specialization || null,
    p_max_price: f.maxPrice ?? null,
    p_online: f.online || null,
    p_in_person: f.inPerson || null,
    p_accepting: f.accepting || null,
    p_free_trial: f.freeTrial || null,
    p_duration: f.duration ?? null,
  }));

export async function getTrainer(id: string): Promise<TrainerPublic | null> {
  const rows = await unwrap<TrainerPublic[]>(supabase.rpc('get_trainer', { p_id: id }));
  return rows[0] ?? null;
}

export const trainerCities = () => unwrap<string[]>(supabase.rpc('trainer_cities'));

/** Žádosti, kde jsem klient nebo trenér (nejnovější první) */
export const getRequests = () =>
  unwrap<TrainerRequest[]>(supabase.from('trainer_requests').select('*').order('created_at', { ascending: false }));

export const requestTrainer = (trainerId: string, message: string) =>
  unwrap<TrainerRequest>(supabase.rpc('request_trainer', { p_trainer: trainerId, p_message: message.trim() || null }));

export const respondRequest = (id: string, accept: boolean) =>
  unwrap<TrainerRequest>(supabase.rpc('respond_trainer_request', { p_request: id, p_accept: accept }));

export const cancelRequest = (id: string) =>
  unwrap<TrainerRequest>(supabase.rpc('cancel_trainer_request', { p_request: id }));

/** Obsah QR kódu trenéra; čtečka v aplikaci z něj vytáhne kód */
export const trainerQrValue = (code: string) => `posilka://trener/${code}`;

/** Kód trenéra z naskenovaného textu (QR z Posilky, nebo samotný 6místný kód) */
export function parseTrainerCode(text: string): string | null {
  const t = text.trim();
  const m = t.match(/^posilka:\/\/trener\/([A-Z0-9]{6})$/i) ?? t.match(/^([A-Z0-9]{6})$/i);
  return m ? m[1].toUpperCase() : null;
}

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
  if (s.status === 'confirmed' && isPast(s)) return { key: 'done', label: tx('Proběhlo') };
  return {
    proposed: { key: 'proposed' as const, label: tx('Čeká na potvrzení') },
    confirmed: { key: 'confirmed' as const, label: tx('Potvrzeno') },
    declined: { key: 'declined' as const, label: tx('Odmítnuto') },
    cancelled: { key: 'cancelled' as const, label: tx('Zrušeno') },
  }[s.status];
}

export const pendingFor = (userId: string, sessions: Session[]) =>
  sessions.filter(s => s.status === 'proposed' && s.proposed_by !== userId && !isPast(s));

export const DEFAULT_EXERCISES = ['Dřep', 'Bench press', 'Mrtvý tah', 'Tlaky nad hlavu', 'Shyby', 'Kliky', 'Výpady', 'Veslování s činkou'];
/** Výchozí cviky v jazyce aplikace (ukládá se název tak, jak ho člověk vybral) */
export const defaultExercises = () => DEFAULT_EXERCISES.map(e => tx(e));

// ---------- hook pro načítání dat ----------

/** Načte data při každém zobrazení obrazovky; reload() načte znovu. Při změně `deps` se načte nanovo. */
/** Data obrazovky jsou po načtení „čerstvá“ tak dlouho; návrat na záložku do té doby nic nestahuje */
const FRESH_MS = 60_000;

export function useLoad<T>(loader: () => Promise<T>, deps: unknown[]) {
  const key = JSON.stringify(deps);
  // výsledek si pamatuje, ke kterému klíči patří: po změně klíče (jiný den, jiný člověk)
  // se nesmí ukázat stará data, než dorazí nová
  const [res, setRes] = useState<{ key: string; data: T | null; error: unknown }>({ key, data: null, error: null });
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);
  const loaderRef = useRef(loader);
  useEffect(() => { loaderRef.current = loader; });
  /** kdy a pro jaký klíč a verzi dat proběhlo poslední úspěšné načtení */
  const last = useRef<{ key: string; at: number; version: number } | null>(null);

  const reload = useCallback(async () => {
    const my = ++seq.current;
    const started = { key, at: Date.now(), version: dataVersion() };
    setLoading(true);
    try {
      const d = await loaderRef.current();
      if (my === seq.current) { setRes({ key, data: d, error: null }); last.current = started; }
    } catch (e) {
      if (my === seq.current) { setRes(r => ({ key, data: r.key === key ? r.data : null, error: e })); last.current = null; }
    } finally {
      if (my === seq.current) setLoading(false);
    }
  }, [key]);

  // Návrat na obrazovku: znovu načíst, jen když je to potřeba – uběhla minuta, něco se uložilo
  // (dataVersion) nebo se změnil klíč. Potažení dolů a reload() načítají vždycky.
  useFocusEffect(useCallback(() => {
    const l = last.current;
    if (l && l.key === key && l.version === dataVersion() && Date.now() - l.at < FRESH_MS) return;
    reload();
  }, [reload, key]));

  const fresh = res.key === key;
  return { data: fresh ? res.data : null, error: fresh ? res.error : null, loading: loading || !fresh, reload };
}

/** Délky tréninků, ze kterých trenér vybírá v profilu (minuty) */
export const DURATION_OPTIONS = [30, 45, 60, 75, 90, 120];

/** Délky, které jdou navrhnout: trenérovy, nebo výchozí, když žádné nenastavil */
export const allowedDurations = (d: number[] | null | undefined) =>
  d && d.length ? [...d].sort((a, b) => a - b) : [30, 45, 60, 90, 120];

/** „45 / 60 / 90 min“ */
export const fmtDurations = (d: number[] | null | undefined) =>
  d && d.length ? `${[...d].sort((a, b) => a - b).join(' / ')} ${u('min')}` : null;

// ---------- tělo a cíl klienta ----------

export type BodyProfile = Pick<Profile, 'sex' | 'birth_year' | 'height_cm' | 'activity' | 'start_weight' | 'target_weight' | 'body_goal'>;

/** Údaje o těle: klient sám sobě, nebo trenér svému klientovi (první počáteční váha se zapíše i do Pokroku) */
export async function setBodyProfile(clientId: string, b: BodyProfile) {
  await unwrap(supabase.rpc('set_body_profile', {
    p_client: clientId, p_sex: b.sex ?? null, p_birth_year: b.birth_year ?? null, p_height_cm: b.height_cm ?? null,
    p_activity: b.activity ?? null, p_start_weight: b.start_weight ?? null, p_target_weight: b.target_weight ?? null,
    p_body_goal: b.body_goal ?? null,
  }));
}

/** Profil klienta + poslední vážení (aktuální váha pro výpočet potřeby) */
export async function getBody(clientId: string) {
  const [profile, last] = await Promise.all([
    getProfile(clientId),
    unwrap<Measurement[]>(supabase.from('measurements').select('*').eq('client_id', clientId).order('date', { ascending: false }).order('created_at', { ascending: false }).limit(1)),
  ]);
  const lastWeight = last[0] ? Number(last[0].weight) : null;
  return { profile, last: last[0] ?? null, weight: lastWeight ?? (profile?.start_weight != null ? Number(profile.start_weight) : null) };
}

/** Jazyk aplikace do profilu – databáze podle něj píše upozornění. Chyba nevadí. */
export async function saveMyLang(userId: string, lang: string) {
  try { await supabase.from('profiles').update({ lang }).eq('id', userId); } catch { /* nevadí */ }
}
