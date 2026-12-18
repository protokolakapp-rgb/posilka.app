/**
 * Trenér ↔ klient (modul `trainers`, `20261218130000_trainer_attention.sql`): kdo potřebuje pozornost
 * a soukromé komentáře u tréninku klienta.
 */
import { supabase } from './supabase';

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data as T;
}

export type AttentionItem =
  | { kind: 'reply'; n: number; workout_id: string }
  | { kind: 'idle'; days: number | null }
  | { kind: 'food'; days: number }
  | { kind: 'stall'; exercise: string; kg: number; weeks: number }
  | { kind: 'record'; exercise: string; kg: number };
export type Attention = { client: { id: string; name: string }; last_workout: string | null; items: AttentionItem[] };
/** klienti, kterým se vyplatí ozvat (nejdřív odpovědi, pak kdo necvičí) */
export const trainerAttention = () => rpc<Attention[]>('trainer_attention');

export type CoachComment = { id: string; body: string; created_at: string; mine: boolean; seen: boolean; author: { id: string; name: string } };
export type CoachThread = { can: boolean; trainer: { id: string; name: string } | null; items: CoachComment[] };
export const workoutComments = (workout: string) => rpc<CoachThread>('workout_comments', { p_workout: workout });
export const workoutCommentAdd = (workout: string, body: string) => rpc<string>('workout_comment_add', { p_workout: workout, p_body: body });
export const workoutCommentDelete = (id: string) => rpc<void>('workout_comment_delete', { p_id: id });
export const workoutCommentsSeen = (workout: string) => rpc<void>('workout_comments_seen', { p_workout: workout });
export type CoachUnseen = { workout_id: string; date: string; title: string; n: number };
/** klient: tréninky s nepřečteným komentářem trenéra */
export const myCoachUnseen = () => rpc<CoachUnseen[]>('my_coach_unseen');
