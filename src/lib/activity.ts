import type { ActivityDay } from './health.types';
import { supabase } from './supabase';
import { thousandsL, u } from './i18n';

/** Denní souhrny z hodinek (activity_days) – klient svoje, trenér svých klientů */
export async function getActivity(clientId: string, days = 30): Promise<ActivityDay[]> {
  const from = new Date();
  from.setDate(from.getDate() - (days - 1));
  const { data, error } = await supabase.from('activity_days').select('*')
    .eq('client_id', clientId).gte('date', from.toISOString().slice(0, 10)).order('date', { ascending: false });
  if (error) throw error;
  return (data ?? []) as ActivityDay[];
}

const avg = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => typeof x === 'number' && x > 0);
  return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null;
};

/** Průměry za posledních 7 dní se záznamem */
export function weekSummary(list: ActivityDay[]) {
  const week = list.slice(0, 7);
  return {
    steps: avg(week.map(d => d.steps)),
    sleep: avg(week.map(d => d.sleep_min)),
    resting: avg(week.map(d => d.resting_hr)),
    exercise: week.reduce((n, d) => n + (d.exercise_min ?? 0), 0),
  };
}

/** „7 h 10 min“ */
export const fmtMinutes = (m: number | null) => {
  if (m === null) return '–';
  const h = Math.floor(m / 60);
  const r = m % 60;
  return h ? `${h} ${u('h')}${r ? ` ${r} ${u('min')}` : ''}` : `${r} ${u('min')}`;
};

/** „8 512“ */
export const fmtInt = (n: number | null) => (n === null ? '–' : thousandsL(n));
