/** Míry těla (obvody, % tuku) a časová osa – 20261209150000_body_timeline.sql */
import { tx } from './i18n';
import { supabase } from './supabase';
import type { Combat } from './types';

export const MEASURE_KEYS = ['waist', 'chest', 'hips', 'arm', 'thigh', 'neck', 'body_fat'] as const;
export type MeasureKey = (typeof MEASURE_KEYS)[number];

export type BodyMeasure = { id: string; client_id: string; date: string } & { [K in MeasureKey]: number | null };

/** Název míry (v jazyce aplikace) */
export const measureName = (k: MeasureKey) => ({
  waist: tx('Pas'), chest: tx('Hrudník'), hips: tx('Boky'), arm: tx('Paže'), thigh: tx('Stehno'), neck: tx('Krk'), body_fat: tx('Tělesný tuk'),
})[k];
export const measureUnit = (k: MeasureKey) => (k === 'body_fat' ? '%' : 'cm');

export async function getBodyMeasures(clientId: string) {
  const { data, error } = await supabase.from('body_measures').select('*').eq('client_id', clientId).order('date');
  if (error) throw error;
  return (data ?? []).map(r => {
    const out = { ...r } as BodyMeasure;
    for (const k of MEASURE_KEYS) out[k] = r[k] == null ? null : Number(r[k]);
    return out;
  });
}

export async function saveBodyMeasures(date: string, values: Partial<Record<MeasureKey, number>>) {
  const { data, error } = await supabase.rpc('save_body_measures', { p_date: date, p: values });
  if (error) throw error;
  return data as string;
}

// ---------- časová osa ----------
export type TimelineItem =
  | { kind: 'workout'; day: string; at: string; ref: string;
      data: { title: string; tonnage: number; exercises: number; sets: number; records: { name: string; weight: number }[];
        kind?: 'strength' | 'sport'; sport?: string | null; rpe?: number | null; distance?: number | null; duration?: number | null; combat?: Combat | null } }
  | { kind: 'weight'; day: string; at: string; ref: string; data: { weight: number; diff: number | null } }
  | { kind: 'measures'; day: string; at: string; ref: string; data: Partial<Record<MeasureKey, number>> }
  | { kind: 'badge'; day: string; at: string; ref: string; data: { key: string; tier: number; label: string | null } }
  | { kind: 'level'; day: string; at: string; ref: string; data: { level: number } };

export const TIMELINE_PAGE = 40;

export async function myTimeline(before?: TimelineItem) {
  const { data, error } = await supabase.rpc('my_timeline', {
    p_before_day: before?.day ?? null, p_before_at: before?.at ?? null,
    p_before_key: before ? `${before.kind}:${before.ref}` : null, p_limit: TIMELINE_PAGE,
  });
  if (error) throw error;
  return (data ?? []) as TimelineItem[];
}
