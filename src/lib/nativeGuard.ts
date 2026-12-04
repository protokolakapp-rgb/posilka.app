import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { reportError } from '../crashlog';

/**
 * Pojistka pro nativní části (Health Connect, upozornění), které můžou shodit celou aplikaci
 * mimo JavaScript – takovou chybu crashlog nezachytí.
 *
 * Před voláním se zapíše „rozpracováno: <název>“, po dokončení se smaže. Když aplikace spadne uprostřed,
 * záznam zůstane: při dalším spuštění se pád nahlásí do client_errors a tahle část se v telefonu vypne,
 * aby aplikace znovu naběhla. Vypnutí platí do další verze aplikace (klíč obsahuje verzi JS).
 */

const P = 'posilka:native-pending:';
const D = 'posilka:native-disabled:';
const RUN = 'posilka:native-run';

const disabled = new Set<string>();
let ready: Promise<void> | null = null;

/** Při startu: najít nedokončená volání z minulého spuštění, nahlásit je a vypnout. */
export function checkPreviousRun(build: string) {
  ready ??= (async () => {
    if (Platform.OS === 'web') return;
    try {
      const keys = await AsyncStorage.getAllKeys();
      const pending = keys.filter(k => k.startsWith(P));
      if (pending.length) {
        const names = pending.map(k => k.slice(P.length));
        const run = await AsyncStorage.getItem(RUN);
        reportError(new Error(`Aplikace spadla během: ${names.join(', ')} (běželo ${run ?? '?'})`), true, 'native-crash');
        await AsyncStorage.multiSet(names.map(n => [`${D}${n}`, build]));
        await AsyncStorage.multiRemove(pending);
      }
      for (const k of keys.filter(k => k.startsWith(D))) {
        if ((await AsyncStorage.getItem(k)) === build) disabled.add(k.slice(D.length));
        else await AsyncStorage.removeItem(k);   // nová verze aplikace → zkusit znovu
      }
      await AsyncStorage.setItem(RUN, new Date().toISOString());
    } catch {
      // úložiště nefunguje → pojistka se nepoužije
    }
  })();
  return ready;
}

export const isDisabled = (name: string) => disabled.has(name);

/** Spustí nativní volání se záznamem „rozpracováno“; chyby (JS) nahlásí a vrátí náhradní hodnotu. */
export async function guarded<T>(name: string, fn: () => Promise<T>, fallback: T): Promise<T> {
  if (Platform.OS === 'web') return fn();
  await ready;
  if (disabled.has(name)) return fallback;
  try { await AsyncStorage.setItem(`${P}${name}`, new Date().toISOString()); } catch { /* nevadí */ }
  try {
    return await fn();
  } catch (e) {
    reportError(e, false, name);
    return fallback;
  } finally {
    // chvilku počkat: nativní část může spadnout až těsně po vrácení výsledku
    setTimeout(() => { AsyncStorage.removeItem(`${P}${name}`).catch(() => {}); }, 3000);
  }
}
