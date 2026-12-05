import { getLang, LANGS, setLang, tx, type Lang } from '@/lib/i18n';
import { Chips } from './ui';

/** Výběr jazyka aplikace (Profil, přihlášení, onboarding). Změna překreslí celou aplikaci. */
export function LanguagePicker() {
  return (
    <Chips label={tx('Jazyk')} options={LANGS.map(l => ({ value: l.key, label: l.label }))}
      value={getLang()} onChange={(l: Lang) => { if (l !== getLang()) setLang(l); }} />
  );
}
