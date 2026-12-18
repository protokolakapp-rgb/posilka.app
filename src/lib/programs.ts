/** Programy na víc týdnů – data (tabulka `training_programs`, jen vlastník). Logika postupu je v `program.ts`. */
import type { ProgDay, Program, ProgState } from './program';
import { supabase } from './supabase';

const COLS = 'id, name, days, increment, deload_every, deload_pct, state, active, created_at, updated_at';

export async function listPrograms() {
  const { data, error } = await supabase.from('training_programs').select(COLS).order('active', { ascending: false }).order('updated_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as Program[];
}
export async function getProgram(id: string) {
  const { data, error } = await supabase.from('training_programs').select(COLS).eq('id', id).maybeSingle();
  if (error) throw error;
  return data as Program | null;
}
export type ProgramInput = { name: string; days: ProgDay[]; increment: number; deload_every: number; deload_pct?: number; state: ProgState; active?: boolean };
export async function createProgram(p: ProgramInput) {
  const { data, error } = await supabase.from('training_programs').insert({ deload_pct: 90, active: true, ...p, name: p.name.trim() }).select('id').single();
  if (error) throw error;
  return (data as { id: string }).id;
}
export async function updateProgram(id: string, p: Partial<ProgramInput>) {
  const { error } = await supabase.from('training_programs').update(p).eq('id', id);
  if (error) throw error;
}
export async function deleteProgram(id: string) {
  const { error } = await supabase.from('training_programs').delete().eq('id', id);
  if (error) throw error;
}
