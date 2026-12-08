import type { GcMetric } from '@/lib/competitions';
import { supabase } from '@/lib/supabase';

/** Sezóny od Posilky (fáze 5a, modul Gamifikace): cíle, postup a splnění počítá databáze. */
export type SeasonGoal = { metric: GcMetric; target: number; value: number | null };
export type Season = {
  id: string; key: string; title: string; description: string; icon: string;
  starts_on: string; ends_on: string; joined: boolean; completed_at: string | null;
  members: number; finished: number; goals: SeasonGoal[];
};

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data as T;
}
export const listSeasons = async () =>
  (await rpc<Season[]>('seasons_list')).map(s => ({ ...s, goals: s.goals.map(g => ({ ...g, target: Number(g.target), value: g.value == null ? null : Number(g.value) })) }));
export const joinSeason = (id: string) => rpc<void>('join_season', { p_id: id });
export const leaveSeason = (id: string) => rpc<void>('leave_season', { p_id: id });
