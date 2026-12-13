import { tx } from '@/lib/i18n';
import { removeMedia } from '@/lib/media';
import type { MealItem } from '@/lib/meals';
import type { ReportReason } from '@/lib/social';
import { supabase } from '@/lib/supabase';
import type { Combat } from '@/lib/types';

export type ReactionKey = 'muscle' | 'fire' | 'clap' | 'trophy' | 'leg';
export const REACTIONS: { key: ReactionKey; emoji: string; label: string }[] = [
  { key: 'muscle', emoji: '💪', get label() { return tx('Síla'); } },
  { key: 'fire', emoji: '🔥', get label() { return tx('Oheň'); } },
  { key: 'clap', emoji: '👏', get label() { return tx('Potlesk'); } },
  { key: 'trophy', emoji: '🏆', get label() { return tx('Pohár'); } },
  { key: 'leg', emoji: '🦵', get label() { return tx('Nohy'); } },
];

export type WorkoutRef = {
  date: string; title: string; exercises: number; sets: number; tonnage: number;
  names: string[]; records: { name: string; weight: number }[];
  /** sportovní trénink (20261213090000_sport_workouts.sql) */
  kind?: 'strength' | 'sport'; sport?: string | null; rpe?: number | null; distance?: number | null; duration?: number | null; load?: number;
  combat?: Combat | null;
};
export type BadgeRef = { key: string; tier: number; tiers: number };
/** Kopie receptu v příspěvku; kcal a makra na 1 porci */
export type RecipeRef = {
  title: string; servings: number; note: string | null; items: MealItem[]; kcal: number; protein: number; carbs: number; fat: number; grams: number;
};

export type Post = {
  id: string; author_id: string; nick: string; name: string; avatar: string | null; photos: string[]; title?: string | null;
  kind: 'text' | 'workout' | 'badge' | 'recipe' | 'avatar'; body: string | null; ref: Partial<WorkoutRef & BadgeRef & RecipeRef & AvatarRef>;
  visibility: 'friends' | 'public' | 'group'; created_at: string; edited_at: string | null;
  /** příspěvek ve skupině */
  group_id?: string | null; group_name?: string | null;
  /** skryto moderátorem (vidí jen autor) */
  hidden: boolean;
  reactions: Partial<Record<ReactionKey, number>>; my_reaction: ReactionKey | null; comments: number; mine: boolean;
};

export type Comment = { id: string; author_id: string; nick: string; name: string; avatar: string | null; body: string; created_at: string; mine: boolean; can_delete: boolean };

export type ShareSuggestion = WorkoutRef & { workout_id: string };

export type ModItem = {
  target_kind: 'user' | 'post' | 'comment' | 'message'; target_id: string; target_user: string | null; nick: string | null; name: string | null;
  content: string | null; reasons: ReportReason[]; notes: string[]; reports: number; first_at: string; banned: boolean;
};

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data as T;
}

export const getFeed = (scope: 'friends' | 'public', before?: string | null) =>
  rpc<Post[]>('feed', { p_scope: scope, p_before: before ?? null, p_limit: 20 });
export const userPosts = (id: string) => rpc<Post[]>('user_posts', { p_user: id });
export const getPost = (id: string) => rpc<Post>('get_post', { p_id: id });
/** Snímek postavy v příspěvku (20261210210000_avatar_posts.sql) */
export type AvatarRef = { look: import('./avatar').Look; stage: number; form: 'fire' | 'normal' | 'rest' };

export const createPost = (p: { kind: Post['kind']; body: string; workoutId?: string | null; badge?: string | null; mealId?: string | null; groupId?: string | null; visibility: Post['visibility']; photos?: string[] }) =>
  rpc<string>('create_post', { p_kind: p.kind, p_body: p.body, p_workout: p.workoutId ?? null, p_badge: p.badge ?? null, p_visibility: p.visibility, p_photos: p.photos ?? [], p_meal: p.mealId ?? null, p_group: p.groupId ?? null });
/** Uložit si recept z příspěvku do svých uložených jídel */
export const saveRecipe = (postId: string) => rpc<string>('save_recipe', { p_post: postId });
/** Smaže příspěvek i jeho fotky z úložiště */
export async function deletePost(id: string) {
  const photos = await rpc<string[] | null>('delete_post', { p_id: id });
  await removeMedia(photos ?? []).catch(() => {});
}
export const modPostPhotos = (id: string) => rpc<string[] | null>('mod_post_photos', { p_id: id });
export const reactPost = (id: string, emoji: ReactionKey | null) => rpc<void>('react_post', { p_id: id, p_emoji: emoji });
export const getComments = (id: string) => rpc<Comment[]>('post_comments_list', { p_id: id });
export const addComment = (id: string, body: string) => rpc<string>('add_comment', { p_id: id, p_body: body });
export const deleteComment = (id: string) => rpc<void>('delete_comment', { p_id: id });
export const reportContent = (kind: 'post' | 'comment', id: string, reason: ReportReason, note: string) =>
  rpc<void>('report_content', { p_kind: kind, p_id: id, p_reason: reason, p_note: note });
export const shareSuggestion = () => rpc<ShareSuggestion | null>('share_suggestion');
export const amIAdmin = () => rpc<boolean>('am_i_admin');
export const modQueue = () => rpc<ModItem[]>('mod_queue');
export const modResolve = (kind: ModItem['target_kind'], id: string, action: 'dismiss' | 'hide' | 'ban', reason: string) =>
  rpc<void>('mod_resolve', { p_kind: kind, p_id: id, p_action: action, p_reason: reason });

/** Návrh textu příspěvku k tréninku – uživatel ho může přepsat, nic se nezveřejní samo */
export function workoutDraft(w: WorkoutRef): string {
  const rec = w.records.map(r => `${r.name} ${r.weight} kg`).join(', ');
  return rec ? tx('{title} hotovo 💪 Nový rekord: {rec}!', { title: w.title, rec }) : tx('{title} hotovo 💪', { title: w.title });
}
