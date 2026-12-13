/** „Hledám parťáka“ ve skupině (fáze 7b) – 20261210110000_partners.sql */
import type Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { tx } from './i18n';
import { supabase } from './supabase';

export type PartnerActivity = 'gym' | 'run' | 'bike' | 'swim' | 'home' | 'calisthenics' | 'sparring' | 'other';
export type PartnerTime = 'morning' | 'afternoon' | 'evening';
export type PartnerLevel = 'beginner' | 'intermediate' | 'advanced' | 'any';
export type PartnerAd = {
  id: string; group_id: string; activity: PartnerActivity; days: number[]; times: PartnerTime[]; place: string | null;
  level: PartnerLevel; note: string | null; created_at: string; expires_at: string;
  author: { id: string; name: string; nick: string | null; avatar: string | null };
  mine: boolean; interested: number; my_interest: boolean; can_close: boolean;
  /** inzerát v konkrétní posilovně */
  gym?: { id: string; name: string; city: string | null } | null;
};
export type PartnerFan = { id: string; name: string; nick: string | null; avatar: string | null; note: string | null; created_at: string; relation: string };

type IconName = ComponentProps<typeof Ionicons>['name'];
export const ACTIVITIES: { key: PartnerActivity; icon: IconName; label: string }[] = [
  { key: 'gym', icon: 'barbell', get label() { return tx('Posilovna'); } },
  { key: 'run', icon: 'walk', get label() { return tx('Běh'); } },
  { key: 'bike', icon: 'bicycle', get label() { return tx('Kolo'); } },
  { key: 'swim', icon: 'water', get label() { return tx('Plavání'); } },
  { key: 'calisthenics', icon: 'body', get label() { return tx('Kalistenika'); } },
  { key: 'home', icon: 'home', get label() { return tx('Doma / venku'); } },
  { key: 'sparring', icon: 'hand-left', get label() { return tx('Sparing'); } },
  { key: 'other', icon: 'ellipsis-horizontal', get label() { return tx('Jiné'); } },
];
export const activity = (k: PartnerActivity) => ACTIVITIES.find(a => a.key === k) ?? ACTIVITIES[ACTIVITIES.length - 1];
export const TIMES: { key: PartnerTime; label: string }[] = [
  { key: 'morning', get label() { return tx('ráno'); } }, { key: 'afternoon', get label() { return tx('odpoledne'); } }, { key: 'evening', get label() { return tx('večer'); } },
];
export const LEVELS_P: { key: PartnerLevel; label: string }[] = [
  { key: 'any', get label() { return tx('Je mi to jedno'); } }, { key: 'beginner', get label() { return tx('Začátečník'); } },
  { key: 'intermediate', get label() { return tx('Mírně pokročilý'); } }, { key: 'advanced', get label() { return tx('Pokročilý'); } },
];

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data as T;
}
export const partnerList = (group: string) => rpc<PartnerAd[]>('partner_list', { p_group: group });
export const partnerCreate = (p: { group: string; activity: PartnerActivity; days: number[]; times: PartnerTime[]; place: string; level: PartnerLevel; note: string; gym?: string | null }) =>
  rpc<string>('partner_create', { p_group: p.group, p_activity: p.activity, p_days: p.days, p_times: p.times, p_place: p.place, p_level: p.level, p_note: p.note, ...(p.gym ? { p_gym: p.gym } : {}) });
export const partnerClose = (id: string) => rpc<void>('partner_close', { p_id: id });
export const partnerInterest = (id: string, note: string) => rpc<boolean>('partner_interest_toggle', { p_id: id, p_note: note });
export const partnerInterested = (id: string) => rpc<PartnerFan[]>('partner_interested', { p_id: id });
