/**
 * Trenér jako role jednoho účtu (fáze 6, `20261215210000_trainer_role.sql`): Stát se trenérem, štítek Ověřený trenér,
 * Přestat být trenérem. Režim Sportovec / Trenér přepíná `useAdmin().setMode` (`src/lib/admin.tsx`).
 */
import { supabase } from './supabase';
import type { Profile } from './types';

export type TrainerState = {
  trainer: boolean; since: string | null; verified: boolean; code: string | null; listed: boolean; clients: number;
  request: { id: string; status: 'pending' | 'approved' | 'rejected'; reason: string | null; created_at: string } | null;
};

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data as T;
}

export const myTrainerState = () => rpc<TrainerState | null>('my_trainer_state');
export const trainerBecome = () => rpc<Profile>('trainer_become');
/** přestat být trenérem: klienti zůstanou bez trenéra, veřejný profil a štítek zmizí */
export const trainerStop = () => rpc<Profile>('switch_to_athlete');
export const trainerVerifyRequest = (note: string) => rpc<string>('trainer_verify_request', { p_note: note });
export const trainerVerifyCancel = () => rpc<void>('trainer_verify_cancel');
