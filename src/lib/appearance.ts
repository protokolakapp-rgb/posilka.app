import { getLocal, setLocal } from '@/lib/local';

/** Vzhled aplikace: světlý (výchozí) nebo tmavý. Ukládá se jen v telefonu. */
export type Theme = 'light' | 'dark';

let theme: Theme = 'light';
const listeners = new Set<(t: Theme) => void>();

export const getTheme = () => theme;

/** Načte uložený vzhled (při startu, před prvním vykreslením) */
export async function loadTheme(): Promise<Theme> {
  const saved = await getLocal('theme');
  if (saved === 'light' || saved === 'dark') theme = saved;
  return theme;
}

/** Změna vzhledu: uloží v telefonu a překreslí aplikaci */
export function setTheme(t: Theme) {
  theme = t;
  setLocal('theme', t);
  listeners.forEach(f => f(t));
}

export function onThemeChange(f: (t: Theme) => void) {
  listeners.add(f);
  return () => { listeners.delete(f); };
}
