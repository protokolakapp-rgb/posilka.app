import type Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { fmtNum, plural } from './format';
import { supabase } from './supabase';

/**
 * Odznaky (fáze 1). Prahy úrovní a výpočet jsou v databázi
 * (supabase/migrations/20261204140000_achievements.sql), tady jsou názvy, ikony a texty.
 */

export type AchKey =
  | 'first_workout' | 'streak_weeks' | 'tonnage' | 'records' | 'variety' | 'bodyweight'
  | 'sessions_done' | 'no_excuses'
  | 'food_streak' | 'protein_days' | 'water_streak' | 'kcal_weeks' | 'scanner'
  | 'measure_weeks'
  | 'mentor' | 'full_calendar' | 'profile_card' | 'mover';

type IconName = ComponentProps<typeof Ionicons>['name'];

export type AchDef = {
  key: AchKey;
  name: string;
  icon: IconName;
  /** co se počítá */
  rule: string;
  /** hodnota s jednotkou: „4 týdny“, „10 t“ */
  amount: (v: number) => string;
  /** postup „7 / 10“ (bez jednotky), u tun v tunách */
  short?: (v: number) => string;
  /** proč zatím nejde (např. chybí cíl od trenéra) – zobrazí se místo postupu, když je hodnota 0 */
  needs?: string;
};

const weeks = (v: number) => `${v} ${plural(v, 'týden', 'týdny', 'týdnů')}`;
const days = (v: number) => `${v} ${plural(v, 'den', 'dny', 'dní')}`;
const tons = (v: number) => (v >= 1000 ? `${fmtNum(v / 1000)} t` : `${Math.round(v)} kg`);

export const SECTIONS: { title: string; keys: AchKey[] }[] = [
  { title: 'Trénink', keys: ['first_workout', 'streak_weeks', 'tonnage', 'records', 'variety', 'bodyweight'] },
  { title: 'Termíny s trenérem', keys: ['sessions_done', 'no_excuses'] },
  { title: 'Jídlo a voda', keys: ['food_streak', 'protein_days', 'water_streak', 'kcal_weeks', 'scanner'] },
  { title: 'Tělo', keys: ['measure_weeks'] },
];

export const ACHIEVEMENTS: Record<AchKey, AchDef> = {
  first_workout: { key: 'first_workout', name: 'První krok', icon: 'footsteps', rule: 'Zapiš první trénink.',
    amount: () => 'první trénink' },
  streak_weeks: { key: 'streak_weeks', name: 'Série', icon: 'flame', rule: 'Týdny po sobě s aspoň 2 tréninky.',
    amount: weeks },
  tonnage: { key: 'tonnage', name: 'Tunový klub', icon: 'barbell', rule: 'Celkem zvednuto: série × opakování × kg.',
    amount: tons, short: v => fmtNum(v / 1000) },
  records: { key: 'records', name: 'Rekordman', icon: 'trophy', rule: 'Nové osobní rekordy – víc kil než kdykoli dřív u stejného cviku.',
    amount: v => `${v} ${plural(v, 'rekord', 'rekordy', 'rekordů')}` },
  variety: { key: 'variety', name: 'Všestranný', icon: 'apps', rule: 'Různé cviky v tvých trénincích.',
    amount: v => `${v} ${plural(v, 'cvik', 'cviky', 'cviků')}` },
  bodyweight: { key: 'bodyweight', name: 'Vlastní váha', icon: 'body',
    rule: 'Dřep aspoň tvou váhu, bench aspoň tvou váhu, mrtvý tah aspoň 1,5× tvou váhu (podle poslední zapsané váhy).',
    amount: v => `${v} ze 3`, needs: 'Zapiš si váhu v Pokroku.' },
  sessions_done: { key: 'sessions_done', name: 'Spolehlivý', icon: 'calendar', rule: 'Absolvované potvrzené termíny s trenérem.',
    amount: v => `${v} ${plural(v, 'termín', 'termíny', 'termínů')}` },
  no_excuses: { key: 'no_excuses', name: 'Bez výmluv', icon: 'shield-checkmark', rule: 'Termíny v řadě, které jsi nezrušil/a.',
    amount: v => `${v} v řadě` },
  food_streak: { key: 'food_streak', name: 'Zapisovatel', icon: 'restaurant', rule: 'Dny v řadě se zapsaným jídlem. Jeden vynechaný den za týden se odpouští.',
    amount: days },
  protein_days: { key: 'protein_days', name: 'Proteinová mašina', icon: 'fish', rule: 'Dny se splněným cílem bílkovin.',
    amount: days, needs: 'Potřebuješ cíl bílkovin – nastaví ho trenér (bez trenéra v Jídle → Cíle).' },
  water_streak: { key: 'water_streak', name: 'Pitný režim', icon: 'water', rule: 'Dny v řadě se splněným cílem vody. Jeden vynechaný den za týden se odpouští.',
    amount: days, needs: 'Potřebuješ cíl vody – nastaví ho trenér (bez trenéra v Jídle → Cíle).' },
  kcal_weeks: { key: 'kcal_weeks', name: 'V cíli', icon: 'locate', rule: 'Týdny, kdy jsi měl/a kalorie aspoň 5 dní v pásmu ±10 % cíle.',
    amount: weeks, needs: 'Potřebuješ cíl kalorií – nastaví ho trenér (bez trenéra v Jídle → Cíle).' },
  scanner: { key: 'scanner', name: 'Skener', icon: 'barcode', rule: 'Různé výrobky přidané naskenováním čárového kódu.',
    amount: v => `${v} ${plural(v, 'výrobek', 'výrobky', 'výrobků')}` },
  measure_weeks: { key: 'measure_weeks', name: 'Měřím se', icon: 'analytics', rule: 'Týdny po sobě s aspoň jedním zápisem váhy.',
    amount: weeks },
  mentor: { key: 'mentor', name: 'Mentor', icon: 'people', rule: 'Klienti, kteří s tebou trénují.',
    amount: v => `${v} ${plural(v, 'klient', 'klienti', 'klientů')}` },
  full_calendar: { key: 'full_calendar', name: 'Plný kalendář', icon: 'calendar-number', rule: 'Aspoň 20 absolvovaných termínů v jednom měsíci.',
    amount: v => `${v} ${plural(v, 'termín', 'termíny', 'termínů')} za měsíc` },
  profile_card: { key: 'profile_card', name: 'Vizitka', icon: 'id-card', rule: 'Vyplněný veřejný profil: zobrazit v seznamu, o mně, město, zaměření a cena.',
    amount: () => 'vyplněný profil', needs: 'Vyplň veřejný profil v Profilu → Upravit veřejný profil.' },
  mover: { key: 'mover', name: 'Hybatel', icon: 'rocket', rule: 'Výzvy, které tví klienti splnili.',
    amount: v => `${v} ${plural(v, 'splněná výzva', 'splněné výzvy', 'splněných výzev')}` },
};

export const ALL_KEYS = SECTIONS.flatMap(s => s.keys);

/** Odznaky trenéra (fáze 3) */
export const TRAINER_SECTIONS: { title: string; keys: AchKey[] }[] = [
  { title: 'Trenér', keys: ['mentor', 'full_calendar', 'profile_card', 'mover'] },
];
export const TRAINER_KEYS = TRAINER_SECTIONS.flatMap(s => s.keys);

/** Zvláštní odznaky bez prahů (fáze 2): každý zisk je další „úroveň“ 1, 2, 3… s vlastním názvem (label). */
export type SpecialKey = 'kudos' | 'goal_done' | 'challenge';
export type AnyKey = AchKey | SpecialKey;

export const SPECIAL: Record<SpecialKey, { name: string; icon: IconName; rule: string }> = {
  kudos: { name: 'Pochvala od trenéra', icon: 'thumbs-up', rule: 'Trenér tě pochválil.' },
  goal_done: { name: 'Cíl splněn', icon: 'flag', rule: 'Trenér potvrdil, že jsi splnil/a svůj cíl.' },
  challenge: { name: 'Výzva splněna', icon: 'ribbon', rule: 'Dokončil/a jsi výzvu od trenéra.' },
};

export const isSpecial = (k: string): k is SpecialKey => k in SPECIAL;
export const isKnown = (k: string): k is AnyKey => k in ACHIEVEMENTS || k in SPECIAL;
export const achName = (k: AnyKey) => (isSpecial(k) ? SPECIAL[k].name : ACHIEVEMENTS[k].name);
export const achIcon = (k: AnyKey): IconName => (isSpecial(k) ? SPECIAL[k].icon : ACHIEVEMENTS[k].icon);

// ---------- úrovně ----------

export type Tier = 'bronze' | 'silver' | 'gold';

/** Úroveň podle pořadí: poslední = zlato, horní polovina = stříbro, zbytek bronz (jediná úroveň = zlato). */
export function tierStyle(tier: number, count: number): Tier {
  if (tier >= count) return 'gold';
  if (count > 2 && tier >= Math.ceil(count / 2)) return 'silver';
  return 'bronze';
}

export const TIER_NAME: Record<Tier, string> = { bronze: 'Bronz', silver: 'Stříbro', gold: 'Zlato' };

export type Earned = {
  id: string; key: AnyKey; tier: number; earned_at: string; seen: boolean;
  /** název u zvláštních odznaků (název pochvaly, cíl, název výzvy) */
  label?: string | null;
  /** zpráva od trenéra u pochvaly */
  note?: string | null;
};

export type Xp = { total: number; month: number };

export type Progress = {
  metrics: Partial<Record<AchKey, number>>;
  tiers: Partial<Record<AchKey, number[]>>;
  earned: Earned[];
  xp: Xp;
};

/** XP za odznak – stejné pravidlo jako v databázi (xp_events) */
export function badgeXp(e: Pick<Earned, 'key' | 'tier'>, tiers: Partial<Record<AchKey, number[]>>) {
  if (e.key === 'kudos') return 0;
  if (e.key === 'challenge' || e.key === 'goal_done') return 100;
  return e.tier >= (tiers[e.key]?.length ?? 1) ? 100 : 50;
}

/** Styl zvláštního odznaku: cíl a výzva zlato, pochvala stříbro */
export const specialTier = (k: SpecialKey): Tier => (k === 'kudos' ? 'silver' : 'gold');

// ---------- úrovně podle XP ----------

export const LEVELS = [
  { name: 'Nováček', min: 0 }, { name: 'Pravidelný', min: 300 }, { name: 'Bojovník', min: 1000 },
  { name: 'Železo', min: 2500 }, { name: 'Ocel', min: 5000 }, { name: 'Titan', min: 10000 }, { name: 'Legenda', min: 20000 },
];

export function levelFor(xp: number) {
  let i = 0;
  while (i + 1 < LEVELS.length && xp >= LEVELS[i + 1].min) i++;
  const next = LEVELS[i + 1] ?? null;
  const ratio = next ? (xp - LEVELS[i].min) / (next.min - LEVELS[i].min) : 1;
  return { index: i + 1, name: LEVELS[i].name, min: LEVELS[i].min, next: next?.min ?? null, nextName: next?.name ?? null, ratio };
}

/** „1 250“ – tisíce oddělené mezerou */
export const thousands = (n: number) => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

/** Stav jednoho odznaku: nejvyšší získaná úroveň, další práh, hodnota. */
export type BadgeState = {
  def: AchDef;
  value: number;
  thresholds: number[];
  /** nejvyšší získaná úroveň (0 = nic) */
  level: number;
  /** práh další úrovně (null = vše získáno) */
  next: number | null;
  /** podíl k další úrovni 0–1 */
  ratio: number;
};

export function badgeStates(p: Progress, keys: AchKey[] = ALL_KEYS): BadgeState[] {
  return keys.map(key => {
    const def = ACHIEVEMENTS[key];
    const thresholds = p.tiers[key] ?? [];
    const value = Number(p.metrics[key] ?? 0);
    const level = p.earned.filter(e => e.key === key).reduce((m, e) => Math.max(m, e.tier), 0);
    const next = level < thresholds.length ? thresholds[level] : null;
    const ratio = next ? Math.min(1, value / next) : 1;
    return { def, value, thresholds, level, next, ratio };
  });
}

/** Nejbližší nezískaná úroveň (karta „Další odznak“). Nic rozběhnutého → První krok, jinak null. */
export function nextBadge(states: BadgeState[]): BadgeState | null {
  const open = states.filter(s => s.next !== null);
  const started = open.filter(s => s.ratio > 0 && s.ratio < 1);
  if (started.length) return started.reduce((best, s) => (s.ratio > best.ratio ? s : best));
  return open.find(s => s.def.key === 'first_workout') ?? null;
}

/** Text „7 / 10“ k další úrovni */
export function progressText(s: BadgeState) {
  const f = s.def.short ?? ((v: number) => String(Math.round(v)));
  if (s.next === null) return 'Vše získáno';
  return `${f(Math.min(s.value, s.next))} / ${f(s.next)}${s.def.key === 'tonnage' ? ' t' : ''}`;
}

/** „Série · 4 týdny“ – název získané úrovně */
export function tierTitle(key: AnyKey, tier: number, thresholds: number[], label?: string | null) {
  if (isSpecial(key)) return label ? `${SPECIAL[key].name} · ${label}` : SPECIAL[key].name;
  const def = ACHIEVEMENTS[key];
  if (!def) return key;
  if (thresholds.length <= 1) return def.name;
  return `${def.name} · ${def.amount(thresholds[tier - 1] ?? 0)}`;
}

// ---------- databáze ----------

export async function getProgress(clientId: string): Promise<Progress> {
  const { data, error } = await supabase.rpc('achievement_progress', { p_client: clientId });
  if (error) throw error;
  const p = data as Progress;
  return {
    metrics: p.metrics ?? {}, tiers: p.tiers ?? {}, earned: (p.earned ?? []).filter(e => isKnown(e.key)),
    xp: { total: Number(p.xp?.total ?? 0), month: Number(p.xp?.month ?? 0) },
  };
}

/** Přepočítá odznaky přihlášeného klienta a vrátí ty, jejichž oslavu ještě neviděl. */
export async function refreshAchievements(): Promise<Earned[]> {
  const { data, error } = await supabase.rpc('refresh_achievements');
  if (error) throw error;
  return ((data ?? []) as Earned[]).filter(e => isKnown(e.key));
}

export async function markSeen(ids: string[]) {
  if (!ids.length) return;
  const { error } = await supabase.rpc('mark_achievements_seen', { p_ids: ids });
  if (error) throw error;
}

/** Prahy všech odznaků (pro název úrovně v oslavě) */
export async function getTiers(): Promise<Partial<Record<AchKey, number[]>>> {
  const { data, error } = await supabase.from('achievement_tiers').select('key, tier, threshold').order('tier');
  if (error) throw error;
  const out: Partial<Record<AchKey, number[]>> = {};
  for (const r of (data ?? []) as { key: AchKey; tier: number; threshold: number }[]) {
    (out[r.key] ??= []).push(Number(r.threshold));
  }
  return out;
}

/** Text ke sdílení odznaku (Sdílet → WhatsApp, Instagram…) */
export function shareText(e: Pick<Earned, 'key' | 'tier' | 'label'>, thresholds: number[]) {
  const title = isSpecial(e.key) ? (e.label ? `${SPECIAL[e.key].name}: ${e.label}` : SPECIAL[e.key].name) : tierTitle(e.key, e.tier, thresholds);
  return `Mám nový odznak v Posilce 🏅 ${title} 💪`;
}
