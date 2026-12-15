/**
 * Výzvy a žebříček posilovny (modul `clubs`, fáze 5) – `20261215190000_clubs_challenges.sql`. Počítá databáze.
 * Přidávají se jen lidé z okruhu posilovny (aktivní členové a ti, kdo ji mají jako svou), obojí dobrovolně.
 */
import type { GcMetric, RankCategory, RankRow } from './competitions';
import type { PersonMini } from './clubs';
import { supabase } from './supabase';

export type GchKind = 'personal' | 'together';
export type GchStatus = 'upcoming' | 'running' | 'ended' | 'cancelled';
export type GymChallenge = {
  id: string; gym: { id: string; name: string }; kind: GchKind; title: string; description: string | null; metric: GcMetric; target: number;
  starts_on: string; ends_on: string; status: GchStatus; participants: number; total: number; done: number;
  /** společný cíl: splněno */
  completed: boolean | null; joined: boolean; mine: number | null; can_manage: boolean;
};
export type GchPerson = PersonMini & { v: number; me: boolean; done: boolean };
export type GymChallengeDetail = GymChallenge & { eligible: boolean; social: boolean; people: GchPerson[] };
export type GymChallenges = {
  challenges: GymChallenge[]; can_create: boolean; eligible: boolean; social: boolean; ranking: boolean; verified: boolean;
  gym?: { id: string; name: string };
};
export type GchInput = { kind: GchKind; metric: GcMetric; title: string; description: string; target: number; starts_on: string; days: number };

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data as T;
}

export const gymChallenges = (gym: string) => rpc<GymChallenges>('gym_challenges_list', { p_gym: gym });
export const gymChallengeGet = (id: string) => rpc<GymChallengeDetail>('gym_challenge_get', { p_id: id });
export const gymChallengeCreate = (gym: string, p: GchInput) => rpc<string>('gym_challenge_create', { p_gym: gym, p });
export const gymChallengeCancel = (id: string) => rpc<void>('gym_challenge_cancel', { p_id: id });
export const gymChallengeJoin = (id: string) => rpc<void>('gym_challenge_join', { p_id: id });
export const gymChallengeLeave = (id: string) => rpc<void>('gym_challenge_leave', { p_id: id });
export const gymRankingSet = (gym: string, on: boolean) => rpc<void>('gym_ranking_set', { p_gym: gym, p_on: on });
export const gymRanking = async (gym: string, period: 'week' | 'month', category: RankCategory) =>
  (await rpc<RankRow[]>('gym_ranking', { p_gym: gym, p_period: period, p_category: category })).map(r => ({ ...r, value: Number(r.value) }));
/** Přehled: nová výzva v mé posilovně, ke které jsem se ještě nepřidal/a */
export const myGymChallenge = () => rpc<GymChallenge | null>('my_gym_challenge');
