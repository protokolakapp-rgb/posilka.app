/**
 * Hlášení chyb aplikace do Supabase (tabulka client_errors), aby šlo zjistit, proč aplikace v telefonu
 * nenaběhne. Načítá se jako úplně první (index.js), ještě před routerem a ostatními moduly,
 * a nepoužívá supabase-js – jen fetch s veřejným klíčem.
 */
import { Platform } from 'react-native';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';
let sent = 0;

function version() {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Updates = require('expo-updates');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Constants = require('expo-constants').default;
    return `${Constants.expoConfig?.version ?? '?'} · ${Updates.updateId?.slice(0, 8) ?? 'z instalace'} · ${Platform.OS} ${Platform.Version}`;
  } catch {
    return `${Platform.OS} ${Platform.Version}`;
  }
}

/** Pošle chybu do databáze (nejvýš 5 za spuštění). Nikdy nevyhodí výjimku. */
export function reportError(e: unknown, fatal: boolean, where: string) {
  try {
    if (!url || !key || Platform.OS === 'web' || sent >= 5) return;
    sent++;
    const err = e instanceof Error ? e : new Error(typeof e === 'string' ? e : JSON.stringify(e));
    fetch(`${url}/rest/v1/rpc/log_client_error`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        p_message: `${err.name}: ${err.message}`.slice(0, 1000),
        p_stack: (err.stack ?? '').slice(0, 4000),
        p_fatal: fatal,
        p_where: where,
        p_version: version(),
      }),
    }).catch(() => {});
  } catch {
    // hlášení chyb nesmí samo způsobit chybu
  }
}

type Handler = (error: unknown, isFatal?: boolean) => void;
const g = globalThis as unknown as {
  ErrorUtils?: { getGlobalHandler: () => Handler; setGlobalHandler: (h: Handler) => void };
  HermesInternal?: { enablePromiseRejectionTracker?: (o: { allRejections: boolean; onUnhandled: (id: number, e: unknown) => void }) => void };
};

if (Platform.OS !== 'web' && g.ErrorUtils) {
  const prev = g.ErrorUtils.getGlobalHandler();
  g.ErrorUtils.setGlobalHandler((error, isFatal) => {
    reportError(error, !!isFatal, 'global');
    // u fatální chyby počkat, ať hlášení stihne odejít, než aplikace spadne
    if (isFatal) setTimeout(() => prev(error, isFatal), 4000);
    else prev(error, isFatal);
  });
  try {
    g.HermesInternal?.enablePromiseRejectionTracker?.({ allRejections: true, onUnhandled: (_id, e) => reportError(e, false, 'promise') });
  } catch { /* nevadí */ }
}
