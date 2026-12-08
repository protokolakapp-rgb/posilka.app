import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';
import { reportError } from '../crashlog';
import { trError, tx } from './i18n';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';

/** true, pokud chybí .env.local s přístupem k Supabase */
export const supabaseMissing = !url || !key;

const TIMEOUT_MS = 20_000;
/** bezpečné požadavky: 2 pokusy po 12 s (když první visí na mrtvém spojení, druhý jde po novém) */
const FIRST_TRY_MS = 12_000;

/**
 * Funkce v databázi, které se NESMÍ samy opakovat (druhý pokus by mohl něco uložit dvakrát).
 * Ostatní RPC jen čtou, nebo dávají stejný výsledek i napodruhé.
 */
const NOT_REPEATABLE = new Set([
  'create_post', 'add_comment', 'create_group_challenge', 'invite_to_group_challenge', 'report_user', 'report_content',
  'create_challenge', 'send_kudos', 'mark_goal_done', 'propose_session', 'request_trainer', 'delete_my_account',
  'log_client_error', 'set_avatar', 'delete_post', 'delete_comment', 'delete_challenge', 'respond_friend_request',
  'respond_trainer_request', 'mod_resolve',
]);

function repeatable(input: RequestInfo | URL, init?: RequestInit) {
  const method = (init?.method ?? 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD') return true;
  const u = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const m = /\/rest\/v1\/rpc\/([a-z0-9_]+)/.exec(u);
  return method === 'POST' && !!m && !NOT_REPEATABLE.has(m[1]);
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
 * se proto po 12 s zkusí ještě jednou (dalších 12 s) na novém spojení. Uložení nového (trénink, příspěvek…) se neopakuje.
 */
const fetchWithTimeout: typeof fetch = async (input, init) => {
  const again = repeatable(input, init);
  const first = await attempt(input, init, again ? FIRST_TRY_MS : TIMEOUT_MS);
  if (first !== 'timeout') return first;
  const path = String(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url).replace(/^https?:\/\/[^/]+/, '').split('?')[0];
  reportError(new Error(`timeout ${again ? 12 : 20} s: ${(init?.method ?? 'GET').toUpperCase()} ${path}`), false, 'network');
  if (again) {
    const second = await attempt(input, init, FIRST_TRY_MS);   // celkem 24 s – zhruba jako dřív jeden pokus
    if (second !== 'timeout') return second;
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
