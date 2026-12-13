import { LEVELS } from '@/lib/achievements';
import { tx } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';

/**
 * Tituly u jména a vzácnost odznaků (fáze 4b, modul Gamifikace).
 * Co je odemčené, počítá databáze (_titles_for); tady jsou jen názvy a jak titul získat.
 */
export type TitleDef = { key: string; label: string; how: string };

const level = (n: number): TitleDef => ({
  key: `level_${n}`,
  get label() { return LEVELS[n - 1].name; },
  get how() { return tx('Úroveň {n}', { n }); },
});

export const TITLES: TitleDef[] = [
  level(2), level(3), level(4), level(5), level(6), level(7),
  { key: 'tireless', get label() { return tx('Neúnavný'); }, get how() { return tx('nejvyšší úroveň odznaku Série'); } },
  { key: 'tonner', get label() { return tx('Tunař'); }, get how() { return tx('nejvyšší úroveň odznaku Tunový klub'); } },
  { key: 'record_breaker', get label() { return tx('Lamač rekordů'); }, get how() { return tx('nejvyšší úroveň odznaku Rekordman'); } },
  { key: 'strongman', get label() { return tx('Silák@titul'); }, get how() { return tx('nejvyšší úroveň odznaku Silák'); } },
  { key: 'grinder', get label() { return tx('Dříč@titul'); }, get how() { return tx('nejvyšší úroveň odznaku Dříč'); } },
  { key: 'all_rounder', get label() { return tx('Všestranný@titul'); }, get how() { return tx('nejvyšší úroveň odznaku Všestranný'); } },
  { key: 'food_master', get label() { return tx('Mistr zápisu'); }, get how() { return tx('nejvyšší úroveň odznaku Zapisovatel'); } },
  { key: 'weekend_warrior', get label() { return tx('Víkendový válečník@titul'); }, get how() { return tx('nejvyšší úroveň skrytého odznaku'); } },
  { key: 'comeback', get label() { return tx('Navrátilec'); }, get how() { return tx('odznak Návrat'); } },
  { key: 'new_year', get label() { return tx('Novoroční@titul'); }, get how() { return tx('skrytý odznak'); } },
  { key: 'challenger', get label() { return tx('Lovec výzev@titul'); }, get how() { return tx('5 splněných výzev s přáteli'); } },
  { key: 'buddy', get label() { return tx('Parťák'); }, get how() { return tx('10 přátel'); } },
  ...([
    ['str', () => tx('Síla'), () => tx('Zvedač'), () => tx('Mistr síly')],
    ['end', () => tx('Vytrvalost'), () => tx('Vytrvalec'), () => tx('Mistr vytrvalosti')],
    ['dis', () => tx('Disciplína'), () => tx('Disciplinovaný'), () => tx('Mistr disciplíny')],
    ['nut', () => tx('Výživa'), () => tx('Kuchtík'), () => tx('Mistr výživy')],
    ['con', () => tx('Konzistence'), () => tx('Stálice'), () => tx('Mistr konzistence')],
  ] as const).flatMap(([b, name, small, master]): TitleDef[] => [
    { key: `sk_${b}`, get label() { return small(); }, get how() { return tx('Strom dovedností: {branch}, {n}. políčko', { branch: name(), n: 2 }); } },
    { key: `master_${b}`, get label() { return master(); }, get how() { return tx('Strom dovedností: {branch}, {n}. políčko', { branch: name(), n: 5 }); } },
  ]),
];
export const titleLabel = (key: string | null | undefined) => (key ? TITLES.find(t => t.key === key)?.label ?? null : null);

export const myTitles = async () => {
  const { data, error } = await supabase.rpc('my_titles');
  if (error) throw error;
  return data as { available: string[]; current: string | null };
};
export async function setTitle(key: string | null) {
  const { error } = await supabase.rpc('set_title', { p_key: key });
  if (error) throw error;
}

// ---------- vzácnost ----------
export type RarityKey = 'common' | 'rare' | 'epic' | 'legendary' | 'mythic';
/** Text na štítku vzácnosti – barvy vzácnosti jsou pevné (stejné v obou režimech) */
export const RARITY_TEXT = '#FFFFFF';

export const RARITY: Record<RarityKey, { label: () => string; color: string }> = {
  common: { label: () => tx('Běžný'), color: '#8A9099' },
  rare: { label: () => tx('Vzácný'), color: '#2F80ED' },
  epic: { label: () => tx('Epický'), color: '#8E44AD' },
  legendary: { label: () => tx('Legendární'), color: '#E0A100' },
  mythic: { label: () => tx('Mýtický'), color: '#E0245E' },
};
/** Pod 20 aktivních sportovců jsou procenta zavádějící → vzácnost se nepočítá, jen „X z Y“ */
export const RARITY_MIN_BASE = 20;
export function rarityOf(pct: number): RarityKey {
  if (pct < 1) return 'mythic';
  if (pct < 5) return 'legendary';
  if (pct < 15) return 'epic';
  if (pct < 40) return 'rare';
  return 'common';
}
export type RarityRow = { key: string; tier: number; holders: number; base: number; pct: number };
export async function getRarity(): Promise<RarityRow[]> {
  const { data, error } = await supabase.rpc('badge_rarity');
  if (error) throw error;
  return ((data ?? []) as RarityRow[]).map(r => ({ ...r, pct: Number(r.pct) }));
}
