import { getLang, LANGS, setLang, tx, type Lang } from '@/lib/i18n';
import { getTheme, setTheme, type Theme } from '@/lib/appearance';
import { Chips } from './ui';

/** Výběr jazyka aplikace (Profil, přihlášení, onboarding). Změna překreslí celou aplikaci. */
export function LanguagePicker() {
  return (
    <Chips label={tx('Jazyk')} options={LANGS.map(l => ({ value: l.key, label: l.label }))}
      value={getLang()} onChange={(l: Lang) => { if (l !== getLang()) setLang(l); }} />
  );
}

/** Světlý / tmavý vzhled (Nastavení). Změna překreslí celou aplikaci, volba zůstává v telefonu. */
export function ThemePicker() {
  return (
    <Chips label={tx('Vzhled')} options={[{ value: 'light', label: tx('Světlý') }, { value: 'dark', label: tx('Tmavý') }, { value: 'system', label: tx('Podle telefonu') }]}
      value={getTheme()} onChange={(t: Theme) => { if (t !== getTheme()) setTheme(t); }} />
  );
}
