import type { AchKey, Earned } from './achievements';
import { fmtNum } from './format';
import { supabase } from './supabase';
import { tn, tx } from './i18n';

/** Výzvy od trenéra, žebříček, pochvaly a Cíl splněn (gamifikace, fáze 2). Výpočty dělá databáze. */

export type Metric = 'workouts' | 'sessions' | 'food_days' | 'water_days' | 'protein_days' | 'tonnage';

export const METRICS: { key: Metric; label: string; amount: (v: number) => string; hint: string; needsGoal?: AchKey }[] = [
  { key: 'workouts', get label() { return tx('Tréninky'); }, amount: v => tn(v, 'trénink|tréninky|tréninků'), get hint() { return tx('zapsané tréninky'); } },
  { key: 'sessions', get label() { return tx('Termíny'); }, amount: v => tn(v, 'termín|termíny|termínů'), get hint() { return tx('absolvované termíny s tebou'); } },
  { key: 'food_days', get label() { return tx('Jídlo'); }, amount: v => tn(v, '{n} den se zapsaným jídlem|{n} dny se zapsaným jídlem|{n} dní se zapsaným jídlem'), get hint() { return tx('dny se zapsaným jídlem'); } },
  { key: 'water_days', get label() { return tx('Voda'); }, amount: v => tn(v, '{n} den se splněnou vodou|{n} dny se splněnou vodou|{n} dní se splněnou vodou'), get hint() { return tx('dny se splněným cílem vody'); }, needsGoal: 'water_streak' },
  { key: 'protein_days', get label() { return tx('Bílkoviny'); }, amount: v => tn(v, '{n} den se splněnými bílkovinami|{n} dny se splněnými bílkovinami|{n} dní se splněnými bílkovinami'), get hint() { return tx('dny se splněným cílem bílkovin'); }, needsGoal: 'protein_days' },
  { key: 'tonnage', get label() { return tx('Tuny'); }, amount: v => `${fmtNum(v / 1000)} t`, get hint() { return tx('zvednuto celkem (série × opakování × kg)'); } },
];

export const metricInfo = (m: Metric) => METRICS.find(x => x.key === m) ?? METRICS[0];

/** „7 / 12“ – u tun v tunách */
export const challengeProgress = (m: Metric, value: number, target: number) =>
  m === 'tonnage' ? `${fmtNum(Math.min(value, target) / 1000)} / ${fmtNum(target / 1000)} t` : `${Math.min(value, target)} / ${target}`;

export type ChallengeBase = {
  id: string; title: string; metric: Metric; target: number; starts_on: string; ends_on: string;
};

export type ClientChallenge = ChallengeBase & {
  joined: boolean; completed_at: string | null; value: number;
  /** pořadí mezi účastníky se zapnutým žebříčkem; null = klient nemá žebříček zapnutý nebo výzvu nepřijal */
  ranking: { name: string; value: number; me: boolean }[] | null;
};

export type TrainerChallenge = ChallengeBase & {
  all_clients: boolean; invited: number;
  participants: { client_id: string; name: string; value: number; completed_at: string | null }[];
};

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data as T;
}

const num = <T extends { target: number; value?: number }>(c: T): T => ({ ...c, target: Number(c.target), ...(c.value !== undefined ? { value: Number(c.value) } : {}) });

export const clientChallenges = async () => (await rpc<ClientChallenge[]>('client_challenges')).map(num);
export const trainerChallenges = async () =>
  (await rpc<TrainerChallenge[]>('trainer_challenges')).map(c => ({ ...num(c), participants: c.participants.map(p => ({ ...p, value: Number(p.value) })) }));

/** Přijmout výzvu; vrátí odznaky, které tím rovnou získal (výzvu mohl mít splněnou už předem) */
export const joinChallenge = (id: string) => rpc<Earned[]>('join_challenge', { p_challenge: id });
export const leaveChallenge = (id: string) => rpc<null>('leave_challenge', { p_challenge: id });
export const deleteChallenge = (id: string) => rpc<null>('delete_challenge', { p_challenge: id });

export const createChallenge = (c: { title: string; metric: Metric; target: number; starts: string; ends: string; clients: string[] | null }) =>
  rpc<ChallengeBase>('create_challenge', {
    p_title: c.title, p_metric: c.metric, p_target: c.target, p_starts: c.starts, p_ends: c.ends,
    p_clients: c.clients && c.clients.length ? c.clients : null,
  });

export type LeaderRow = { rank: number; name: string; xp_month: number; xp_total: number; me: boolean };
/** `trainer` = moji klienti (Režim Trenér), jinak klienti mého trenéra */
export const leaderboard = (as: 'trainer' | 'client' = 'client') =>
  (as === 'trainer' ? rpc<LeaderRow[]>('leaderboard', { p_as: 'trainer' }) : rpc<LeaderRow[]>('leaderboard'));

export const sendKudos = (clientId: string, title: string, message: string) =>
  rpc<Earned>('send_kudos', { p_client: clientId, p_title: title, p_message: message });
export const markGoalDone = (clientId: string) => rpc<Earned>('mark_goal_done', { p_client: clientId });

/** Nedávné odznaky klientů trenéra (pro aktivitu na přehledu); RLS pustí jen jeho klienty */
export async function recentBadges(sinceIso: string): Promise<(Earned & { client_id: string })[]> {
  const { data, error } = await supabase.from('achievements_earned')
    .select('id, client_id, key, tier, earned_at, seen, label, note')
    .gte('earned_at', sinceIso).order('earned_at', { ascending: false }).limit(30);
  if (error) throw error;
  return (data ?? []) as (Earned & { client_id: string })[];
}

export const KUDOS_PRESETS = ['Skvělá práce', 'Dřina se vyplácí', 'Nový rekord!', 'Pravidelnost jak hodinky', 'Nevzdal/a ses'];

/** Kolik dní zbývá do konce výzvy (včetně dneška) */
export function daysLeft(endsOn: string, today: string) {
  const [y1, m1, d1] = today.split('-').map(Number);
  const [y2, m2, d2] = endsOn.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000) + 1;
}

export const leftText = (n: number) => (n <= 0 ? tx('skončila') : n === 1 ? tx('poslední den') : tn(n, 'zbývá {n} den|zbývají {n} dny|zbývá {n} dní'));
