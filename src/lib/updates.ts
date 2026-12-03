/**
 * Aktualizace z EAS Update při spuštění (stejně jako v Protokoláku).
 * - Zkušební kanál „preview“: stáhne novou verzi a hned ji načte – při testování stačí aplikaci zavřít a otevřít.
 * - Ostrá verze (jiný kanál): jen stáhne na pozadí, načte se až při dalším spuštění,
 *   aby se aplikace nerestartovala uprostřed zápisu tréninku.
 * V režimu vývoje (__DEV__), na webu a když aktualizace nejsou zapnuté, nedělá nic.
 */
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import * as Updates from 'expo-updates';

export function useStartupUpdate(): 'idle' | 'downloading' {
  const [state, setState] = useState<'idle' | 'downloading'>('idle');

  useEffect(() => {
    if (__DEV__ || Platform.OS === 'web' || !Updates.isEnabled) return;
    let cancelled = false;
    (async () => {
      try {
        const check = await Updates.checkForUpdateAsync();
        if (!check.isAvailable || cancelled) return;
        const immediate = Updates.channel === 'preview';
        if (immediate) setState('downloading');
        await Updates.fetchUpdateAsync();
        if (!cancelled && immediate) await Updates.reloadAsync();
      } catch {
        // Bez signálu nebo chyba serveru: pokračuje se se stávající verzí
        if (!cancelled) setState('idle');
      }
    })();
    return () => { cancelled = true; };
  }, []);

  return state;
}

/** Krátký popis běžící verze pro Nastavení */
export function versionLabel(): string {
  if (Platform.OS === 'web') return 'web';
  if (__DEV__ || !Updates.isEnabled) return 'vývojová';
  const id = Updates.updateId ? Updates.updateId.slice(0, 8) : 'z instalace';
  return `${Updates.channel ?? '–'} · ${id}`;
}
