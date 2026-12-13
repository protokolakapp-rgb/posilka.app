import type Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { fmtNum } from '@/lib/format';
import { tn, tx } from '@/lib/i18n';
import { mmss } from '@/lib/roundTimer';
import { supabase } from '@/lib/supabase';
import type { Combat } from '@/lib/types';

/**
 * Sporty pro „sportovní“ trénink (workouts.kind = 'sport', 20261213090000_sport_workouts.sql).
 * Klíč se ukládá do workouts.sport (a–z a podtržítko) – nový sport = nový řádek tady, databáze se nemění.
 * Zátěž tréninku = minuty × náročnost (RPE 1–10); kde chybí, odhad 60 min a 6 (stejně jako _workout_load v SQL).
 */
type Icon = ComponentProps<typeof Ionicons>['name'];
export type SportGroup = 'combat' | 'endurance' | 'team' | 'other';
export type Sport = { key: string; group: SportGroup; icon: Icon; label: string; distance?: boolean };

const S = (key: string, group: SportGroup, icon: Icon, label: () => string, distance = false): Sport =>
  ({ key, group, icon, distance, get label() { return label(); } });

export const SPORTS: Sport[] = [
  S('box', 'combat', 'hand-left', () => tx('Box')),
  S('kickbox', 'combat', 'hand-left', () => tx('Kickbox')),
  S('muay_thai', 'combat', 'hand-left', () => tx('Thajský box')),
  S('mma', 'combat', 'hand-left', () => tx('MMA')),
  S('bjj', 'combat', 'body', () => tx('Brazilské jiu-jitsu')),
  S('judo', 'combat', 'body', () => tx('Judo')),
  S('wrestling', 'combat', 'body', () => tx('Zápas')),
  S('karate', 'combat', 'body', () => tx('Karate')),
  S('taekwondo', 'combat', 'body', () => tx('Taekwondo')),
  S('run', 'endurance', 'walk', () => tx('Běh'), true),
  S('bike', 'endurance', 'bicycle', () => tx('Kolo'), true),
  S('swim', 'endurance', 'water', () => tx('Plavání'), true),
  S('walk', 'endurance', 'walk', () => tx('Chůze'), true),
  S('hike', 'endurance', 'trail-sign', () => tx('Turistika'), true),
  S('row', 'endurance', 'boat', () => tx('Veslování'), true),
  S('ski', 'endurance', 'snow', () => tx('Lyže'), true),
  S('football', 'team', 'football', () => tx('Fotbal')),
  S('hockey', 'team', 'disc', () => tx('Hokej')),
  S('basketball', 'team', 'basketball', () => tx('Basketbal')),
  S('volleyball', 'team', 'tennisball', () => tx('Volejbal')),
  S('floorball', 'team', 'disc', () => tx('Florbal')),
  S('tennis', 'other', 'tennisball', () => tx('Tenis')),
  S('squash', 'other', 'tennisball', () => tx('Squash / badminton')),
  S('climb', 'other', 'trending-up', () => tx('Lezení')),
  S('calisthenics', 'other', 'body', () => tx('Kalistenika')),
  S('functional', 'other', 'flame', () => tx('Kruhový / funkční trénink')),
  S('yoga', 'other', 'flower', () => tx('Jóga / strečink')),
  S('dance', 'other', 'musical-notes', () => tx('Tanec')),
  S('other', 'other', 'ellipsis-horizontal-circle', () => tx('Jiný sport')),
];

export const SPORT_GROUPS: { key: SportGroup; label: string }[] = [
  { key: 'combat', get label() { return tx('Bojové sporty'); } },
  { key: 'endurance', get label() { return tx('Vytrvalost'); } },
  { key: 'team', get label() { return tx('Týmové'); } },
  { key: 'other', get label() { return tx('Ostatní'); } },
];

export const sportOf = (key: string | null | undefined): Sport | null => SPORTS.find(s => s.key === key) ?? (key ? SPORTS[SPORTS.length - 1] : null);

/** Náročnost (RPE) – slovně, ať se dá vybrat bez znalosti stupnice */
export const rpeLabel = (r: number) =>
  r <= 2 ? tx('lehké') : r <= 4 ? tx('v pohodě') : r <= 6 ? tx('středně těžké') : r <= 8 ? tx('těžké') : tx('na maximum');

/** Zátěž tréninku (minuty × RPE); bez údajů odhad 60 min × 6 – stejně jako v databázi */
export const workoutLoad = (w: { duration_min?: number | null; rpe?: number | null }) => (w.duration_min ?? 60) * (w.rpe ?? 6);

export const loadText = (n: number) => tx('zátěž {n}', { n: fmtNum(Math.round(n)) });

// ---------- modul Sporty: bojové sporty a pásky (20261213130000_sports_module.sql) ----------

export const isCombat = (key: string | null | undefined) => sportOf(key)?.group === 'combat';

/** „6 kol × 3 min · sparing 3“ */
export function combatText(c: Combat | null | undefined): string | null {
  if (!c) return null;
  const parts = [
    c.rounds ? `${tn(c.rounds, '{n} kolo|{n} kola|{n} kol')}${c.round_min ? ` × ${mmss(Math.round(c.round_min * 60))}` : ''}` : null,
    c.sparring ? tx('sparing {n}', { n: c.sparring }) : null,
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : null;
}

export type BeltArt = 'bjj' | 'judo' | 'karate' | 'taekwondo';
export type BeltKey = 'white' | 'yellow' | 'orange' | 'green' | 'blue' | 'purple' | 'red' | 'brown' | 'black';
export type Belt = { art: BeltArt; belt: BeltKey; degree: number; since: string | null };

/** Pásky podle umění (zjednodušené pořadí, které se v Česku používá nejčastěji); BJJ má proužky 0–4, ostatní stupeň (dan u černého) */
export const BELT_ARTS: { art: BeltArt; sport: string; belts: BeltKey[]; degree: 'stripes' | 'dan' }[] = [
  { art: 'bjj', sport: 'bjj', belts: ['white', 'blue', 'purple', 'brown', 'black'], degree: 'stripes' },
  { art: 'judo', sport: 'judo', belts: ['white', 'yellow', 'orange', 'green', 'blue', 'brown', 'black'], degree: 'dan' },
  { art: 'karate', sport: 'karate', belts: ['white', 'yellow', 'orange', 'green', 'blue', 'purple', 'brown', 'black'], degree: 'dan' },
  { art: 'taekwondo', sport: 'taekwondo', belts: ['white', 'yellow', 'green', 'blue', 'red', 'black'], degree: 'dan' },
];

export const beltName = (b: BeltKey) => ({
  white: tx('bílý'), yellow: tx('žlutý'), orange: tx('oranžový'), green: tx('zelený'), blue: tx('modrý'),
  purple: tx('fialový'), red: tx('červený'), brown: tx('hnědý'), black: tx('černý'),
})[b];

/** Skutečné barvy pásků (obsah, ne barvy rozhraní – v obou režimech stejné) */
export const beltHex = (b: BeltKey) => ({
  white: '#F5F5F2', yellow: '#F2C230', orange: '#F07F1E', green: '#2E9A4E', blue: '#2563C9',
  purple: '#7B3FB5', red: '#D2262E', brown: '#7A4A26', black: '#141414',
})[b];

export const beltText = (b: Belt) => {
  const kind = BELT_ARTS.find(a => a.art === b.art)!;
  const deg = !b.degree ? '' : kind.degree === 'stripes' ? ` · ${tn(b.degree, '{n} proužek|{n} proužky|{n} proužků')}` : b.belt === 'black' ? ` · ${tx('{n}. dan', { n: b.degree })}` : '';
  return `${tx('{belt} pásek', { belt: beltName(b.belt) })}${deg}`;
};

export async function myBelts(): Promise<Belt[]> {
  const { data, error } = await supabase.from('martial_belts').select('art, belt, degree, since');
  if (error) throw error;
  return data as Belt[];
}

export async function saveBelt(b: Belt) {
  const { error } = await supabase.from('martial_belts').upsert({ art: b.art, belt: b.belt, degree: b.degree, since: b.since }, { onConflict: 'user_id,art' });
  if (error) throw error;
}

export async function deleteBelt(art: BeltArt) {
  const { error } = await supabase.from('martial_belts').delete().eq('art', art);
  if (error) throw error;
}

/** Pásky člověka (soukromí jako tréninky) */
export async function personBelts(id: string): Promise<Belt[]> {
  const { data, error } = await supabase.rpc('person_belts', { p_user: id });
  if (error) throw error;
  return (data ?? []) as Belt[];
}
