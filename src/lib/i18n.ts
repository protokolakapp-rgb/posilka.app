/**
 * Překlady: čeština je zdroj i klíč. tx('Uložit') vrátí text v aktuálním jazyce (slovník v i18nDict.ts).
 * - parametry: tx('Volná místa: {n}', { n: 3 })
 * - tvary podle počtu: tn(5, 'den|dny|dní') → „5 dní“ / „5 days“ / „5 днів“ (tvary oddělené |, {n} = číslo)
 * - tx() volat jen při vykreslení (ne v konstantách modulu) – po změně jazyka se celá aplikace vykreslí znovu.
 * Hlášky z databáze (česky) překládá trError() – přesná shoda nebo vzor s % (PATTERNS).
 */
import { I18nManager } from 'react-native';
import { DICT, PATTERNS } from './i18nDict';
import { getLocal, setLocal } from './local';

export type Lang = 'cs' | 'en' | 'uk' | 'ru';

export const LANGS: { key: Lang; label: string }[] = [
  { key: 'cs', label: 'Čeština' },
  { key: 'en', label: 'English' },
  { key: 'uk', label: 'Українська' },
  { key: 'ru', label: 'Русский' },
];

const IDX: Record<Exclude<Lang, 'cs'>, number> = { en: 0, uk: 1, ru: 2 };

/** Jazyk telefonu (cs, en, uk, ru); jiný jazyk → angličtina */
export function deviceLang(): Lang {
  let loc = '';
  try { loc = Intl.DateTimeFormat().resolvedOptions().locale ?? ''; } catch { /* bez Intl */ }
  if (!loc) {
    try { loc = (I18nManager.getConstants() as { localeIdentifier?: string }).localeIdentifier ?? ''; } catch { /* nic */ }
  }
  const code = loc.slice(0, 2).toLowerCase();
  if (code === 'cs' || code === 'sk') return 'cs';
  if (code === 'uk') return 'uk';
  if (code === 'ru' || code === 'be') return 'ru';
  return 'en';
}

let lang: Lang = deviceLang();
const listeners = new Set<(l: Lang) => void>();

export const getLang = () => lang;

/** Načte uložený jazyk (při startu, před prvním vykreslením) */
export async function loadLang(): Promise<Lang> {
  const saved = await getLocal('lang');
  if (saved === 'cs' || saved === 'en' || saved === 'uk' || saved === 'ru') lang = saved;
  return lang;
}

/** Změna jazyka: uloží v telefonu a překreslí aplikaci */
export async function setLang(l: Lang) {
  lang = l;
  await setLocal('lang', l);
  listeners.forEach(f => f(l));
}

export function onLangChange(f: (l: Lang) => void) {
  listeners.add(f);
  return () => { listeners.delete(f); };
}

function fill(s: string, params?: Record<string, string | number | null | undefined>) {
  if (!params) return s;
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k] ?? '') : m));
}

/** „Série@cvik“ → „Série“ (část za @ jen rozliší stejné české slovo s jiným významem) */
const plain = (cs: string) => cs.replace(/(\S)@[a-z]+$/, '$1');   // jen značka na konci (ne @přezdívka v textu)

function lookup(cs: string): string {
  if (lang === 'cs') return plain(cs);
  const row = DICT[cs];
  if (!row) {
    if (__DEV__) missing.add(cs);
    return plain(cs);
  }
  return row[IDX[lang]] ?? plain(cs);
}

/** Chybějící překlady (jen při vývoji, pro kontrolu) */
export const missing = new Set<string>();

export function tx(cs: string, params?: Record<string, string | number | null | undefined>): string {
  return fill(lookup(cs), params);
}

/** Tvar podle počtu: one / few / many (čeština, ukrajinština, ruština), one / other (angličtina) */
export function pluralIndex(n: number, l: Lang = lang): number {
  const a = Math.abs(n);
  if (!Number.isInteger(a)) return 1; // desetinná čísla: druhý tvar
  if (l === 'en') return a === 1 ? 0 : 1;
  if (l === 'cs') return a === 1 ? 0 : a >= 2 && a <= 4 ? 1 : 2;
  const m10 = a % 10, m100 = a % 100;
  if (m10 === 1 && m100 !== 11) return 0;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return 1;
  return 2;
}

/** tn(5, 'den|dny|dní') → „5 dní“; s {n} v textu se číslo vloží tam: tn(3, 'zbývá {n} den|zbývají {n} dny|zbývá {n} dní') */
export function tnWord(n: number, forms: string, params?: Record<string, string | number | null | undefined>): string {
  const list = lookup(forms).split('|');
  const word = list[Math.min(pluralIndex(n), list.length - 1)] ?? list[0];
  return fill(word, { n: fmtCount(n), ...params });
}

export function tn(n: number, forms: string, params?: Record<string, string | number | null | undefined>): string {
  const w = tnWord(n, forms, params);
  return w.includes(fmtCount(n)) ? w : `${fmtCount(n)} ${w}`;
}

const fmtCount = (n: number) => fmtNumL(n);

/** Číslo na 1 desetinné místo: čeština, ukrajinština, ruština s čárkou, angličtina s tečkou */
export function fmtNumL(v: number) {
  const s = (Math.round(v * 10) / 10).toString();
  return lang === 'en' ? s : s.replace('.', ',');
}

/** Tisíce: „1 250“ (nezlomitelná mezera), anglicky „1,250“ */
export function thousandsL(n: number) {
  return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, lang === 'en' ? ',' : ' ');
}

const UNITS: Record<string, [string, string, string]> = {
  kg: ['kg', 'кг', 'кг'], g: ['g', 'г', 'г'], kcal: ['kcal', 'ккал', 'ккал'], min: ['min', 'хв', 'мин'],
  h: ['h', 'год', 'ч'], l: ['l', 'л', 'л'], L: ['L', 'Л', 'Л'], t: ['t', 'т', 'т'], ml: ['ml', 'мл', 'мл'],
};
/** Jednotka v aktuálním jazyce: u('kg') → „kg“ / „кг“ */
export function u(unit: string): string {
  if (lang === 'cs') return unit;
  return UNITS[unit]?.[IDX[lang]] ?? unit;
}

/** Hláška z databáze nebo ze serveru (česky) → aktuální jazyk */
export function trError(msg: string): string {
  if (lang === 'cs' || !msg) return msg;
  if (DICT[msg]) return lookup(msg);
  for (const [re, row] of PATTERNS) {
    const m = msg.match(re);
    if (m) {
      const out = row[IDX[lang as Exclude<Lang, 'cs'>]];
      return out.replace(/\$(\d)/g, (_: string, i: string) => m[Number(i)] ?? '');
    }
  }
  return msg;
}

