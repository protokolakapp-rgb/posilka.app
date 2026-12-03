import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';

/** true, pokud chybí .env.local s přístupem k Supabase */
export const supabaseMissing = !url || !key;

export const supabase = createClient(url || 'https://placeholder.supabase.co', key || 'placeholder', {
  auth: {
    // na webu použije supabase-js localStorage, v telefonu AsyncStorage
    ...(Platform.OS !== 'web' ? { storage: AsyncStorage } : {}),
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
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
  const map: Record<string, string> = {
    'Invalid login credentials': 'Špatný e-mail nebo heslo.',
    'User already registered': 'Tenhle e-mail už je zaregistrovaný.',
    'Email not confirmed': 'E-mail ještě není potvrzený – klikni na odkaz v e-mailu.',
    'Password should be at least 6 characters.': 'Heslo musí mít aspoň 6 znaků.',
    'Failed to fetch': 'Nepodařilo se spojit se serverem.',
    'Network request failed': 'Nepodařilo se spojit se serverem.',
  };
  return map[msg] ?? msg;
}
