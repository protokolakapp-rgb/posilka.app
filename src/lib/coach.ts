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
  | { kind: 'record'; exercise: string; kg: number }
  | { kind: 'owes'; amount: number }
  | { kind: 'package'; left: number };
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

// ---------- balíčky tréninků a šablona od trenéra (20261218150000_trainer_packages.sql) ----------
export type CoachPackage = {
  id: string; title: string; sessions_total: number; price: number | null; valid_until: string | null; note: string | null;
  created_at: string; closed: boolean; used: number; left: number; paid: number; owed: number | null; expired: boolean;
  uses: { id: string; at: string; session: boolean }[]; payments: { id: string; amount: number; paid_on: string; note: string | null }[];
};
/** bez `client` = moje balíčky u mého trenéra (klient) */
export const coachPackages = (client?: string) => rpc<CoachPackage[]>('coach_packages', { p_client: client ?? null });
export type PackageInput = { title: string; sessions: number; price?: number | null; paid?: number | null; valid_until?: string | null; note?: string };
export const coachPackageSave = (client: string, p: PackageInput) => rpc<string>('coach_package_save', { p_client: client, p });
/** +1 = odečíst trénink, −1 = vrátit poslední */
export const coachPackageUse = (pkg: string, delta: 1 | -1 = 1) => rpc<CoachPackage>('coach_package_use', { p_package: pkg, p_delta: delta });
export const coachPaymentAdd = (pkg: string, amount: number, note?: string) => rpc<void>('coach_payment_add', { p_package: pkg, p_amount: amount, p_note: note ?? null });
export const coachPaymentDelete = (id: string) => rpc<void>('coach_payment_delete', { p_id: id });
export const coachPackageClose = (pkg: string, close = true) => rpc<void>('coach_package_close', { p_package: pkg, p_close: close });
export const coachTemplateSend = (client: string, template: string, note?: string) =>
  rpc<string>('coach_template_send', { p_client: client, p_template: template, p_note: note ?? null });
export type CoachTemplate = { id: string; name: string; note: string | null; trainer: string; created_at: string };
/** klient: šablony od trenéra za 14 dní, které ještě nespustil */
export const myCoachTemplates = () => rpc<CoachTemplate[]>('my_coach_templates');
/** „3 000 Kč“ */
export const money = (n: number | null | undefined, fmt: (v: number) => string) => `${fmt(Math.round(Number(n ?? 0)))} Kč`;
