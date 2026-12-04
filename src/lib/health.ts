import type { HealthState } from './health.types';

export type { HealthState } from './health.types';

/** Web a iPhone: Health Connect je jen na Androidu (health.android.ts). */

export const healthSupported = false;
export async function healthState(): Promise<HealthState> { return 'unsupported'; }
export async function connectHealth(): Promise<HealthState> { return 'unsupported'; }
export async function disconnectHealth() {}
export function openHealthSettings() {}
export function installHealthConnect() {}
export async function syncActivity(_clientId: string, _opts?: { days?: number; force?: boolean }): Promise<number | null> { return null; }
export async function lastSync(): Promise<string | null> { return null; }
