/** Týmové výzvy skupin (fáze 7b) – 20261210090000_team_challenges.sql. Počítá databáze. */
import type { GcMetric } from './competitions';
import type { GroupIcon } from './groups';
import { supabase } from './supabase';

export type TeamSide = { id: string; name: string; icon: GroupIcon; total?: number; members?: number; avg?: number };
export type TeamChallenge = {
  id: string; kind: 'goal' | 'battle'; title: string; metric: GcMetric; target: number | null;
  starts_on: string; ends_on: string; status: 'pending' | 'active' | 'declined'; completed_at: string | null;
  a: TeamSide; b: TeamSide | null; my_side: 'a' | 'b' | null; admin_a: boolean; admin_b: boolean;
};
export type TeamTop = { id: string; name: string; nick: string | null; avatar: string | null; v: number };
export type TeamDetail = TeamChallenge & { top_a: TeamTop[]; top_b: TeamTop[] };

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data as T;
}

export const teamList = (group: string) => rpc<TeamChallenge[]>('team_list', { p_group: group });
export const teamGet = (id: string) => rpc<TeamDetail>('team_get', { p_id: id });
export const teamCreate = (p: { group: string; kind: 'goal' | 'battle'; other: string | null; title: string; metric: GcMetric; target: number | null; starts: string; days: number }) =>
  rpc<string>('team_create', { p_group: p.group, p_kind: p.kind, p_other: p.other, p_title: p.title, p_metric: p.metric, p_target: p.target, p_starts: p.starts, p_days: p.days });
export const teamAnswer = (id: string, accept: boolean) => rpc<void>('team_answer', { p_id: id, p_accept: accept });
export const teamCancel = (id: string) => rpc<void>('team_cancel', { p_id: id });
