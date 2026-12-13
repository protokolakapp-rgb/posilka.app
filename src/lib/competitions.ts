import { fmtNum } from '@/lib/format';
import { tn, tx } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';

/** Výzvy mezi přáteli a žebříčky přátel / celé Posilky (fáze 4a). Počítá databáze. */

export type GcMetric = 'workouts' | 'active_days' | 'food_days' | 'water_days' | 'protein_days' | 'tonnage' | 'load' | 'minutes';

export const GC_METRICS: { key: GcMetric; label: string; amount: (v: number) => string; hint: string }[] = [
  { key: 'workouts', get label() { return tx('Tréninky'); }, amount: v => tn(v, 'trénink|tréninky|tréninků'), get hint() { return tx('zapsané tréninky'); } },
  { key: 'active_days', get label() { return tx('Aktivní dny'); }, amount: v => tn(v, '{n} aktivní den|{n} aktivní dny|{n} aktivních dní'), get hint() { return tx('dny s tréninkem, jídlem nebo vážením'); } },
  { key: 'food_days', get label() { return tx('Jídlo'); }, amount: v => tn(v, '{n} den se zapsaným jídlem|{n} dny se zapsaným jídlem|{n} dní se zapsaným jídlem'), get hint() { return tx('dny se zapsaným jídlem'); } },
  { key: 'water_days', get label() { return tx('Voda'); }, amount: v => tn(v, '{n} den se splněnou vodou|{n} dny se splněnou vodou|{n} dní se splněnou vodou'), get hint() { return tx('dny se splněným cílem vody (každý podle svého cíle)'); } },
  { key: 'protein_days', get label() { return tx('Bílkoviny'); }, amount: v => tn(v, '{n} den se splněnými bílkovinami|{n} dny se splněnými bílkovinami|{n} dní se splněnými bílkovinami'), get hint() { return tx('dny se splněným cílem bílkovin (každý podle svého cíle)'); } },
  { key: 'tonnage', get label() { return tx('Tuny'); }, amount: v => `${fmtNum(v / 1000)} t`, get hint() { return tx('zvednuto celkem (série × opakování × kg)'); } },
  { key: 'load', get label() { return tx('Zátěž'); }, amount: v => tx('zátěž {n}', { n: fmtNum(v) }), get hint() { return tx('minuty × náročnost 1–10 ze všech tréninků – férové pro každý sport'); } },
  { key: 'minutes', get label() { return tx('Minuty'); }, amount: v => `${fmtNum(v)} min`, get hint() { return tx('minuty tréninku (posilování i sport)'); } },
];
/** Sezóny zatím umí jen původní metriky */
export const SEASON_METRICS = () => GC_METRICS.filter(m => m.key !== 'load' && m.key !== 'minutes');
export const gcMetric = (m: GcMetric) => GC_METRICS.find(x => x.key === m) ?? GC_METRICS[0];
export const gcProgress = (m: GcMetric, value: number, target: number) =>
  m === 'tonnage' ? `${fmtNum(Math.min(value, target) / 1000)} / ${fmtNum(target / 1000)} t` : `${Math.min(value, target)} / ${target}`;
export const gcValue = (m: GcMetric, value: number) => (m === 'tonnage' ? `${fmtNum(Math.round(value / 100) / 10)} t` : fmtNum(value));

export type GroupChallenge = {
  id: string; title: string; metric: GcMetric; target: number; starts_on: string; ends_on: string; visibility: 'friends' | 'public';
  creator_id: string; creator_nick: string; creator_name: string; joined: number; done: number;
  my_status: 'invited' | 'joined' | null; my_value: number | null; my_done: boolean | null; mine: boolean;
};
export type GcMember = {
  id: string; nick: string; name: string; avatar: string | null; status: 'invited' | 'joined';
  completed_at: string | null; value: number | null; me: boolean;
};
export type GroupChallengeDetail = GroupChallenge & { members: GcMember[] };

export type RankScope = 'friends' | 'public';
export type RankPeriod = 'week' | 'month' | 'season';
export type RankCategory = 'xp' | 'workouts' | 'active_days' | 'progress' | 'load';
export type RankRow = { rank: number; user_id: string; nick: string; name: string; avatar: string | null; value: number; me: boolean; title?: string | null };

export const RANK_CATEGORIES: { value: RankCategory; label: string; hint: string }[] = [
  { value: 'xp', get label() { return tx('XP'); }, get hint() { return tx('body za tréninky, jídlo, odznaky, úkoly a výzvy'); } },
  { value: 'workouts', get label() { return tx('Tréninky'); }, get hint() { return tx('počet zapsaných tréninků'); } },
  { value: 'active_days', get label() { return tx('Pravidelnost'); }, get hint() { return tx('dny s tréninkem, jídlem nebo vážením'); } },
  { value: 'load', get label() { return tx('Zátěž'); }, get hint() { return tx('minuty × náročnost ze všech tréninků – posilování i sport'); } },
  { value: 'progress', get label() { return tx('Zlepšení'); }, get hint() { return tx('o kolik % zvedáš víc (tuny za den) než v minulém období – šanci má i začátečník'); } },
];

export const rankValue = (c: RankCategory, v: number) =>
  c === 'xp' ? `${fmtNum(v)} XP` : c === 'progress' ? `${v > 0 ? '+' : ''}${fmtNum(v)} %` : c === 'active_days' ? tn(v, '{n} den|{n} dny|{n} dní') : String(v);

/** Šablony výzev (název, co se počítá, cíl, dní) */
export const GC_TEMPLATES: { label: string; title: string; metric: GcMetric; target: number; days: number }[] = [
  { get label() { return tx('3 tréninky týdně'); }, get title() { return tx('3 tréninky za týden'); }, metric: 'workouts', target: 3, days: 7 },
  { get label() { return tx('20 tréninků'); }, get title() { return tx('20 tréninků za 6 týdnů'); }, metric: 'workouts', target: 20, days: 42 },
  { get label() { return tx('30 aktivních dní'); }, get title() { return tx('30 dní v pohybu'); }, metric: 'active_days', target: 30, days: 30 },
  { get label() { return tx('Jídlo 14 dní'); }, get title() { return tx('Zapisuj jídlo 14 dní'); }, metric: 'food_days', target: 14, days: 14 },
  { get label() { return tx('10 tun'); }, get title() { return tx('10 tun za měsíc'); }, metric: 'tonnage', target: 10000, days: 30 },
];

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data as T;
}
const num = <T extends { target: number }>(c: T): T => ({ ...c, target: Number(c.target) });

export const listGroupChallenges = async (scope: 'mine' | 'friends' | 'public') =>
  (await rpc<GroupChallenge[]>('group_challenges_list', { p_scope: scope })).map(num);
export const getGroupChallenge = async (id: string) => num(await rpc<GroupChallengeDetail>('group_challenge', { p_id: id }));
export const createGroupChallenge = (c: { title: string; metric: GcMetric; target: number; starts: string; days: number; visibility: 'friends' | 'public'; invite: string[] }) =>
  rpc<string>('create_group_challenge', { p_title: c.title, p_metric: c.metric, p_target: c.target, p_starts: c.starts, p_days: c.days, p_visibility: c.visibility, p_invite: c.invite });
export const inviteToGroupChallenge = (id: string, invite: string[]) => rpc<number>('invite_to_group_challenge', { p_id: id, p_invite: invite });
export const joinGroupChallenge = (id: string) => rpc<void>('join_group_challenge', { p_id: id });
export const leaveGroupChallenge = (id: string) => rpc<void>('leave_group_challenge', { p_id: id });
export const setRanking = (v: 'off' | RankScope) => rpc<void>('set_ranking', { p_value: v });
export const getRanking = async (scope: RankScope, period: RankPeriod, category: RankCategory) =>
  (await rpc<RankRow[]>('ranking', { p_scope: scope, p_period: period, p_category: category })).map(r => ({ ...r, value: Number(r.value) }));
