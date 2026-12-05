/**
 * Aktualizace z EAS Update při spuštění (stejně jako v Protokoláku).
 * Novou verzi jen stáhne na pozadí; načte se při dalším spuštění aplikace.
 * Okamžitý restart (reloadAsync) po startu jsme od APK 0.4 zrušili: na telefonu se po něm aplikace
 * zasekávala na bílé obrazovce. Stahování při spuštění zároveň dělá i samotné expo-updates (ON_LOAD).
 * V režimu vývoje (__DEV__), na webu a když aktualizace nejsou zapnuté, nedělá nic.
 */
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import * as Updates from 'expo-updates';
import { tx } from './i18n';

export function useStartupUpdate(): 'idle' | 'downloading' {
  const [state] = useState<'idle' | 'downloading'>('idle');

  useEffect(() => {
    if (__DEV__ || Platform.OS === 'web' || !Updates.isEnabled) return;
    let cancelled = false;
    (async () => {
      try {
        const check = await Updates.checkForUpdateAsync();
        if (!check.isAvailable || cancelled) return;
        await Updates.fetchUpdateAsync();
      } catch {
        // Bez signálu nebo chyba serveru: pokračuje se se stávající verzí
      }
    })();
    return () => { cancelled = true; };
  }, []);

  return state;
}

/** Krátký popis běžící verze pro Nastavení */
export function versionLabel(): string {
  if (Platform.OS === 'web') return 'web';
  if (__DEV__ || !Updates.isEnabled) return tx('vývojová');
  const id = Updates.updateId ? Updates.updateId.slice(0, 8) : tx('z instalace');
  return `${Updates.channel ?? '–'} · ${id}`;
}
