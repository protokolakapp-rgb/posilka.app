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
  | 'goal_progress' | 'strength_ratio' | 'workouts_total' | 'loyal_months' | 'comeback'
  | 'fiber_days' | 'sugar_days' | 'breakfast_days'
  | 'new_year' | 'weekend_warrior' | 'challenge_hunter'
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
  /** skrytý odznak: v mřížce až po získání */
  hidden?: boolean;
};

const weeks = (v: number) => `${v} ${plural(v, 'týden', 'týdny', 'týdnů')}`;
const days = (v: number) => `${v} ${plural(v, 'den', 'dny', 'dní')}`;
const ratio = (v: number) => `${fmtNum(v)}× vlastní váha`;
const tons = (v: number) => (v >= 1000 ? `${fmtNum(v / 1000)} t` : `${Math.round(v)} kg`);

export const SECTIONS: { title: string; keys: AchKey[] }[] = [
  { title: 'Trénink', keys: ['first_workout', 'workouts_total', 'streak_weeks', 'comeback', 'tonnage', 'records', 'variety', 'bodyweight', 'strength_ratio'] },
  { title: 'Termíny s trenérem', keys: ['sessions_done', 'no_excuses', 'loyal_months'] },
  { title: 'Jídlo a voda', keys: ['food_streak', 'protein_days', 'water_streak', 'kcal_weeks', 'fiber_days', 'sugar_days', 'breakfast_days', 'scanner'] },
  { title: 'Tělo', keys: ['goal_progress', 'measure_weeks'] },
  { title: 'Skryté', keys: ['new_year', 'weekend_warrior', 'challenge_hunter'] },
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
  goal_progress: { key: 'goal_progress', name: 'Na cestě k cíli', icon: 'navigate',
    rule: 'Kolik cesty od počáteční k cílové váze máš za sebou (podle posledního vážení).',
    amount: v => (v >= 100 ? 'cílová váha' : `${v} % cesty`), short: v => `${Math.round(v)} %`,
    needs: 'Zadej počáteční a cílovou váhu v Jídle → Tělo a cíl a zapisuj váhu v Pokroku.' },
  strength_ratio: { key: 'strength_ratio', name: 'Silák', icon: 'fitness',
    rule: 'Nejtěžší dřep, bench nebo mrtvý tah v poměru k tvé váze (podle poslední zapsané váhy).',
    amount: ratio, short: v => `${fmtNum(v)}×`, needs: 'Zapiš si váhu v Pokroku.' },
  workouts_total: { key: 'workouts_total', name: 'Dříč', icon: 'medal', rule: 'Zapsané tréninky celkem.',
    amount: v => `${v} ${plural(v, 'trénink', 'tréninky', 'tréninků')}` },
  loyal_months: { key: 'loyal_months', name: 'Věrný', icon: 'heart', rule: 'Celé měsíce se stejným trenérem.',
    amount: v => `${v} ${plural(v, 'měsíc', 'měsíce', 'měsíců')}`, needs: 'Počítá se od připojení k trenérovi.' },
  comeback: { key: 'comeback', name: 'Návrat', icon: 'refresh', rule: 'Trénink po aspoň 3 týdnech pauzy. Hlavně že jsi zpátky!',
    amount: () => 'návrat po pauze' },
  fiber_days: { key: 'fiber_days', name: 'Vláknina', icon: 'leaf', rule: 'Dny se splněným cílem vlákniny.',
    amount: days, needs: 'Potřebuješ cíl vlákniny – nastaví ho trenér, nebo si ho spočítáš v Jídle → Tělo a cíl.' },
  sugar_days: { key: 'sugar_days', name: 'Cukr pod kontrolou', icon: 'ice-cream',
    rule: 'Dny, kdy jsi zůstal/a pod limitem cukrů (počítají se dny se zapsanou aspoň polovinou kalorií).',
    amount: days, needs: 'Potřebuješ limit cukrů – nastaví ho trenér, nebo si ho spočítáš v Jídle → Tělo a cíl.' },
  breakfast_days: { key: 'breakfast_days', name: 'Snídaně', icon: 'sunny', rule: 'Dny se zapsanou snídaní.',
    amount: days },
  new_year: { key: 'new_year', name: 'Novoroční', icon: 'sparkles', rule: 'Trénink na Nový rok (1. 1.).',
    amount: () => 'trénink 1. 1.', hidden: true },
  weekend_warrior: { key: 'weekend_warrior', name: 'Víkendový válečník', icon: 'flash',
    rule: 'Víkendy s tréninkem v sobotu i v neděli.', amount: v => `${v} ${plural(v, 'víkend', 'víkendy', 'víkendů')}`, hidden: true },
  challenge_hunter: { key: 'challenge_hunter', name: 'Lovec výzev', icon: 'ribbon', rule: 'Splněné výzvy od trenéra.',
    amount: v => `${v} ${plural(v, 'výzva', 'výzvy', 'výzev')}`, hidden: true },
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
  const open = states.filter(s => s.next !== null && !s.def.hidden);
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

/** Skrytý odznak, který ještě nikdo nezískal – v mřížce se neukazuje */
export function isSecret(s: BadgeState) {
  return !!s.def.hidden && s.level === 0;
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
