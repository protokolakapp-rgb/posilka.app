import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';
import { trError, tx } from './i18n';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';

/** true, pokud chybí .env.local s přístupem k Supabase */
export const supabaseMissing = !url || !key;

const TIMEOUT_MS = 20_000;

/** fetch s časovým limitem – bez něj by aplikace při špatném signálu čekala donekonečna */
const fetchWithTimeout: typeof fetch = (input, init) => {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  const outer = init?.signal;
  if (outer) {
    if (outer.aborted) ctrl.abort();
    else outer.addEventListener('abort', () => ctrl.abort());
  }
  return fetch(input, { ...init, signal: ctrl.signal }).finally(() => clearTimeout(timer));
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
  if (name === 'AbortError' || /aborted/i.test(msg)) return tx('Spojení trvá moc dlouho. Zkontroluj internet a zkus to znovu.');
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
