/** Skupiny (fáze 7a) – 20261209230000_groups.sql. Všechno přes funkce v databázi. */
import type Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import type { Post } from './feed';
import { tx } from './i18n';
import type { RankCategory, RankPeriod, RankRow } from './competitions';
import type { ReportReason } from './social';
import { supabase } from './supabase';

export type GroupKind = 'public' | 'private';
export type GroupRole = 'owner' | 'admin' | 'member';
export type Group = {
  id: string; name: string; about: string | null; kind: GroupKind; icon: GroupIcon; created_at: string;
  members: number; role: GroupRole | null; ranking: boolean | null; hidden: boolean; invite_code: string | null;
  /** čeká moje žádost o vstup */
  requested: boolean;
  /** čekající žádosti (jen pro správce) */
  requests: number | null;
};
export type GroupRequest = { id: string; name: string; nick: string | null; avatar: string | null; created_at: string };
export type GroupMember = { id: string; name: string; nick: string | null; avatar: string | null; role: GroupRole; joined_at: string; me: boolean };

export const GROUP_ICONS = ['barbell', 'fitness', 'bicycle', 'walk', 'heart', 'flame', 'trophy', 'people', 'nutrition', 'body', 'water', 'flash'] as const;
export type GroupIcon = (typeof GROUP_ICONS)[number] & ComponentProps<typeof Ionicons>['name'];

export const roleName = (r: GroupRole) => (r === 'owner' ? tx('zakladatel') : r === 'admin' ? tx('správce') : tx('člen'));

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data as T;
}

export const groupsList = (q?: string) => rpc<Group[]>('groups_list', { p_q: q ?? null });
export const groupGet = (id: string) => rpc<Group>('group_get', { p_id: id });
export const createGroup = (g: { name: string; about: string; kind: GroupKind; icon: string }) =>
  rpc<string>('create_group', { p_name: g.name, p_about: g.about, p_kind: g.kind, p_icon: g.icon });
export const updateGroup = (id: string, g: { name: string; about: string; kind: GroupKind; icon: string }) =>
  rpc<void>('update_group', { p_id: id, p_name: g.name, p_about: g.about, p_kind: g.kind, p_icon: g.icon });
export const deleteGroup = (id: string) => rpc<void>('delete_group', { p_id: id });
export const joinGroup = (id: string) => rpc<void>('group_join', { p_id: id });
/** Kód pozvánky: veřejná → člen hned, soukromá → žádost čeká na správce */
export const joinGroupByCode = (code: string) => rpc<{ id: string; status: 'member' | 'requested' }>('group_join_code', { p_code: code });
export const cancelGroupRequest = (id: string) => rpc<void>('group_cancel_request', { p_group: id });
export const groupRequests = (id: string) => rpc<GroupRequest[]>('group_requests_list', { p_group: id });
export const answerGroupRequest = (group: string, user: string, accept: boolean) =>
  rpc<void>('group_request_answer', { p_group: group, p_user: user, p_accept: accept });
export const leaveGroup = (id: string) => rpc<void>('group_leave', { p_id: id });
export const groupMembers = (id: string) => rpc<GroupMember[]>('group_members_list', { p_id: id });
export const setGroupRole = (group: string, user: string, role: 'admin' | 'member') => rpc<void>('group_set_role', { p_group: group, p_user: user, p_role: role });
export const kickMember = (group: string, user: string) => rpc<void>('group_kick', { p_group: group, p_user: user });
export const setGroupRanking = (group: string, on: boolean) => rpc<void>('group_set_ranking', { p_group: group, p_on: on });
export const newGroupCode = (group: string) => rpc<string>('group_new_code', { p_group: group });
export const groupFeed = (group: string, before?: string) => rpc<Post[]>('group_feed', { p_group: group, p_before: before ?? null });
export const groupRanking = (group: string, period: Exclude<RankPeriod, 'season'>, category: RankCategory) =>
  rpc<RankRow[]>('group_ranking', { p_group: group, p_period: period, p_category: category });
export const reportGroup = (id: string, reason: ReportReason, note: string) =>
  rpc<void>('report_content', { p_kind: 'group', p_id: id, p_reason: reason, p_note: note });

/** Pozvánka do skupiny (sdílení zprávy) */
export const inviteText = (g: Pick<Group, 'name' | 'invite_code'>) =>
  tx('Přidej se ke skupině „{name}“ v aplikaci Posilka: Komunita → Skupiny → Mám kód → {code}', { name: g.name, code: g.invite_code ?? '' });
