import type Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { fmtNum } from '@/lib/format';
import { tx } from '@/lib/i18n';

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
