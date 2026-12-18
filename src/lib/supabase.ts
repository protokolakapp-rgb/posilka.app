import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';
import { reportError } from '../crashlog';
import { touchData } from './dataVersion';
import { trError, tx } from './i18n';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';

/** true, pokud chybí .env.local s přístupem k Supabase */
export const supabaseMissing = !url || !key;
/** adresa Edge Function (pro odkazy, které otevírá prohlížeč – např. stažení exportu) */
export const functionUrl = (name: string) => `${url}/functions/v1/${name}`;

const TIMEOUT_MS = 20_000;
/** bezpečné požadavky: 2 pokusy po 12 s (když první visí na mrtvém spojení, druhý jde po novém) */
const FIRST_TRY_MS = 12_000;

/**
 * Funkce v databázi, které se SMÍ samy zopakovat: jen čtou, nebo dají napodruhé stejný výsledek
 * (označit přečtené, otevřít konverzaci, uložit push token…). Všechno ostatní se neopakuje:
 * druhý pokus by mohl uložit něco dvakrát (zpráva, skupina) nebo vrátit přepínač zpátky.
 * Nová čtecí funkce, která má po výpadku spojení zkusit štěstí znovu, se musí dopsat sem.
 */
const READS = new Set([
  'achievement_progress', 'admin_analytics', 'admin_gym_claims', 'admin_gyms_pending', 'admin_seasons', 'admin_stats', 'admin_users', 'am_i_admin', 'avatar_looks',
  'badge_rarity', 'class_session_get', 'client_challenges', 'dm_messages', 'dm_thread', 'dm_threads', 'dm_unread', 'feed', 'friends_activity',
  'get_post', 'get_trainer', 'group_challenge', 'group_challenges_list', 'group_feed', 'group_get', 'group_members_list', 'group_ranking',
  'group_requests_list', 'groups_list', 'gym_challenge_get', 'gym_challenges_list', 'gym_class_rules', 'gym_attendance_stats', 'gym_door_code', 'gym_door_settings', 'gym_events', 'gym_self_checkin_on', 'gym_plans_list', 'gym_member_rewards', 'gym_rewards_list', 'gym_issues_public', 'gym_issues_staff', 'gym_pt_free', 'gym_pt_staff', 'gym_pt_trainers', 'gym_classes_list', 'gym_dashboard', 'gym_detail', 'gym_live', 'gym_stats', 'gym_month_summary', 'gym_network', 'gym_branches', 'gym_web_settings', 'gym_trial', 'gym_trials_list', 'gym_members_at_risk', 'coach_client_programs', 'trainer_attention', 'workout_comments', 'my_coach_unseen', 'coach_packages', 'my_coach_templates', 'gym_member_get',
  'gym_members_list', 'gym_membership', 'gym_news_audience', 'gym_news_list', 'gym_reminders', 'gym_official', 'gym_ranking', 'gym_schedule', 'gym_team', 'gym_visits_today', 'gyms_map',
  'gyms_search', 'home_summary', 'leaderboard', 'mod_message_context', 'mod_post_photos', 'mod_queue', 'my_admin', 'my_blocks', 'my_class_standing', 'my_classes', 'my_gym_events', 'my_gym_rewards', 'my_vouchers', 'my_pt',
  'my_friends', 'my_gym_challenge', 'my_gym_news', 'my_gyms', 'my_memberships', 'my_trainer_state', 'my_quests', 'my_skills', 'my_timeline', 'my_titles', 'my_wallet',
  'nick_free', 'partner_interested', 'partner_list', 'person_belts', 'person_by_code', 'person_gym', 'person_profile', 'post_comments_list',
  'ranking', 'search_people', 'search_trainers', 'seasons_list', 'team_get', 'team_list', 'trainer_challenges', 'trainer_cities', 'user_posts',
  'weekly_recap'
]);

/** Zápisy, které napodruhé nic nezmění (nastaví stejnou hodnotu znovu) – smí se zopakovat */
const SAFE_WRITES = new Set([
  'dm_open', 'dm_read', 'mark_achievements_seen', 'refresh_achievements', 'register_push_token', 'unregister_push_token',
  'social_join', 'update_social_profile', 'set_nutrition_goals', 'set_body_profile', 'save_body_measures', 'set_home_gym',
  'set_title', 'set_ranking', 'set_avatar_look', 'workout_comments_seen',
]);

/** Zápisy, po kterých se data obrazovek nemusí načítat znovu (hlášení chyb, push token, přepočet odznaků) */
const QUIET = new Set(['log_client_error', 'register_push_token', 'unregister_push_token', 'refresh_achievements', 'mark_achievements_seen']);

/** Smí se požadavek po timeoutu zkusit znovu? GET ano, RPC jen ze seznamu, uložení do tabulky nikdy. */
function repeatable(input: RequestInfo | URL, init?: RequestInit) {
  const method = (init?.method ?? 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD') return true;
  const u = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const m = /\/rest\/v1\/rpc\/([a-z0-9_]+)/.exec(u);
  return method === 'POST' && !!m && (READS.has(m[1]) || SAFE_WRITES.has(m[1]));
}

/** Byl to zápis, po kterém můžou být data na obrazovkách stará? */
function changesData(input: RequestInfo | URL, init?: RequestInit) {
  const method = (init?.method ?? 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD') return false;
  const u = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (/\/auth\/v1\/|\/storage\/v1\/object\/sign\/|\/functions\/v1\/ares/.test(u)) return false;   // přihlášení, podepsané odkazy na fotky, ARES
  const m = /\/rest\/v1\/rpc\/([a-z0-9_]+)/.exec(u);
  return !m || !(READS.has(m[1]) || QUIET.has(m[1]));
}

/** Jeden pokus s časovým limitem; výsledek 'timeout', když vypršel náš limit (ne volající) */
async function attempt(input: RequestInfo | URL, init: RequestInit | undefined, ms: number): Promise<Response | 'timeout'> {
  const ctrl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; ctrl.abort(); }, ms);
  const outer = init?.signal;
  const onOuter = () => ctrl.abort();
  if (outer) {
    if (outer.aborted) ctrl.abort();
    else outer.addEventListener('abort', onOuter);
  }
  try {
    return await fetch(input, { ...init, signal: ctrl.signal });
  } catch (e) {
    if (timedOut) return 'timeout';
    throw e;
  } finally {
    clearTimeout(timer);
    outer?.removeEventListener('abort', onOuter);
  }
}

/**
 * fetch s časovým limitem – bez něj by aplikace při špatném signálu čekala donekonečna.
 * Po přepnutí Wi-Fi ↔ data může požadavek viset na starém (mrtvém) spojení: bezpečné požadavky
 * se proto po 12 s zkusí ještě jednou (dalších 12 s) na novém spojení. Uložení čehokoli (trénink, zpráva, příspěvek…) se neopakuje.
 */
const fetchWithTimeout: typeof fetch = async (input, init) => {
  const again = repeatable(input, init);
  const first = await attempt(input, init, again ? FIRST_TRY_MS : TIMEOUT_MS);
  if (first !== 'timeout') {
    if (first.ok && changesData(input, init)) touchData();
    return first;
  }
  const path = String(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url).replace(/^https?:\/\/[^/]+/, '').split('?')[0];
  reportError(new Error(`timeout ${again ? 12 : 20} s: ${(init?.method ?? 'GET').toUpperCase()} ${path}`), false, 'network');
  if (again) {
    const second = await attempt(input, init, FIRST_TRY_MS);   // celkem 24 s – zhruba jako dřív jeden pokus
    if (second !== 'timeout') {
      if (second.ok && changesData(input, init)) touchData();
      return second;
    }
  }
  const err = new Error('aborted: timeout');
  err.name = 'AbortError';
  throw err;
};

export const supabase = createClient(url || 'https://placeholder.supabase.co', key || 'placeholder', {
  auth: {
    // na webu použije supabase-js localStorage, v telefonu AsyncStorage
    ...(Platform.OS !== 'web' ? { storage: AsyncStorage } : {}),
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
  global: { fetch: fetchWithTimeout },
});

// Obnovování tokenu jen když je aplikace v popředí
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', state => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}

/** Lidsky čitelná chybová hláška z chyby Supabase */
export function errorText(e: unknown): string {
  const msg = (e as { message?: string })?.message ?? String(e);
  const name = (e as { name?: string })?.name;
  if (name === 'AbortError' || /aborted|canceled|cancelled/i.test(msg)) return tx('Spojení trvá moc dlouho. Zkontroluj internet a zkus to znovu.');
  if (/token has expired|otp.*(expired|invalid)|invalid.*otp/i.test(msg)) return tx('Kód nesedí nebo už vypršel. Pošli si nový.');
  if (/rate limit|only request this after|too many requests/i.test(msg)) return tx('Moc pokusů za sebou. Zkus to za chvíli znovu.');
  if (/should be different from the old password/i.test(msg)) return tx('Nové heslo musí být jiné než to staré.');
  if (/permission denied/i.test(msg)) return tx('Databáze to nepovolila ({msg}). Chybí oprávnění – dej vědět.', { msg: msg });
  const map: Record<string, string> = {
    'Invalid login credentials': tx('Špatný e-mail nebo heslo.'),
    'User already registered': tx('Tenhle e-mail už je zaregistrovaný.'),
    'Email not confirmed': tx('E-mail ještě není potvrzený – klikni na odkaz v e-mailu.'),
    'Password should be at least 6 characters.': tx('Heslo musí mít aspoň 6 znaků.'),
    'Failed to fetch': tx('Nepodařilo se spojit se serverem.'),
    'Network request failed': tx('Nepodařilo se spojit se serverem.'),
  };
  // hlášky z databáze jsou česky → do jazyka aplikace
  return map[msg] ?? trError(msg);
}
