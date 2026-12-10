import { Appearance } from 'react-native';
import { getLocal, setLocal } from '@/lib/local';

/** Vzhled aplikace: světlý (výchozí), tmavý, nebo podle telefonu (od APK 0.6.0). Ukládá se jen v telefonu. */
export type Theme = 'light' | 'dark' | 'system';

let theme: Theme = 'light';
const listeners = new Set<(t: Theme) => void>();

export const getTheme = () => theme;

/** Načte uložený vzhled (při startu, před prvním vykreslením) */
export async function loadTheme(): Promise<Theme> {
  const saved = await getLocal('theme');
  if (saved === 'light' || saved === 'dark' || saved === 'system') theme = saved;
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

/** Skutečný režim: u „podle telefonu“ podle systému (na starším APK s pevně tmavým systémem vždy tmavý) */
export const effectiveDark = (t: Theme) => (t === 'system' ? Appearance.getColorScheme() === 'dark' : t === 'dark');

/** Změna systémového režimu (jen když je zvoleno „podle telefonu“) */
export function onSystemSchemeChange(f: () => void) {
  const sub = Appearance.addChangeListener(() => { if (theme === 'system') f(); });
  return () => sub.remove();
}
