/** Strom dovedností (fáze 8, modul Gamifikace) – 20261210130000_skill_tree.sql.
 *  Body (1 za 200 XP), odemykání a přerozdělení hlídá databáze; tady jsou názvy, odměny a podmínky. */
import type Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { tx } from './i18n';
import { supabase } from './supabase';

export type Branch = 'str' | 'end' | 'dis' | 'nut' | 'con';
export type Skills = {
  xp: number; earned: number; spent: number; free: number; next_in: number;
  owned: string[]; gates: Record<Branch, boolean>; quests_done: number;
  reset_at: string | null; can_reset: boolean;
};
type IconName = ComponentProps<typeof Ionicons>['name'];

/** Ikona na barvě větve – barvy větví jsou stejné ve světlém i tmavém režimu, proto i bílá je pevná */
export const ON_BRANCH = '#FFFFFF';

export const BRANCHES: { key: Branch; icon: IconName; color: string; name: string; about: string; gate: string }[] = [
  { key: 'str', icon: 'barbell', color: '#D7263D', get name() { return tx('Síla'); },
    get about() { return tx('tuny, rekordy, silové cviky'); }, get gate() { return tx('celkem zvednutých 100 t (odznak Tunový klub, 3. úroveň)'); } },
  { key: 'end', icon: 'pulse', color: '#2E86DE', get name() { return tx('Vytrvalost'); },
    get about() { return tx('hodně tréninků, dlouhé série'); }, get gate() { return tx('50 tréninků (odznak Dříč, 2. úroveň)'); } },
  { key: 'dis', icon: 'checkmark-done', color: '#6C5CE7', get name() { return tx('Disciplína'); },
    get about() { return tx('úkoly a výzvy'); }, get gate() { return tx('30 splněných úkolů'); } },
  { key: 'nut', icon: 'nutrition', color: '#2FA84F', get name() { return tx('Výživa'); },
    get about() { return tx('jídlo, bílkoviny, voda'); }, get gate() { return tx('jídlo zapsané 30 dní v řadě (odznak Zapisovatel, 3. úroveň)'); } },
  { key: 'con', icon: 'flame', color: '#FF5A1F', get name() { return tx('Konzistence'); },
    get about() { return tx('týdny po sobě, aktivní dny'); }, get gate() { return tx('série 8 týdnů po sobě (odznak Série, 3. úroveň)'); } },
];
export const branch = (b: Branch) => BRANCHES.find(x => x.key === b)!;

/** Políčka: cena = pořadí (1–5); odměna po řadě pozadí, titul, doplněk, oblečení, mistrovský titul */
export type Node = { key: string; branch: Branch; tier: number; cost: number; reward: { kind: 'item'; key: string } | { kind: 'title'; key: string } };
export const NODES: Node[] = BRANCHES.flatMap(b => [1, 2, 3, 4, 5].map(tier => ({
  key: `${b.key}_${tier}`, branch: b.key, tier, cost: tier,
  reward: tier === 1 ? { kind: 'item' as const, key: `bg_${b.key}` }
    : tier === 2 ? { kind: 'title' as const, key: `sk_${b.key}` }
    : tier === 3 ? { kind: 'item' as const, key: `acc_${b.key}` }
    : tier === 4 ? { kind: 'item' as const, key: `top_${b.key}` }
    : { kind: 'title' as const, key: `master_${b.key}` },
})));
export const nodeByItem = (item: string) => NODES.find(n => n.reward.kind === 'item' && n.reward.key === item);

/** Úroveň větve = nejvyšší odemčené políčko */
export const branchLevel = (owned: string[], b: Branch) => Math.max(0, ...NODES.filter(n => n.branch === b && owned.includes(n.key)).map(n => n.tier));
/** Dá se teď něco odemknout? (pro řádek na Přehledu) */
export function canUnlockSomething(s: Skills) {
  return BRANCHES.some(b => {
    const next = NODES.find(n => n.branch === b.key && n.tier === branchLevel(s.owned, b.key) + 1);
    return next && next.cost <= s.free && (next.tier < 5 || s.gates[b.key]);
  });
}

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data as T;
}
export const mySkills = () => rpc<Skills>('my_skills');
export const skillUnlock = (key: string) => rpc<Skills>('skill_unlock', { p_key: key });
export const skillReset = () => rpc<Skills>('skill_reset');
export const skillLevels = (user: string) => rpc<Record<Branch, number> | null>('skill_levels', { p_user: user });
