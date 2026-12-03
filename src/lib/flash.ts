import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';

export type FlashMsg = { text: string; kind: 'ok' | 'warn' | 'bad' };

// Zpráva, která přežije přechod mezi obrazovkami (např. „Trénink uložen“ po návratu z formuláře)
let pending: FlashMsg | null = null;

export function flashNext(text: string, kind: FlashMsg['kind'] = 'ok') {
  pending = { text, kind };
}

/** Lokální zpráva obrazovky; při zobrazení obrazovky převezme zprávu z flashNext() */
export function useFlash() {
  const [msg, setMsg] = useState<FlashMsg | null>(null);
  useFocusEffect(useCallback(() => {
    if (pending) { setMsg(pending); pending = null; }
  }, []));
  const show = useCallback((text: string, kind: FlashMsg['kind'] = 'ok') => setMsg({ text, kind }), []);
  return { msg, show, clear: () => setMsg(null) };
}
