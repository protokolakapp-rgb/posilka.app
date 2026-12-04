import type { AggregateResultRecordType, Permission } from 'react-native-health-connect';
import { Linking, TurboModuleRegistry } from 'react-native';
import { isoDate } from './format';
import type { ActivityDay, HealthState } from './health.types';
import { getLocal, setLocal } from './local';
import { supabase } from './supabase';
import { reportError } from '../crashlog';
import { guarded } from './nativeGuard';

type HC = typeof import('react-native-health-connect');
let lib: HC | null | undefined;
/** Knihovna se načte až při prvním použití; když nativní část selže, hodinky se tváří jako nedostupné. */
function hc(): HC | null {
  if (!HEALTH_ENABLED) return null;
  if (lib === undefined) {
    try {
      // Bez nativní části (Expo Go, vypnutý autolinking) knihovnu vůbec nenačítat: chybu při require
      // Metro hlásí jako fatální pád a try/catch ji nezachytí.
      if (!TurboModuleRegistry.get('HealthConnect')) { lib = null; return lib; }
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      lib = require('react-native-health-connect') as HC;
    } catch (e) {
      reportError(e, false, 'health-connect-load');
      lib = null;
    }
  }
  return lib;
}

export type { HealthState } from './health.types';

/**
 * Chytré hodinky přes Health Connect (Android). Aplikace hodinek (Garmin Connect, Samsung Health, Fitbit,
 * Mi Fitness, Zepp…) zapisuje data do Health Connect; Posilka z nich čte denní souhrny a ukládá je
 * do activity_days, aby je viděl i trenér. Jen čtení – do Health Connect nic nezapisujeme.
 */

/**
 * Dočasně vypnuto (APK 0.4.2): APK 0.4.x s Health Connect se na testovacím telefonu nedalo nainstalovat,
 * zkoušíme, jestli to způsobuje právě Health Connect. Knihovna je vyřazená z nativní části
 * (package.json → expo.autolinking.exclude, react-native.config.js) a z app.json (plugin, oprávnění).
 * Zapnutí: vrátit tyto tři věci a HEALTH_ENABLED = true.
 */
const HEALTH_ENABLED = false;

export const healthSupported = HEALTH_ENABLED;

const READ: Permission[] = (['Steps', 'ActiveCaloriesBurned', 'HeartRate', 'RestingHeartRate', 'SleepSession', 'ExerciseSession'] as const)
  .map(recordType => ({ accessType: 'read', recordType }));

// odpojení si pamatujeme sami: odebrání oprávnění v Health Connect platí až po restartu aplikace
const DISCONNECTED = 'health-disconnected';
const LAST_SYNC = 'health-last-sync';

let ready: Promise<boolean> | null = null;
const init = () => (ready ??= (hc()?.initialize() ?? Promise.resolve(false)).catch(() => false));

export function healthState(): Promise<HealthState> {
  return guarded('health-state', healthStateRaw, 'unavailable' as HealthState);
}

async function healthStateRaw(): Promise<HealthState> {
  if (!HEALTH_ENABLED) return 'unsupported';
  try {
    const h = hc();
    if (!h) return 'unavailable';
    const status = await h.getSdkStatus();
    if (status === h.SdkAvailabilityStatus.SDK_UNAVAILABLE) return 'unavailable';
    if (status === h.SdkAvailabilityStatus.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED) return 'update_required';
    if (!(await init())) return 'unavailable';
    if ((await getLocal(DISCONNECTED)) === '1') return 'not_connected';
    const granted = await h.getGrantedPermissions();
    return granted.some(p => p.recordType === 'Steps' || p.recordType === 'ExerciseSession') ? 'connected' : 'not_connected';
  } catch {
    return 'unavailable';
  }
}

/** Systémový dialog Health Connect: uživatel vybere, co Posilka smí číst. */
export async function connectHealth(): Promise<HealthState> {
  if (!(await init())) return 'unavailable';
  await setLocal(DISCONNECTED, null);
  await guarded('health-request', async () => { await hc()?.requestPermission(READ); }, undefined);
  return healthState();
}

/** Přestat synchronizovat (oprávnění zůstanou v Health Connect, odebrat je jde tam). */
export async function disconnectHealth() {
  await setLocal(DISCONNECTED, '1');
  await setLocal(LAST_SYNC, null);
}

export function openHealthSettings() {
  try { hc()?.openHealthConnectSettings(); } catch { /* nevadí */ }
}

export function installHealthConnect() {
  Linking.openURL('market://details?id=com.google.android.apps.healthdata')
    .catch(() => Linking.openURL('https://play.google.com/store/apps/details?id=com.google.android.apps.healthdata'));
}

export const lastSync = () => getLocal(LAST_SYNC);

// ---------- čtení ----------

const EXERCISE_NAMES: Record<number, string> = {
  0: 'Trénink', 8: 'Kolo', 9: 'Rotoped', 10: 'Bootcamp', 11: 'Box', 13: 'Kalistenika', 16: 'Tanec', 25: 'Eliptický trenažér',
  36: 'HIIT', 37: 'Turistika', 48: 'Pilates', 53: 'Veslování', 54: 'Veslovací trenažér', 56: 'Běh', 57: 'Běžecký pás',
  68: 'Schody', 69: 'Schodový trenažér', 70: 'Posilování', 73: 'Plavání', 74: 'Plavání v bazénu', 75: 'Stolní tenis',
  76: 'Tenis', 79: 'Chůze', 81: 'Vzpírání', 83: 'Jóga',
};

type Day = Omit<ActivityDay, 'client_id' | 'synced_at'>;

const localDate = (iso: string) => isoDate(new Date(iso));

/** den z výsledku po dnech („2026-12-04T00:00“ v místním čase) */
const bucketDate = (s: string) => s.slice(0, 10);

async function byDay<T extends AggregateResultRecordType>(recordType: T, startTime: string, endTime: string) {
  try {
    const h = hc();
    if (!h) return [];
    return await h.aggregateGroupByPeriod({
      recordType, timeRangeFilter: { operator: 'between', startTime, endTime }, timeRangeSlicer: { period: 'DAYS', length: 1 },
    });
  } catch {
    return [];   // oprávnění k tomuto druhu dat uživatel nedal
  }
}

async function allRecords<T extends 'SleepSession' | 'ExerciseSession'>(recordType: T, startTime: string, endTime: string) {
  const out = [];
  let pageToken: string | undefined;
  try {
    do {
      const h = hc();
      if (!h) break;
      const r = await h.readRecords(recordType, { timeRangeFilter: { operator: 'between', startTime, endTime }, pageSize: 500, pageToken });
      out.push(...r.records);
      pageToken = r.pageToken || undefined;
    } while (pageToken);
  } catch { /* bez oprávnění */ }
  return out;
}

/**
 * Načte posledních `days` dní z Health Connect a uloží je. Bez `force` nejvýš jednou za 15 minut.
 * Vrátí počet uložených dní, nebo null, když se nesynchronizovalo.
 */
export function syncActivity(clientId: string, opts: { days?: number; force?: boolean } = {}): Promise<number | null> {
  return guarded('health-sync', () => syncActivityRaw(clientId, opts), null);
}

async function syncActivityRaw(clientId: string, opts: { days?: number; force?: boolean }): Promise<number | null> {
  if ((await healthState()) !== 'connected') return null;
  const last = await getLocal(LAST_SYNC);
  if (!opts.force && last && Date.now() - Date.parse(last) < 15 * 60_000) return null;

  const days = opts.days ?? (last ? 7 : 30);
  const from = new Date();
  from.setHours(0, 0, 0, 0);
  from.setDate(from.getDate() - (days - 1));
  const start = from.toISOString();
  const end = new Date().toISOString();

  const map = new Map<string, Day>();
  const day = (date: string): Day => {
    let d = map.get(date);
    if (!d) {
      d = { date, steps: null, active_kcal: null, avg_hr: null, resting_hr: null, sleep_min: null, exercise_min: null, exercises: [], sources: [] };
      map.set(date, d);
    }
    return d;
  };
  const addSources = (d: Day, origins: string[] | undefined) => {
    for (const o of origins ?? []) if (!d.sources.includes(o)) d.sources.push(o);
  };

  const [steps, kcal, hr, rest] = await Promise.all([
    byDay('Steps', start, end), byDay('ActiveCaloriesBurned', start, end), byDay('HeartRate', start, end), byDay('RestingHeartRate', start, end),
  ]);
  for (const g of steps) if (g.result.COUNT_TOTAL > 0) { const d = day(bucketDate(g.startTime)); d.steps = Math.round(g.result.COUNT_TOTAL); addSources(d, g.result.dataOrigins); }
  for (const g of kcal) if (g.result.ACTIVE_CALORIES_TOTAL?.inKilocalories > 0) { const d = day(bucketDate(g.startTime)); d.active_kcal = Math.round(g.result.ACTIVE_CALORIES_TOTAL.inKilocalories); addSources(d, g.result.dataOrigins); }
  for (const g of hr) if (g.result.BPM_AVG > 0) { const d = day(bucketDate(g.startTime)); d.avg_hr = Math.round(g.result.BPM_AVG); addSources(d, g.result.dataOrigins); }
  for (const g of rest) if (g.result.BPM_AVG > 0) { const d = day(bucketDate(g.startTime)); d.resting_hr = Math.round(g.result.BPM_AVG); addSources(d, g.result.dataOrigins); }

  // spánek patří ke dni, kdy ses probudil/a; čteme i noc před prvním dnem
  const sleepFrom = new Date(from); sleepFrom.setDate(sleepFrom.getDate() - 1);
  for (const s of await allRecords('SleepSession', sleepFrom.toISOString(), end)) {
    const date = localDate(s.endTime);
    if (date < isoDate(from)) continue;
    const d = day(date);
    d.sleep_min = (d.sleep_min ?? 0) + Math.round((Date.parse(s.endTime) - Date.parse(s.startTime)) / 60_000);
    addSources(d, s.metadata?.dataOrigin ? [s.metadata.dataOrigin] : []);
  }

  for (const e of await allRecords('ExerciseSession', start, end)) {
    const d = day(localDate(e.startTime));
    const minutes = Math.round((Date.parse(e.endTime) - Date.parse(e.startTime)) / 60_000);
    d.exercise_min = (d.exercise_min ?? 0) + minutes;
    d.exercises.push({ type: EXERCISE_NAMES[e.exerciseType] ?? 'Aktivita', title: e.title || null, start: e.startTime, minutes });
    addSources(d, e.metadata?.dataOrigin ? [e.metadata.dataOrigin] : []);
  }

  const rows = [...map.values()].map(d => ({
    ...d,
    client_id: clientId,
    sleep_min: d.sleep_min === null ? null : Math.min(d.sleep_min, 1440),
    exercise_min: d.exercise_min === null ? null : Math.min(d.exercise_min, 1440),
    synced_at: new Date().toISOString(),
  }));
  if (rows.length) {
    const { error } = await supabase.from('activity_days').upsert(rows, { onConflict: 'client_id,date' });
    if (error) throw error;
  }
  await setLocal(LAST_SYNC, new Date().toISOString());
  return rows.length;
}
