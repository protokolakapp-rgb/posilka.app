/**
 * Osobní tréninky s trenéry posilovny (modul `clubs`, `20261216220000_gym_personal_training.sql`).
 * Trenér z týmu ověřené posilovny nabídne délky a týdenní volné časy, člověk pošle žádost na volný začátek,
 * trenér potvrdí / odmítne. Platí se na místě.
 */
import type { PersonMini } from './clubs';
import { supabase } from './supabase';

export type PtStatus = 'pending' | 'confirmed' | 'declined' | 'cancelled' | 'expired';
export type PtWindow = { d: number; from: string; to: string };
export const PT_DURATIONS = [30, 45, 60, 90, 120] as const;
export const PT_LEAD = [2, 12, 24, 48] as const;
export const PT_CANCEL = [0, 6, 12, 24] as const;

export type PtTrainer = {
  trainer: PersonMini; durations: number[]; price: string | null; about: string | null;
  /** dny v týdnu (ISO 1–7), kdy má volné časy */
  days: number[]; lead_hours: number; cancel_hours: number; me: boolean;
};
export type PtFreeDay = { day: string; times: string[] };
export type PtBooking = {
  id: string; starts_at: string; duration_min: number; status: PtStatus; note: string | null; reason: string | null;
  attended: boolean | null; cancelled_by_me: boolean;
  gym: { id: string; name: string }; trainer: PersonMini;
  /** jen trenérovi a správci */
  user: PersonMini | null;
  mine: boolean; can_answer: boolean; can_attend: boolean; can_cancel: boolean; cancel_until: string | null;
};
export type PtOffer = {
  active: boolean; durations: number[]; price: string | null; about: string | null;
  lead_hours: number; cancel_hours: number; windows: PtWindow[];
};
export type PtStaff = { verified: boolean; offer: PtOffer | null; all: boolean; bookings: PtBooking[] };
export type MyPt = { bookings: PtBooking[]; requests: { gym: { id: string; name: string }; n: number }[] };

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data as T;
}

export const gymPtTrainers = (gym: string) => rpc<PtTrainer[]>('gym_pt_trainers', { p_gym: gym });
export const gymPtFree = (gym: string, trainer: string, duration: number) =>
  rpc<PtFreeDay[]>('gym_pt_free', { p_gym: gym, p_trainer: trainer, p_duration: duration });
export const gymPtBook = (gym: string, trainer: string, startsAt: string, duration: number, note: string) =>
  rpc<string>('gym_pt_book', { p_gym: gym, p_trainer: trainer, p_starts: startsAt, p_duration: duration, p_note: note.trim() || null });

let mine: Promise<MyPt> | null = null;
/** Moje tréninky + čekající žádosti (trenér); souběžná volání (Přehled, Lekce) se sloučí */
export const myPt = () => {
  mine ??= rpc<MyPt>('my_pt').finally(() => { mine = null; });
  return mine;
};
export const gymPtStaff = (gym: string) => rpc<PtStaff>('gym_pt_staff', { p_gym: gym });
export const gymPtOfferSave = (gym: string, o: PtOffer) => rpc<void>('gym_pt_offer_save', { p_gym: gym, p: o });
export const gymPtAnswer = (id: string, accept: boolean, reason?: string) =>
  rpc<void>('gym_pt_answer', { p_id: id, p_accept: accept, p_reason: reason?.trim() || null });
export const gymPtCancel = (id: string, reason?: string) => rpc<void>('gym_pt_cancel', { p_id: id, p_reason: reason?.trim() || null });
export const gymPtAttend = (id: string, attended: boolean | null) => rpc<void>('gym_pt_attend', { p_id: id, p_attended: attended });

/** Volné časy seřazené po dnech a začátcích, překryvy se kontrolují v databázi */
export const sortWindows = (w: PtWindow[]) => [...w].sort((a, b) => a.d - b.d || a.from.localeCompare(b.from));

/** „16:00“ → platný čas po čtvrthodinách */
export const validTime = (t: string) => /^([01]?\d|2[0-3]):(00|15|30|45)$/.test(t.trim());
export const normTime = (t: string) => t.trim().padStart(5, '0');
