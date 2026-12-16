import { requireOptionalNativeModule } from 'expo';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Linking, Platform } from 'react-native';
import { reportError } from '../crashlog';
import { isActiveChatUrl } from './activeChat';
import { guarded } from './nativeGuard';
import { getLocal, setLocal } from './local';
import { supabase } from './supabase';
import type { PermState, StreakInput } from './notifications.types';
import { tn, tx } from './i18n';

export type { PermState, StreakInput } from './notifications.types';

/** Upozornění v telefonu: push z databáze (přes Expo) a místní připomínka série. */

export const notificationsSupported = true;

// upozornění se ukáže, i když je aplikace zrovna otevřená
try {
  Notifications.setNotificationHandler({
    handleNotification: async n => {
      // zpráva z konverzace, která je právě otevřená: nic neukazovat (obrazovka ji načte sama)
      const quiet = isActiveChatUrl(n.request.content.data?.url);
      return { shouldShowBanner: !quiet, shouldShowList: !quiet, shouldPlaySound: !quiet, shouldSetBadge: false };
    },
  });
} catch (e) {
  reportError(e, false, 'notifications-init');
}

async function ensureChannel() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync('default', {
    name: tx('Upozornění'),
    importance: AndroidImportance.HIGH,
    lightColor: '#FF5A1F',
  });
}

function toState(p: Notifications.NotificationPermissionsStatus): PermState {
  if (p.granted) return 'granted';
  return p.canAskAgain ? 'undetermined' : 'denied';
}

export async function permissionState(): Promise<PermState> {
  return guarded('notify-permission', async () => toState(await Notifications.getPermissionsAsync()), 'unsupported');
}

/** Zeptá se na povolení (Android 13+ ukáže systémový dotaz) a zaregistruje telefon pro push. */
export async function askPermission(): Promise<PermState> {
  const st = await guarded('notify-ask', async () => {
    await ensureChannel();
    return toState(await Notifications.requestPermissionsAsync());
  }, 'unsupported' as PermState);
  if (st === 'granted') await registerToken();
  return st;
}

export function openPhoneSettings() {
  Linking.openSettings().catch(() => {});
}

/** Zaregistruje push token přihlášeného uživatele (volá se po přihlášení i při každém spuštění). */
export function registerToken(): Promise<string | null> {
  return guarded('push-token', registerTokenRaw, null);
}

async function registerTokenRaw(): Promise<string | null> {
  try {
    await ensureChannel();
    if (!Device.isDevice) return null;
    if ((await permissionState()) !== 'granted') return null;
    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    if (!projectId) return null;
    // Expo Go bez nativního ExpoApplication (getExpoPushTokenAsync ho potřebuje): bez push, ať aplikace nespadne
    if (!requireOptionalNativeModule('ExpoApplication')) return null;
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    const { error } = await supabase.rpc('register_push_token', { p_token: token, p_platform: Platform.OS });
    if (error) throw error;
    await setLocal('push-token', token);
    return token;
  } catch (e) {
    // bez nastaveného Firebase (FCM) token nevznikne – aplikace funguje dál, jen bez push
    console.warn('Push token se nepodařilo zaregistrovat', e);
    return null;
  }
}

/** Při odhlášení: telefon už nemá dostávat upozornění pro tento účet. */
export async function unregisterToken() {
  const token = await getLocal('push-token');
  if (!token) return;
  try { await supabase.rpc('unregister_push_token', { p_token: token }); } catch { /* nevadí */ }
  await setLocal('push-token', null);
  await Notifications.cancelScheduledNotificationAsync('streak').catch(() => {});
}

/** Klepnutí na upozornění → otevřít obrazovku z data.url */
export function addOpenListener(open: (url: string) => void) {
  const handle = (r: Notifications.NotificationResponse | null) => {
    const url = r?.notification.request.content.data?.url;
    if (typeof url === 'string' && url.startsWith('/')) open(url);
  };
  const last = Notifications.getLastNotificationResponse();
  if (last) { handle(last); Notifications.clearLastNotificationResponse(); }
  const sub = Notifications.addNotificationResponseReceivedListener(handle);
  return () => sub.remove();
}

/**
 * Připomínka konce série: v neděli v 17:00, když má klient tento týden méně než 2 tréninky.
 * Plánuje přímo telefon (bez serveru); po každém uložení tréninku se přeplánuje.
 */
export function scheduleStreakReminder(input: StreakInput) {
  return guarded('notify-schedule', () => scheduleStreakRaw(input), undefined);
}

async function scheduleStreakRaw({ enabled, workoutsThisWeek, streakWeeks }: StreakInput) {
  try {
    await Notifications.cancelScheduledNotificationAsync('streak');
    if (!enabled || workoutsThisWeek >= 2 || streakWeeks < 1) return;
    if ((await permissionState()) !== 'granted') return;
    const now = new Date();
    const sunday = new Date(now);
    sunday.setDate(now.getDate() + ((7 - now.getDay()) % 7));
    sunday.setHours(17, 0, 0, 0);
    if (sunday <= now) return;
    const left = 2 - workoutsThisWeek;
    const next = streakWeeks + 1;
    await ensureChannel();
    await Notifications.scheduleNotificationAsync({
      identifier: 'streak',
      content: {
        title: tx('Série se blíží ke konci 🔥'),
        body: tx('{workouts} a série {weeks} pokračuje.', {
          workouts: tn(left, 'Ještě {n} trénink|Ještě {n} tréninky|Ještě {n} tréninků'),
          weeks: tn(next, 'týden|týdny|týdnů'),
        }),
        data: { url: '/workout-new' },
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: sunday, channelId: 'default' },
    });
  } catch {
    // připomínka je jen bonus
  }
}
