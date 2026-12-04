/** Stav propojení s hodinkami přes Health Connect */
export type HealthState =
  | 'unsupported'       // web / iPhone
  | 'unavailable'       // Health Connect v telefonu není (Android < 9 bez aplikace)
  | 'update_required'   // je potřeba nainstalovat / aktualizovat Health Connect
  | 'not_connected'     // Posilka nemá oprávnění nebo ji uživatel odpojil
  | 'connected';

export type ActivityDay = {
  client_id: string;
  date: string;
  steps: number | null;
  active_kcal: number | null;
  avg_hr: number | null;
  resting_hr: number | null;
  sleep_min: number | null;
  exercise_min: number | null;
  exercises: { type: string; title?: string | null; start: string; minutes: number }[];
  sources: string[];
  synced_at: string;
};

/** Známé aplikace, které zapisují do Health Connect → hezký název zdroje */
export const SOURCE_NAMES: Record<string, string> = {
  'com.garmin.android.apps.connectmobile': 'Garmin Connect',
  'com.sec.android.app.shealth': 'Samsung Health',
  'com.google.android.apps.fitness': 'Fitbit / Google Fit',
  'com.fitbit.FitbitMobile': 'Fitbit',
  'com.xiaomi.wearable': 'Mi Fitness',
  'com.mi.health': 'Mi Fitness',
  'com.huami.watch.hmwatchmanager': 'Zepp (Amazfit)',
  'fi.polar.polarflow': 'Polar Flow',
  'com.coros.coros': 'COROS',
  'com.withings.wiscale2': 'Withings',
  'com.strava': 'Strava',
  'com.google.android.apps.healthdata': 'Health Connect',
};

export const sourceName = (pkg: string) => SOURCE_NAMES[pkg] ?? pkg;
