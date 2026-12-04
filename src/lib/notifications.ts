import type { PermState, StreakInput } from './notifications.types';

export type { PermState, StreakInput } from './notifications.types';

/** Web: upozornění jsou jen v aplikaci v telefonu (notifications.native.ts). */

export const notificationsSupported = false;
export async function permissionState(): Promise<PermState> { return 'unsupported'; }
export async function askPermission(): Promise<PermState> { return 'unsupported'; }
export function openPhoneSettings() {}
export async function registerToken(): Promise<string | null> { return null; }
export async function unregisterToken() {}
export function addOpenListener(_open: (url: string) => void) { return () => {}; }
export async function scheduleStreakReminder(_input: StreakInput) {}
