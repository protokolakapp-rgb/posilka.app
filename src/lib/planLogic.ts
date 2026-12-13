/**
 * Jídelníček – čistá logika bez UI a databáze (testy: `npm test` → scripts/planLogic.test.mts).
 * - suggestFill: „Doplň mi den“ – 1–3 potraviny / uložená jídla v rozumných porcích, které nejlíp dorovnají, co zbývá
 * - aggregateShopping: suroviny z plánu sečtené podle názvu pro nákupní seznam
 */
import type { Remaining } from './foodFit';
import type { Meal, Nutrients } from './nutrition';

type Key = keyof Nutrients;
type Totals = Record<Key, number>;
const KEYS: Key[] = ['kcal', 'protein', 'carbs', 'sugars', 'fat', 'fiber'];
const zero = (): Totals => ({ kcal: 0, protein: 0, carbs: 0, sugars: 0, fat: 0, fiber: 0 });

export type FillCandidate<T = unknown> = {
  key: string;
  name: string;
  per100: Nutrients;
  /** porce, ze kterých se vybírá (gramy) */
  options: number[];
  src: T;
};
export type FillPick<T = unknown> = { cand: FillCandidate<T>; grams: number; n: Totals };
export type FillSuggestion<T = unknown> = { picks: FillPick<T>[]; total: Totals; penalty: number };

const at = (per100: Nutrients, g: number): Totals => {
  const t = zero();
  for (const k of KEYS) t[k] = ((per100[k] ?? 0) * g) / 100;
  return t;
};
const add = (a: Totals, b: Totals): Totals => {
  const t = zero();
  for (const k of KEYS) t[k] = a[k] + b[k];
  return t;
};

/** Porce k výběru: z obvyklé porce ½ / 1 / 1½×, jinak 50–250 g; vždy 10–400 g, zaokrouhleno na 5 g */
export function portionOptions(serving: number | null): number[] {
  const base = serving && serving > 0 ? [0.5, 1, 1.5].map(x => x * serving) : [50, 100, 150, 200, 250];
  return [...new Set(base.map(g => Math.round(g / 5) * 5).filter(g => g >= 10 && g <= 400))];
}

/** Na jeden zátah se doplňuje nejvýš „jeden chod“ – 40 % denních kalorií */
export const MEAL_SHARE = 0.4;

/** Zbývá víc, než se vejde do jednoho chodu? Pak se návrhy dělají na jeden chod (cíle se poměrně zmenší). */
export function mealSized(rem: Remaining): boolean {
  return !!rem.goal.kcal && (rem.left.kcal ?? 0) > rem.goal.kcal * MEAL_SHARE;
}

function mealTarget(rem: Remaining): Remaining {
  if (!mealSized(rem)) return rem;
  const f = (rem.goal.kcal! * MEAL_SHARE) / rem.left.kcal!;
  const gap = { ...rem.gap }, left = { ...rem.left };
  for (const k of Object.keys(gap) as (keyof typeof gap)[]) if (gap[k]! > 0) gap[k] = gap[k]! * f;
  for (const k of Object.keys(left) as (keyof typeof left)[]) if (left[k]! > 0) left[k] = left[k]! * f;
  return { ...rem, gap, left };
}

const W = { protein: 3, fiber: 0.7, carbs: 1, fat: 1 } as const;

/**
 * Jak daleko je den od cílů po přidání `a` (menší = lepší).
 * Chybějící bílkoviny/vláknina/sacharidy/tuky a kalorie (pod i nad cílem) kvadraticky; přešvihnutý limit (+10 %, cukry max) tvrdě.
 */
export function fillPenalty(rem: Remaining, a: Totals): number {
  let pen = 0;
  for (const k of ['protein', 'fiber', 'carbs', 'fat'] as const) {
    const gap = rem.gap[k], goal = rem.goal[k];
    if (gap == null || !goal) continue;
    const miss = Math.max(0, gap - a[k]);
    pen += W[k] * (miss / goal) ** 2;
    // bílkovin a vlákniny víc nevadí, ale hodně přes cíl (+20 %) je zbytečné
    if (k === 'protein' || k === 'fiber') {
      const extra = a[k] - Math.max(0, gap) - 0.2 * goal;
      if (extra > 0) pen += 0.5 * (extra / goal) ** 2;
    }
  }
  if (rem.left.kcal != null && rem.goal.kcal) pen += 2 * ((rem.left.kcal - a.kcal) / rem.goal.kcal) ** 2;
  for (const k of ['kcal', 'carbs', 'fat', 'sugars'] as const) {
    const room = rem.room[k], goal = rem.goal[k];
    if (room == null || !goal) continue;
    const over = a[k] - Math.max(0, room);
    if (over > 0.5) pen += 5 + 50 * (over / goal) ** 2;
  }
  return pen;
}

/** Má smysl něco doplňovat? (zbývá aspoň 120 kcal nebo 12 g bílkovin) */
export function worthFilling(rem: Remaining | null): boolean {
  if (!rem) return false;
  return (rem.left.kcal ?? 0) >= 120 || (rem.gap.protein ?? 0) >= 12;
}

/**
 * Návrhy, jak dorovnat den: každý začíná jinou „nejlepší první“ potravinou a hladově přidává další (nejvýš `maxPicks`),
 * dokud se den zlepšuje. Vrací nejvýš `count` různých návrhů seřazených od nejlepšího.
 */
export function suggestFill<T>(cands: FillCandidate<T>[], full: Remaining | null, count = 3, maxPicks = 3): FillSuggestion<T>[] {
  if (!full || !worthFilling(full) || !cands.length) return [];
  const rem = mealTarget(full);
  const base = fillPenalty(rem, zero());
  const best = (total: Totals, used: Set<string>) => {
    let out: { pick: FillPick<T>; pen: number } | null = null;
    for (const cand of cands) {
      if (used.has(cand.key)) continue;
      for (const g of cand.options) {
        const n = at(cand.per100, g);
        const pen = fillPenalty(rem, add(total, n));
        if (!out || pen < out.pen) out = { pick: { cand, grams: g, n }, pen };
      }
    }
    return out;
  };
  // nejlepší první krok pro každou potravinu → začátky návrhů
  const starts = cands.map(cand => {
    let b: { pick: FillPick<T>; pen: number } | null = null;
    for (const g of cand.options) {
      const n = at(cand.per100, g);
      const pen = fillPenalty(rem, n);
      if (!b || pen < b.pen) b = { pick: { cand, grams: g, n }, pen };
    }
    return b!;
  }).filter(s => s && s.pen < base - 0.005).sort((a, b) => a.pen - b.pen);

  const out: FillSuggestion<T>[] = [];
  const seen = new Set<string>();
  for (const s of starts.slice(0, count * 3)) {
    const picks = [s.pick];
    let total = s.pick.n, pen = s.pen;
    const used = new Set([s.pick.cand.key]);
    while (picks.length < maxPicks) {
      const nx = best(total, used);
      if (!nx || nx.pen > pen - 0.005) break;
      picks.push(nx.pick); total = add(total, nx.pick.n); pen = nx.pen; used.add(nx.pick.cand.key);
    }
    // doladit porce: u každé položky zkusit ostatní porce, dokud se den zlepšuje (hladový výběr porce nevrací)
    for (let round = 0; round < 3; round++) {
      let better = false;
      for (let i = 0; i < picks.length; i++) {
        const rest = picks.reduce((t, p, j) => (j === i ? t : add(t, p.n)), zero());
        for (const g of picks[i].cand.options) {
          const n = at(picks[i].cand.per100, g);
          const p2 = fillPenalty(rem, add(rest, n));
          if (p2 < pen - 1e-6) { picks[i] = { cand: picks[i].cand, grams: g, n }; pen = p2; better = true; }
        }
      }
      if (!better) break;
    }
    total = picks.reduce((t, p) => add(t, p.n), zero());
    const sig = picks.map(p => p.cand.key).sort().join('|');
    if (seen.has(sig)) continue;
    seen.add(sig);
    out.push({ picks, total, penalty: pen });
    if (out.length >= count) break;
  }
  return out.sort((a, b) => a.penalty - b.penalty);
}

/** Chod podle hodiny (výchozí volba při přidávání návrhu) */
export function mealForHour(h: number): Meal {
  if (h < 10) return 'snidane';
  if (h < 14) return 'obed';
  if (h < 17) return 'svacina';
  return 'vecere';
}

// ---------- nákupní seznam ----------

export type Ingredient = { name: string; brand?: string | null; grams: number };
export type ShoppingLine = { key: string; name: string; grams: number; uses: number };

export const shoppingKey = (name: string) => name.trim().toLocaleLowerCase('cs').replace(/\s+/g, ' ').slice(0, 160);

/** Suroviny z (nesnědených) položek plánu sečtené podle názvu; `uses` = v kolika položkách plánu je */
export function aggregateShopping(items: { id: string; ingredients: Ingredient[] }[]): ShoppingLine[] {
  const map = new Map<string, ShoppingLine & { ids: Set<string> }>();
  for (const it of items) {
    for (const i of it.ingredients ?? []) {
      const key = shoppingKey(i.name ?? '');
      if (!key || !(i.grams > 0)) continue;
      const cur = map.get(key) ?? { key, name: i.name.trim(), grams: 0, uses: 0, ids: new Set<string>() };
      cur.grams += i.grams;
      cur.ids.add(it.id);
      cur.uses = cur.ids.size;
      map.set(key, cur);
    }
  }
  return [...map.values()]
    .map(({ ids: _ids, ...l }) => ({ ...l, grams: Math.round(l.grams * 10) / 10 }))
    .sort((a, b) => a.name.localeCompare(b.name, 'cs'));
}

/** Pondělí týdne, ve kterém je `day` (YYYY-MM-DD) */
export function weekStart(day: string): string {
  const d = new Date(`${day}T12:00:00`);
  const dow = (d.getDay() + 6) % 7; // po = 0
  d.setDate(d.getDate() - dow);
  return d.toISOString().slice(0, 10);
}

/** `day` + n dní (YYYY-MM-DD) */
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00`);
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}
