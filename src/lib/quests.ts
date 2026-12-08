/**
 * Denní a týdenní úkoly (modul gamifikace). Úkoly zakládá a počítá databáze (my_quests),
 * aplikace jen ukazuje postup a odměny. Den a týden podle času Europe/Prague.
 */
import type { ComponentProps } from 'react';
import type { Ionicons } from '@expo/vector-icons';
import { fmtNum } from './format';
import { tx, u } from './i18n';
import { supabase } from './supabase';

export type Quest = {
  id: string; period: 'day' | 'week'; period_start: string; key: string;
  target: number; progress: number; completed_at: string | null; just_done: boolean;
};

export type RecapWeek = {
  week_start: string; workouts: number; workouts_prev: number; tonnage: number; records: number;
  food_days: number; xp: number; quests_done: number; quests_total: number;
};

/** XP za úkol a bonus za všechny 3 (stejné jako v databázi, xp_events) */
export const QUEST_XP = { day: 15, week: 40 } as const;
export const QUEST_BONUS = { day: 15, week: 50 } as const;

type IconName = ComponentProps<typeof Ionicons>['name'];

/** amount = hodnota s jednotkou (cíl), num = jen číslo (postup: „1,5 / 2,5 l“) */
export type QuestDef = { title: string; icon: IconName; route: string; amount?: (v: number) => string; num?: (v: number) => string };

const liters = (ml: number) => `${fmtNum(ml / 1000)} ${u('l')}`;
const grams = (g: number) => `${Math.round(g)} ${u('g')}`;

/** Popis úkolů – texty jsou gettery, aby se přeložily až při vykreslení */
export const QUEST_DEFS: Record<string, QuestDef> = {
  workout: { get title() { return tx('Odcvič trénink'); }, icon: 'barbell', route: '/workout-new' },
  food_log: { get title() { return tx('Zapiš aspoň 3 jídla'); }, icon: 'restaurant', route: '/food' },
  breakfast: { get title() { return tx('Zapiš snídani'); }, icon: 'sunny', route: '/food' },
  water_goal: { get title() { return tx('Splň cíl vody'); }, icon: 'water', route: '/food', amount: liters, num: v => fmtNum(v / 1000) },
  protein_goal: { get title() { return tx('Splň bílkoviny'); }, icon: 'egg', route: '/food', amount: grams, num: v => String(Math.round(v)) },
  weigh_in: { get title() { return tx('Zapiš váhu'); }, icon: 'body', route: '/progress' },
  w_workouts: { get title() { return tx('Tréninky tento týden'); }, icon: 'barbell', route: '/workout-new' },
  w_food_days: { get title() { return tx('Zapiš jídlo 5 dní'); }, icon: 'restaurant', route: '/food' },
  w_record: { get title() { return tx('Překonej osobní rekord'); }, icon: 'trophy', route: '/workout-new' },
  w_protein_days: { get title() { return tx('Bílkoviny 3 dny'); }, icon: 'egg', route: '/food' },
  w_water_days: { get title() { return tx('Pitný režim 4 dny'); }, icon: 'water', route: '/food' },
  w_weigh: { get title() { return tx('Zvaž se tento týden'); }, icon: 'body', route: '/progress' },
};

export const questDef = (key: string): QuestDef =>
  QUEST_DEFS[key] ?? { title: key, icon: 'flag', route: '/' };

export async function getQuests(): Promise<Quest[]> {
  const { data, error } = await supabase.rpc('my_quests');
  if (error) throw error;
  return (data ?? []) as Quest[];
}

export async function getRecap(clientId?: string): Promise<{ this: RecapWeek; last: RecapWeek }> {
  const { data, error } = await supabase.rpc('weekly_recap', clientId ? { p_client: clientId } : {});
  if (error) throw error;
  return data as { this: RecapWeek; last: RecapWeek };
}
