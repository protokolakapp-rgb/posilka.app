/**
 * Trénink 2.0 (20261210190000_workout_templates.sql): série s různou vahou, šablony, živý trénink, úprava tréninku.
 * Uložený formát cviků zůstává {name, sets, reps, weight}; různé váhy = víc řádků stejného cviku za sebou.
 */
import { touchData } from './dataVersion';
import { getLocal, setLocal } from './local';
import { supabase } from './supabase';
import type { Combat, Exercise, Workout } from './types';

export type SetRow = { reps: number; weight: number };
export type ExGroup = { name: string; sets: SetRow[] };

const key = (n: string) => n.trim().toLowerCase();

/** Řádky → cviky se seznamem sérií (stejný cvik za sebou = jeden cvik) */
export function groupRows(rows: Exercise[]): ExGroup[] {
  const out: ExGroup[] = [];
  for (const r of rows) {
    if (!r.name) continue;
    const sets = Array.from({ length: Math.max(1, r.sets || 1) }, () => ({ reps: r.reps || 0, weight: r.weight || 0 }));
    const last = out[out.length - 1];
    if (last && key(last.name) === key(r.name)) last.sets.push(...sets);
    else out.push({ name: r.name.trim(), sets });
  }
  return out;
}

/** Cviky → řádky k uložení (stejné série za sebou se sloučí do jednoho řádku) */
export function toRows(groups: ExGroup[]): Exercise[] {
  const rows: Exercise[] = [];
  for (const g of groups) {
    let prev: Exercise | null = null;
    for (const s of g.sets) {
      if (prev && prev.reps === s.reps && prev.weight === s.weight) prev.sets += 1;
      else { prev = { name: g.name.trim(), sets: 1, reps: s.reps, weight: s.weight }; rows.push(prev); }
    }
  }
  return rows;
}

/** Krátký zápis sérií: „3×10 · 60 kg“ nebo „60×10 · 70×8 · 80×5“ (váha×opakování) */
export function setsText(sets: SetRow[], kg: string) {
  if (!sets.length) return '';
  const same = sets.every(s => s.reps === sets[0].reps && s.weight === sets[0].weight);
  const n = (v: number) => String(v).replace('.', ',');
  if (same) return `${sets.length}×${sets[0].reps}${sets[0].weight ? ` · ${n(sets[0].weight)} ${kg}` : ''}`;
  return sets.map(s => (s.weight ? `${n(s.weight)}×${s.reps}` : `${s.reps}×`)).join(' · ');
}

/** Odhad maxima na 1 opakování (Epley), jen pro 1–12 opakování; zaokrouhleno na 0,5 kg */
export function e1rm(weight: number, reps: number): number | null {
  if (!(weight > 0) || !(reps >= 1) || reps > 12) return null;
  const v = reps === 1 ? weight : weight * (1 + reps / 30);
  return Math.round(v * 2) / 2;
}

/** Nejlepší odhad 1RM pro každý cvik z celé historie */
export function bestE1rm(workouts: Workout[]): Record<string, number> {
  const best: Record<string, number> = {};
  for (const w of workouts) for (const e of w.exercises) {
    const v = e1rm(e.weight, e.reps);
    if (v && e.name && (!best[e.name] || v > best[e.name])) best[e.name] = v;
  }
  return best;
}

/** Série cviku z posledního tréninku, kde byl (workouts seřazené od nejnovějšího) */
export function lastSets(workouts: Workout[], name: string, skipId?: string): SetRow[] | null {
  for (const w of workouts) {
    if (w.id === skipId) continue;
    const g = groupRows(w.exercises).find(x => key(x.name) === key(name));
    if (g) return g.sets;
  }
  return null;
}

// ---------- šablony ----------
export type Template = {
  id: string; name: string; exercises: Exercise[]; rest_sec: number; used_at: string | null; updated_at: string;
  /** šablona od trenéra (`coach_template_send`) */
  from_trainer?: string | null; trainer_note?: string | null;
};

export async function listTemplates() {
  const { data, error } = await supabase.from('workout_templates').select('id, name, exercises, rest_sec, used_at, updated_at, from_trainer, trainer_note')
    .order('used_at', { ascending: false, nullsFirst: false }).order('updated_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as Template[];
}
export async function getTemplate(id: string) {
  const { data, error } = await supabase.from('workout_templates').select('id, name, exercises, rest_sec, used_at, updated_at, from_trainer, trainer_note').eq('id', id).maybeSingle();
  if (error) throw error;
  return data as Template | null;
}
export async function saveTemplate(t: { id?: string; name: string; exercises: Exercise[]; rest_sec: number }) {
  const row = { name: t.name.trim(), exercises: t.exercises, rest_sec: t.rest_sec };
  const q = t.id ? supabase.from('workout_templates').update(row).eq('id', t.id) : supabase.from('workout_templates').insert(row);
  const { error } = await q;
  if (error) throw error;
}
export async function deleteTemplate(id: string) {
  const { error } = await supabase.from('workout_templates').delete().eq('id', id);
  if (error) throw error;
}
export async function touchTemplate(id: string) {
  await supabase.from('workout_templates').update({ used_at: new Date().toISOString() }).eq('id', id);
}

// ---------- úprava tréninku ----------
export async function updateWorkout(id: string, w: { date: string; title: string; note: string; exercises: Exercise[]; duration: number | null; rpe?: number | null }) {
  const { error } = await supabase.rpc('update_workout', { p_id: id, p_date: w.date, p_title: w.title, p_note: w.note, p_exercises: w.exercises, p_duration: w.duration, p_rpe: w.rpe ?? null });
  if (error) throw error;
}

/** Úprava sportovního tréninku (jen kdo ho zapsal) */
export async function updateSportWorkout(id: string, w: { date: string; title: string; note: string; sport: string; duration: number; rpe: number | null; distance: number | null; combat?: Combat | null }) {
  const { error } = await supabase.rpc('update_sport_workout', {
    p_id: id, p_date: w.date, p_title: w.title, p_note: w.note, p_sport: w.sport, p_duration: w.duration, p_rpe: w.rpe, p_distance: w.distance, ...(w.combat !== undefined ? { p_combat: w.combat } : {}),
  });
  if (error) throw error;
}

// ---------- rozdělaný živý trénink (jen v telefonu) ----------
export type DraftSet = { reps: string; weight: string; done: boolean };
export type DraftGroup = { name: string; sets: DraftSet[] };
export type Draft = {
  v: 1; clientId: string; date: string; title: string; note: string; groups: DraftGroup[];
  startedAt: number; restSec: number; templateId: string | null;
  /** náročnost 1–10 (nepovinná) */
  rpe?: number | null;
  /** trénink podle programu: id, plán (cviky s vahami) a lehký týden – po uložení se program posune */
  program?: { id: string; plan: { name: string; sets: number; reps: number; weight: number }[]; deload: boolean } | null;
};
const draftKey = (uid: string) => `liveWorkout:${uid}`;
export async function loadDraft(uid: string): Promise<Draft | null> {
  const s = await getLocal(draftKey(uid));
  if (!s) return null;
  try { const d = JSON.parse(s) as Draft; return d?.v === 1 && Array.isArray(d.groups) ? d : null; } catch { return null; }
}
// rozdělaný trénink je vidět na záložce Tréninky → po změně ji při návratu načíst znovu
export const saveDraft = async (uid: string, d: Draft) => { await setLocal(draftKey(uid), JSON.stringify(d)); touchData(); };
export const clearDraft = async (uid: string) => { await setLocal(draftKey(uid), null); touchData(); };
