import type Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { fmtNum } from './format';
import { supabase } from './supabase';
import { thousandsL, tn, tx, u } from './i18n';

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
  | 'team_player'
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

const weeks = (v: number) => tn(v, 'týden|týdny|týdnů');
const days = (v: number) => tn(v, 'den|dny|dní');
const ratio = (v: number) => tx('{p0}× vlastní váha', { p0: fmtNum(v) });
const tons = (v: number) => (v >= 1000 ? `${fmtNum(v / 1000)} ${u('t')}` : `${Math.round(v)} ${u('kg')}`);

export const SECTIONS: { title: string; keys: AchKey[] }[] = [
  { get title() { return tx('Trénink'); }, keys: ['first_workout', 'workouts_total', 'streak_weeks', 'comeback', 'tonnage', 'records', 'variety', 'bodyweight', 'strength_ratio'] },
  { get title() { return tx('Termíny s trenérem'); }, keys: ['sessions_done', 'no_excuses', 'loyal_months'] },
  { get title() { return tx('Jídlo a voda'); }, keys: ['food_streak', 'protein_days', 'water_streak', 'kcal_weeks', 'fiber_days', 'sugar_days', 'breakfast_days', 'scanner'] },
  { get title() { return tx('Tělo'); }, keys: ['goal_progress', 'measure_weeks'] },
  { get title() { return tx('Komunita'); }, keys: ['team_player'] },
  { get title() { return tx('Skryté'); }, keys: ['new_year', 'weekend_warrior', 'challenge_hunter'] },
];

export const ACHIEVEMENTS: Record<AchKey, AchDef> = {
  first_workout: { key: 'first_workout', get name() { return tx('První krok'); }, icon: 'footsteps', get rule() { return tx('Zapiš první trénink.'); },
    amount: () => tx('první trénink') },
  streak_weeks: { key: 'streak_weeks', get name() { return tx('Série'); }, icon: 'flame', get rule() { return tx('Týdny po sobě s aspoň 2 tréninky.'); },
    amount: weeks },
  tonnage: { key: 'tonnage', get name() { return tx('Tunový klub'); }, icon: 'barbell', get rule() { return tx('Celkem zvednuto: série × opakování × kg.'); },
    amount: tons, short: v => fmtNum(v / 1000) },
  records: { key: 'records', get name() { return tx('Rekordman'); }, icon: 'trophy', get rule() { return tx('Nové osobní rekordy – víc kil než kdykoli dřív u stejného cviku.'); },
    amount: v => tn(v, 'rekord|rekordy|rekordů') },
  variety: { key: 'variety', get name() { return tx('Všestranný'); }, icon: 'apps', get rule() { return tx('Různé cviky v tvých trénincích.'); },
    amount: v => tn(v, 'cvik|cviky|cviků') },
  bodyweight: { key: 'bodyweight', get name() { return tx('Vlastní váha'); }, icon: 'body',
    get rule() { return tx('Dřep aspoň tvou váhu, bench aspoň tvou váhu, mrtvý tah aspoň 1,5× tvou váhu (podle poslední zapsané váhy).'); },
    amount: v => tx('{v} ze 3', { v: v }), get needs() { return tx('Zapiš si váhu v Pokroku.'); } },
  sessions_done: { key: 'sessions_done', get name() { return tx('Spolehlivý'); }, icon: 'calendar', get rule() { return tx('Absolvované potvrzené termíny s trenérem.'); },
    amount: v => tn(v, 'termín|termíny|termínů') },
  no_excuses: { key: 'no_excuses', get name() { return tx('Bez výmluv'); }, icon: 'shield-checkmark', get rule() { return tx('Termíny v řadě, které jsi nezrušil/a.'); },
    amount: v => tx('{v} v řadě', { v: v }) },
  food_streak: { key: 'food_streak', get name() { return tx('Zapisovatel'); }, icon: 'restaurant', get rule() { return tx('Dny v řadě se zapsaným jídlem. Jeden vynechaný den za týden se odpouští.'); },
    amount: days },
  protein_days: { key: 'protein_days', get name() { return tx('Proteinová mašina'); }, icon: 'fish', get rule() { return tx('Dny se splněným cílem bílkovin.'); },
    amount: days, get needs() { return tx('Potřebuješ cíl bílkovin – nastaví ho trenér (bez trenéra v Jídle → Cíle).'); } },
  water_streak: { key: 'water_streak', get name() { return tx('Pitný režim'); }, icon: 'water', get rule() { return tx('Dny v řadě se splněným cílem vody. Jeden vynechaný den za týden se odpouští.'); },
    amount: days, get needs() { return tx('Potřebuješ cíl vody – nastaví ho trenér (bez trenéra v Jídle → Cíle).'); } },
  kcal_weeks: { key: 'kcal_weeks', get name() { return tx('V cíli'); }, icon: 'locate', get rule() { return tx('Týdny, kdy jsi měl/a kalorie aspoň 5 dní v pásmu ±10 % cíle.'); },
    amount: weeks, get needs() { return tx('Potřebuješ cíl kalorií – nastaví ho trenér (bez trenéra v Jídle → Cíle).'); } },
  scanner: { key: 'scanner', get name() { return tx('Skener'); }, icon: 'barcode', get rule() { return tx('Různé výrobky přidané naskenováním čárového kódu.'); },
    amount: v => tn(v, 'výrobek|výrobky|výrobků') },
  measure_weeks: { key: 'measure_weeks', get name() { return tx('Měřím se'); }, icon: 'analytics', get rule() { return tx('Týdny po sobě s aspoň jedním zápisem váhy.'); },
    amount: weeks },
  goal_progress: { key: 'goal_progress', get name() { return tx('Na cestě k cíli'); }, icon: 'navigate',
    get rule() { return tx('Kolik cesty od počáteční k cílové váze máš za sebou (podle posledního vážení).'); },
    amount: v => (v >= 100 ? tx('cílová váha') : tx('{v} % cesty', { v: v })), short: v => `${Math.round(v)} %`,
    get needs() { return tx('Zadej počáteční a cílovou váhu v Jídle → Tělo a cíl a zapisuj váhu v Pokroku.'); } },
  strength_ratio: { key: 'strength_ratio', get name() { return tx('Silák'); }, icon: 'fitness',
    get rule() { return tx('Nejtěžší dřep, bench nebo mrtvý tah v poměru k tvé váze (podle poslední zapsané váhy).'); },
    amount: ratio, short: v => `${fmtNum(v)}×`, get needs() { return tx('Zapiš si váhu v Pokroku.'); } },
  workouts_total: { key: 'workouts_total', get name() { return tx('Dříč'); }, icon: 'medal', get rule() { return tx('Zapsané tréninky celkem.'); },
    amount: v => tn(v, 'trénink|tréninky|tréninků') },
  loyal_months: { key: 'loyal_months', get name() { return tx('Věrný'); }, icon: 'heart', get rule() { return tx('Celé měsíce se stejným trenérem.'); },
    amount: v => tn(v, 'měsíc|měsíce|měsíců'), get needs() { return tx('Počítá se od připojení k trenérovi.'); } },
  comeback: { key: 'comeback', get name() { return tx('Návrat'); }, icon: 'refresh', get rule() { return tx('Trénink po aspoň 3 týdnech pauzy. Hlavně že jsi zpátky!'); },
    amount: () => tx('návrat po pauze') },
  fiber_days: { key: 'fiber_days', get name() { return tx('Vláknina'); }, icon: 'leaf', get rule() { return tx('Dny se splněným cílem vlákniny.'); },
    amount: days, get needs() { return tx('Potřebuješ cíl vlákniny – nastaví ho trenér, nebo si ho spočítáš v Jídle → Tělo a cíl.'); } },
  sugar_days: { key: 'sugar_days', get name() { return tx('Cukr pod kontrolou'); }, icon: 'ice-cream',
    get rule() { return tx('Dny, kdy jsi zůstal/a pod limitem cukrů (počítají se dny se zapsanou aspoň polovinou kalorií).'); },
    amount: days, get needs() { return tx('Potřebuješ limit cukrů – nastaví ho trenér, nebo si ho spočítáš v Jídle → Tělo a cíl.'); } },
  breakfast_days: { key: 'breakfast_days', get name() { return tx('Snídaně'); }, icon: 'sunny', get rule() { return tx('Dny se zapsanou snídaní.'); },
    amount: days },
  new_year: { key: 'new_year', get name() { return tx('Novoroční'); }, icon: 'sparkles', get rule() { return tx('Trénink na Nový rok (1. 1.).'); },
    amount: () => tx('trénink 1. 1.'), hidden: true },
  weekend_warrior: { key: 'weekend_warrior', get name() { return tx('Víkendový válečník'); }, icon: 'flash',
    get rule() { return tx('Víkendy s tréninkem v sobotu i v neděli.'); }, amount: v => tn(v, 'víkend|víkendy|víkendů'), hidden: true },
  challenge_hunter: { key: 'challenge_hunter', get name() { return tx('Lovec výzev'); }, icon: 'ribbon', get rule() { return tx('Splněné výzvy od trenéra.'); },
    amount: v => tn(v, 'výzva|výzvy|výzev'), hidden: true },
  team_player: { key: 'team_player', get name() { return tx('Týmový hráč'); }, icon: 'people-circle',
    get rule() { return tx('Týmové výzvy skupiny, které jste splnili nebo vyhráli a ty jsi k nim přispěl/a (výzvy aspoň na 7 dní).'); },
    amount: v => tn(v, 'týmová výzva|týmové výzvy|týmových výzev'), get needs() { return tx('Přidej se ke skupině v Komunitě → Skupiny a zapoj se do týmové výzvy.'); } },
  mentor: { key: 'mentor', get name() { return tx('Mentor'); }, icon: 'people', get rule() { return tx('Klienti, kteří s tebou trénují.'); },
    amount: v => tn(v, 'klient|klienti|klientů') },
  full_calendar: { key: 'full_calendar', get name() { return tx('Plný kalendář'); }, icon: 'calendar-number', get rule() { return tx('Aspoň 20 absolvovaných termínů v jednom měsíci.'); },
    amount: v => tn(v, '{n} termín za měsíc|{n} termíny za měsíc|{n} termínů za měsíc') },
  profile_card: { key: 'profile_card', get name() { return tx('Vizitka'); }, icon: 'id-card', get rule() { return tx('Vyplněný veřejný profil: zobrazit v seznamu, o mně, město, zaměření a cena.'); },
    amount: () => tx('vyplněný profil'), get needs() { return tx('Vyplň veřejný profil v Profilu → Upravit veřejný profil.'); } },
  mover: { key: 'mover', get name() { return tx('Hybatel'); }, icon: 'rocket', get rule() { return tx('Výzvy, které tví klienti splnili.'); },
    amount: v => tn(v, 'splněná výzva|splněné výzvy|splněných výzev') },
};

export const ALL_KEYS = SECTIONS.flatMap(s => s.keys);

/** Odznaky trenéra (fáze 3) */
export const TRAINER_SECTIONS: { title: string; keys: AchKey[] }[] = [
  { get title() { return tx('Trenér'); }, keys: ['mentor', 'full_calendar', 'profile_card', 'mover'] },
];
/** Odznaky, které dávají smysl jen s trenérem (při vypnutých trenérech se ukážou, jen když už jsou získané) */
export const TRAINER_BOUND: AchKey[] = ['sessions_done', 'no_excuses', 'loyal_months', 'challenge_hunter'];
/** Odznaky komunity (při vypnuté komunitě se ukážou, jen když už jsou získané) */
export const SOCIAL_BOUND: AchKey[] = ['team_player'];

export const TRAINER_KEYS = TRAINER_SECTIONS.flatMap(s => s.keys);

/** Zvláštní odznaky bez prahů (fáze 2): každý zisk je další „úroveň“ 1, 2, 3… s vlastním názvem (label). */
export type SpecialKey = 'kudos' | 'goal_done' | 'challenge' | 'season';
export type AnyKey = AchKey | SpecialKey;

export const SPECIAL: Record<SpecialKey, { name: string; icon: IconName; rule: string }> = {
  kudos: { get name() { return tx('Pochvala od trenéra'); }, icon: 'thumbs-up', get rule() { return tx('Trenér tě pochválil.'); } },
  goal_done: { get name() { return tx('Cíl splněn'); }, icon: 'flag', get rule() { return tx('Trenér potvrdil, že jsi splnil/a svůj cíl.'); } },
  challenge: { get name() { return tx('Výzva splněna'); }, icon: 'ribbon', get rule() { return tx('Dokončil/a jsi výzvu od trenéra.'); } },
  season: { get name() { return tx('Sezóna splněna'); }, icon: 'snow', get rule() { return tx('Splnil/a jsi všechny cíle sezóny od Posilky.'); } },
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

export const TIER_NAME: Record<Tier, string> = { get bronze() { return tx('Bronz'); }, get silver() { return tx('Stříbro'); }, get gold() { return tx('Zlato'); } };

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
  if (e.key === 'kudos' || TRAINER_KEYS.includes(e.key as AchKey)) return 0;   // trenérské odznaky XP nedávají

  if (e.key === 'challenge' || e.key === 'goal_done') return 100;
  if (e.key === 'season') return 150;          // odznak +50 a splněná sezóna +100
  return e.tier >= (tiers[e.key as AchKey]?.length ?? 1) ? 100 : 50;
}

/** Styl zvláštního odznaku: cíl, výzva a sezóna zlato, pochvala stříbro */
export const specialTier = (k: SpecialKey): Tier => (k === 'kudos' ? 'silver' : 'gold');

// ---------- úrovně podle XP ----------

export const LEVELS = [
  { get name() { return tx('Nováček'); }, min: 0 }, { get name() { return tx('Pravidelný'); }, min: 300 }, { get name() { return tx('Bojovník'); }, min: 1000 },
  { get name() { return tx('Železo'); }, min: 2500 }, { get name() { return tx('Ocel'); }, min: 5000 }, { get name() { return tx('Titan'); }, min: 10000 }, { get name() { return tx('Legenda'); }, min: 20000 },
];

export function levelFor(xp: number) {
  let i = 0;
  while (i + 1 < LEVELS.length && xp >= LEVELS[i + 1].min) i++;
  const next = LEVELS[i + 1] ?? null;
  const ratio = next ? (xp - LEVELS[i].min) / (next.min - LEVELS[i].min) : 1;
  return { index: i + 1, name: LEVELS[i].name, min: LEVELS[i].min, next: next?.min ?? null, nextName: next?.name ?? null, ratio };
}

/** „1 250“ – tisíce oddělené mezerou */
export const thousands = (n: number) => thousandsL(n);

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
  if (s.next === null) return tx('Vše získáno');
  return `${f(Math.min(s.value, s.next))} / ${f(s.next)}${s.def.key === 'tonnage' ? ' t' : ''}`;
}

/** Skrytý odznak, který ještě nikdo nezískal – v mřížce se neukazuje */
export function isSecret(s: BadgeState) {
  return !!s.def.hidden && s.level === 0;
}

/** „Série · 4 týdny“ – název získané úrovně */
export function tierTitle(key: AnyKey, tier: number, thresholds: number[], label?: string | null) {
  if (isSpecial(key)) return label ? `${SPECIAL[key].name} · ${tx(label)}` : SPECIAL[key].name;
  const def = ACHIEVEMENTS[key];
  if (!def) return key;
  if (thresholds.length <= 1) return def.name;
  return `${def.name} · ${def.amount(thresholds[tier - 1] ?? 0)}`;
}

// ---------- databáze ----------

/** `trainer` = trenérské ukazatele (Režim Trenér, vlastní odznaky) */
export async function getProgress(clientId: string, trainer = false): Promise<Progress> {
  const { data, error } = await supabase.rpc('achievement_progress', trainer ? { p_client: clientId, p_trainer: true } : { p_client: clientId });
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
  return tx('Mám nový odznak v Posilce 🏅 {title} 💪', { title: title });
}
