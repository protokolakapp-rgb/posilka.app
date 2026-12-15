/**
 * Účty posiloven (modul `clubs`, plán `docs/ucty-posiloven.md`): převzetí posilovny s IČO, oficiální profil, štítek Ověřeno.
 * Všechno přes RPC v `20261215100000_clubs.sql`; IČO dohledá Edge Function `ares` (veřejný rejstřík ARES).
 */
import { supabase } from './supabase';

export { icoValid } from './ico';

export type GymRole = 'owner' | 'manager' | 'trainer';
export type ClaimStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

export type GymOfficial = {
  description: string | null; opening_hours: string | null; prices: string | null; phone: string | null; email: string | null;
  website: string | null; instagram: string | null; facebook: string | null; company: string | null; ico: string | null;
  verified_at: string; updated_at: string;
};
export type GymOfficialState = {
  official: GymOfficial | null;
  my_role: GymRole | null;
  my_claim: { id: string; status: ClaimStatus; reason: string | null; created_at: string } | null;
  can_claim: boolean;
};
export type MyGyms = {
  staff: { id: string; name: string; city: string | null; role: GymRole; verified: boolean }[];
  claims: { id: string; gym: { id: string; name: string; city: string | null }; status: ClaimStatus; reason: string | null; created_at: string }[];
};
export type AresResult = { found: false; ico: string } | {
  found: true; ico: string; name: string | null; address: string | null; active: boolean; since: string | null;
};
export type AdminClaim = {
  id: string; relation: 'owner' | 'operator'; ico: string; company: string | null; contact: string; note: string | null; created_at: string;
  gym: { id: string; name: string; city: string | null; street: string | null; website: string | null; status: string; source: string };
  user: { id: string; name: string; nick: string | null; email: string | null };
  managers: { name: string; role: GymRole }[];
  others: number;
};
export type ProfileFields = Pick<GymOfficial, 'description' | 'opening_hours' | 'prices' | 'phone' | 'email' | 'website' | 'instagram' | 'facebook'>;

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data as T;
}

export const gymOfficial = (id: string) => rpc<GymOfficialState>('gym_official', { p_id: id });
export const myGyms = () => rpc<MyGyms>('my_gyms');
export const gymClaimCreate = (c: { gym: string; relation: 'owner' | 'operator'; ico: string; company: string | null; contact: string; note: string }) =>
  rpc<string>('gym_claim_create', { p_gym: c.gym, p_relation: c.relation, p_ico: c.ico, p_company: c.company, p_contact: c.contact, p_note: c.note });
export const gymClaimCancel = (id: string) => rpc<void>('gym_claim_cancel', { p_id: id });
export const gymProfileSave = (gym: string, p: ProfileFields) => rpc<void>('gym_profile_save', { p_gym: gym, p });
export const adminGymClaims = () => rpc<AdminClaim[]>('admin_gym_claims');
export const adminGymClaimDecide = (id: string, ok: boolean, reason?: string) =>
  rpc<void>('admin_gym_claim_decide', { p_id: id, p_ok: ok, p_reason: reason ?? null });

/** Firma podle IČO z ARES (přes Edge Function – ARES nemá CORS a z aplikace by šel jen nativně) */
export async function aresLookup(ico: string): Promise<AresResult> {
  const { data, error } = await supabase.functions.invoke('ares', { body: { ico: ico.replace(/\s/g, '') } });
  if (error) {
    // chybová hláška z funkce je česky v těle odpovědi
    const ctx = (error as { context?: Response }).context;
    const msg = ctx && typeof ctx.json === 'function' ? await ctx.json().then((j: { error?: string }) => j.error, () => null) : null;
    throw new Error(msg || 'ARES teď neodpovídá, zkus to za chvíli.');
  }
  return data as AresResult;
}
