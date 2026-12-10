import { supabase } from '@/lib/supabase';
import { tx } from '@/lib/i18n';

/** Vztah ze strany přihlášeného: já / přítel / žádost mi / žádost ode mě / nic */
export type Relation = 'me' | 'friend' | 'incoming' | 'outgoing' | 'none';
export type PrivacyItem = 'level' | 'badges' | 'workouts' | 'weight' | 'gym';
export type PrivacyValue = 'public' | 'friends' | 'me';
export type Privacy = Record<PrivacyItem, PrivacyValue>;

export type Person = { id: string; nick: string; name: string; relation: Relation; xp: number | null; since?: string | null; avatar?: string | null };

export type PersonProfile = {
  id: string; nick: string; name: string; about: string | null; relation: Relation; friends: number; avatar: string | null; title?: string | null;
  /** položky, které přihlášený nevidí (soukromí) */
  hidden: PrivacyItem[];
  // jen u vlastního profilu
  friend_code?: string | null; privacy?: Privacy | null; discoverable?: boolean | null;
  xp?: { total: number; month: number };
  badges?: { key: string; tier: number; tiers: number; earned_at: string }[];
  workouts?: {
    total: number; last30: number;
    recent: { date: string; title: string; exercises: number; tonnage: number }[];
    records: { name: string; weight: number; reps: number; date: string }[];
  };
  weight?: { latest: number | null; date: string | null; first: number | null; target: number | null } | null;
};

export const PRIVACY_ITEMS: { key: PrivacyItem; label: string }[] = [
  { key: 'level', get label() { return tx('Úroveň a XP'); } },
  { key: 'badges', get label() { return tx('Odznaky'); } },
  { key: 'workouts', get label() { return tx('Tréninky a rekordy'); } },
  { key: 'weight', get label() { return tx('Váha'); } },
  { key: 'gym', get label() { return tx('Moje posilovna'); } },
];

export const privacyOptions = (): { value: PrivacyValue; label: string }[] => [
  { value: 'public', label: tx('Všichni') },
  { value: 'friends', label: tx('Přátelé') },
  { value: 'me', label: tx('Jen já') },
];

export const DEFAULT_PRIVACY: Privacy = { level: 'public', badges: 'friends', workouts: 'friends', weight: 'me', gym: 'friends' };

export type ReportReason = 'spam' | 'harassment' | 'inappropriate' | 'fake' | 'other';
export const reportReasons = (): { value: ReportReason; label: string }[] => [
  { value: 'harassment', label: tx('Obtěžování nebo urážky') },
  { value: 'inappropriate', label: tx('Nevhodný obsah') },
  { value: 'spam', label: tx('Spam nebo reklama') },
  { value: 'fake', label: tx('Falešný účet') },
  { value: 'other', label: tx('Něco jiného') },
];

/** Přezdívka: 3–20 znaků, malá písmena bez diakritiky, číslice, tečka, podtržítko, na začátku písmeno */
export const cleanNick = (s: string) => s.trim().replace(/^@/, '').toLowerCase();
export const nickValid = (s: string) => /^[a-z][a-z0-9_.]{2,19}$/.test(cleanNick(s));

export const friendQrValue = (code: string) => `posilka://pritel/${code}`;
/** Kód přítele z QR (posilka://pritel/ABCD2345) nebo opsaný 8místný kód */
export function parseFriendCode(text: string): string | null {
  const t = text.trim();
  const m = t.match(/^posilka:\/\/pritel\/([A-Z0-9]{8})$/i) ?? t.match(/^([A-Z0-9]{8})$/i);
  return m ? m[1].toUpperCase() : null;
}

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data as T;
}

export const nickFree = (nick: string) => rpc<boolean>('nick_free', { p_nick: nick });
export const socialJoin = (nick: string, confirm: boolean) => rpc<string>('social_join', { p_nick: nick, p_confirm: confirm });
export const updateSocialProfile = (p: { nick: string; about: string; privacy: Privacy; discoverable: boolean }) =>
  rpc<void>('update_social_profile', { p_nick: p.nick, p_bio: p.about, p_privacy: p.privacy, p_discoverable: p.discoverable });
export const searchPeople = (q: string) => rpc<Person[]>('search_people', { p_q: q });
export const personByCode = (code: string) => rpc<string>('person_by_code', { p_code: code });
export const myFriends = () => rpc<Person[]>('my_friends');
export const personProfile = (id: string) => rpc<PersonProfile>('person_profile', { p_id: id });
export const sendFriendRequest = (id: string) => rpc<Relation>('send_friend_request', { p_to: id });
export const respondFriendRequest = (id: string, accept: boolean) => rpc<Relation>('respond_friend_request', { p_from: id, p_accept: accept });
export const cancelFriendRequest = (id: string) => rpc<void>('cancel_friend_request', { p_to: id });
export const unfriend = (id: string) => rpc<void>('unfriend', { p_other: id });
export const blockUser = (id: string) => rpc<void>('block_user', { p_id: id });
export const unblockUser = (id: string) => rpc<void>('unblock_user', { p_id: id });
/** Nastaví fotku profilu (null = odebrat); vrátí předchozí cestu ke smazání */
export const setAvatar = (path: string | null) => rpc<string | null>('set_avatar', { p_path: path });
export const myBlocks = () => rpc<{ id: string; nick: string; name: string }[]>('my_blocks');
export const reportUser = (id: string, reason: ReportReason, note: string) =>
  rpc<void>('report_user', { p_id: id, p_reason: reason, p_note: note });

/** Aktivita přátel za 14 dní (tréninky s rekordy, odznaky) – jen co dovolí jejich soukromí */
export type Activity = {
  user_id: string; nick: string; name: string; at: string;
} & (
  | { kind: 'workout'; data: { date: string; title: string; exercises: number; tonnage: number; records: { name: string; weight: number }[] } }
  | { kind: 'badge'; data: { key: string; tier: number; tiers: number } }
);
export const friendsActivity = (limit = 15) => rpc<Activity[]>('friends_activity', { p_limit: limit });

/** Smaže přihlášený účet se vším obsahem (potvrzení „smazat“ posílá aplikace až po opsání slova) */
export const deleteMyAccount = () => rpc<void>('delete_my_account', { p_confirm: 'smazat' });
