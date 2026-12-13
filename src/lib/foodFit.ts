/**
 * „Podle mých maker“: posouzení potraviny vůči tomu, co dnes zbývá.
 * - cíle k doplnění: bílkoviny, vláknina (víc nevadí)
 * - limity: kalorie, sacharidy, tuky (cíl + 10 % tolerance, stejně jako odznak V cíli), cukry (pevné maximum)
 * Porce = obvyklá porce potraviny, jinak 100 g. Chybějící hodnota (null) se nepočítá ani jako doplnění, ani jako překročení.
 * Čisté funkce bez UI – testy: `node --experimental-strip-types scripts/foodFit.test.mts`.
 */
import type { FoodItem, Goals, Nutrients } from './nutrition';

export type FitKey = 'protein' | 'fiber' | 'kcal' | 'carbs' | 'fat' | 'sugars';
type Totals = Record<keyof Nutrients, number>;

/** Kolik dnes zbývá: `gap` = do cíle (k doplnění), `room` = do limitu (může být záporné = už přes) */
export type Remaining = {
  gap: Partial<Record<'protein' | 'fiber' | 'carbs' | 'fat', number>>;
  room: Partial<Record<'kcal' | 'carbs' | 'fat' | 'sugars', number>>;
  goal: Partial<Record<FitKey, number>>;
  /** do cíle bez tolerance (k zobrazení „Zbývá dnes“), záporné = přes */
  left: Partial<Record<FitKey, number>>;
};

export const LIMIT_TOLERANCE = 0.1;
/** menší porci už nemá smysl nabízet – co se nevejde ani takhle, schová se */
export const MIN_GRAMS = 30;

const round1 = (n: number) => Math.round(n * 10) / 10;
const pos = (n: number | null | undefined): n is number => typeof n === 'number' && n > 0;

export function remaining(goals: Pick<Goals, 'kcal' | 'protein' | 'carbs' | 'fat' | 'fiber' | 'sugars_max'> | null, eaten: Totals): Remaining | null {
  if (!goals) return null;
  const r: Remaining = { gap: {}, room: {}, goal: {}, left: {} };
  if (pos(goals.protein)) { r.gap.protein = goals.protein - eaten.protein; r.goal.protein = goals.protein; }
  if (pos(goals.fiber)) { r.gap.fiber = goals.fiber - eaten.fiber; r.goal.fiber = goals.fiber; }
  if (pos(goals.kcal)) { r.room.kcal = goals.kcal * (1 + LIMIT_TOLERANCE) - eaten.kcal; r.goal.kcal = goals.kcal; }
  if (pos(goals.carbs)) { r.gap.carbs = goals.carbs - eaten.carbs; r.room.carbs = goals.carbs * (1 + LIMIT_TOLERANCE) - eaten.carbs; r.goal.carbs = goals.carbs; }
  if (pos(goals.fat)) { r.gap.fat = goals.fat - eaten.fat; r.room.fat = goals.fat * (1 + LIMIT_TOLERANCE) - eaten.fat; r.goal.fat = goals.fat; }
  if (pos(goals.sugars_max)) { r.room.sugars = goals.sugars_max - eaten.sugars; r.goal.sugars = goals.sugars_max; }
  if (!Object.keys(r.goal).length) return null;
  for (const k of Object.keys(r.goal) as FitKey[]) r.left[k] = round1(r.goal[k]! - eaten[k]);
  return r;
}

export type Fit = {
  grams: number;
  /** celá porce se vejde do všech limitů */
  fits: boolean;
  /** kolik gramů se vejde do limitů (null = žádný limit se jí netýká) */
  maxGrams: number | null;
  /** limity, které celá porce přešvihne */
  over: ('kcal' | 'carbs' | 'fat' | 'sugars')[];
  /** co porce znatelně doplní a o kolik gramů (z toho, co chybí) */
  fills: { key: 'protein' | 'fiber' | 'carbs' | 'fat'; g: number }[];
  /** vyšší = lepší; jídla, která se nevejdou ani v malé porci, mají `hidden` */
  score: number;
  hidden: boolean;
};

const WEIGHT = { protein: 2, fiber: 1, carbs: 0.4, fat: 0.4 } as const;
/** od kolika gramů (a podílu chybějícího) se doplnění ukáže jako odznak */
const SHOW_FILL = { protein: 5, fiber: 2, carbs: 15, fat: 5 } as const;

export function fitFood(per100: Nutrients, servingG: number | null, rem: Remaining): Fit {
  const grams = servingG && servingG > 0 ? servingG : 100;
  const at = (k: keyof Nutrients, g: number) => (per100[k] == null ? null : (per100[k]! * g) / 100);

  // nejvíc gramů, co se vejde do každého limitu
  let maxGrams: number | null = null;
  const over: Fit['over'] = [];
  for (const k of ['kcal', 'carbs', 'fat', 'sugars'] as const) {
    const room = rem.room[k];
    const v = per100[k];
    if (room == null || v == null || v <= 0) continue;
    const m = Math.max(0, (room * 100) / v);
    maxGrams = maxGrams == null ? m : Math.min(maxGrams, m);
    // drobnosti (do 10 kcal / 1 g) nepočítat jako překročení
    const amount = (v * grams) / 100;
    const slack = k === 'kcal' ? 10 : 1;
    if (amount > room + slack) over.push(k);
  }
  const fits = over.length === 0;
  const hidden = !fits && (maxGrams ?? 0) < MIN_GRAMS;
  const evalG = fits ? grams : Math.max(MIN_GRAMS, Math.min(grams, maxGrams ?? grams));

  const fills: Fit['fills'] = [];
  let score = 0;
  for (const k of ['protein', 'fiber', 'carbs', 'fat'] as const) {
    const gap = rem.gap[k];
    const amount = at(k, evalG);
    if (gap == null || gap <= 0 || amount == null || amount <= 0) continue;
    const useful = Math.min(amount, gap);
    score += WEIGHT[k] * (useful / (rem.goal[k] ?? gap));
    if (useful >= SHOW_FILL[k] || useful >= gap * 0.5) fills.push({ key: k, g: Math.round(useful) });
  }
  // co se celé nevejde, jde níž; „prázdné“ kalorie (hodně kcal, nic nedoplní) mírně dolů
  if (!fits) score -= 0.5;
  const kcal = at('kcal', evalG) ?? 0;
  if (rem.goal.kcal && score === 0) score -= kcal / rem.goal.kcal;
  fills.sort((a, b) => WEIGHT[b.key] * b.g - WEIGHT[a.key] * a.g);
  return { grams, fits, maxGrams: maxGrams == null ? null : Math.floor(maxGrams / 5) * 5, over, fills, score, hidden };
}

export type Ranked<T> = { item: T; fit: Fit };

/** Seřadí potraviny podle toho, jak sedí do dneška; schované (nevejdou se ani v malé porci) vrátí zvlášť */
export function rankFoods<T extends Pick<FoodItem, 'per100' | 'serving_g'>>(items: T[], rem: Remaining | null): { shown: Ranked<T>[]; hidden: Ranked<T>[] } | null {
  if (!rem) return null;
  const all = items.map(item => ({ item, fit: fitFood(item.per100, item.serving_g, rem) }));
  const byScore = (a: Ranked<T>, b: Ranked<T>) => Number(b.fit.fits) - Number(a.fit.fits) || b.fit.score - a.fit.score;
  return { shown: all.filter(x => !x.fit.hidden).sort(byScore), hidden: all.filter(x => x.fit.hidden) };
}

// ---------- „barvy“ potravin (jako barvy karet v MTG) ----------

/** protein / carbs / fat = to makro dává přes polovinu kalorií z maker; mixed = žádné; light = do 50 kcal na 100 g */
export type FoodColor = 'protein' | 'carbs' | 'fat' | 'mixed' | 'light';
export const FOOD_COLORS: FoodColor[] = ['protein', 'carbs', 'fat', 'mixed', 'light'];
export const LIGHT_KCAL = 50;
export const DOMINANT_SHARE = 0.5;

/**
 * Skupina podle kalorií z maker (B a S 4 kcal/g, T 9 kcal/g), ne podle gramů – sýr s 25 g B a 30 g T je „tukový“.
 * `per100` = hodnoty na 100 g; null = neznámé (bez maker a bez kalorií).
 */
export function foodColor(per100: Nutrients): FoodColor | null {
  if (per100.kcal != null && per100.kcal < LIGHT_KCAL) return 'light';
  const p = (per100.protein ?? 0) * 4, c = (per100.carbs ?? 0) * 4, f = (per100.fat ?? 0) * 9;
  const total = p + c + f;
  if (total <= 0) return null;
  if (p / total > DOMINANT_SHARE) return 'protein';
  if (c / total > DOMINANT_SHARE) return 'carbs';
  if (f / total > DOMINANT_SHARE) return 'fat';
  return 'mixed';
}

/** Barva, které dnes nejvíc chybí (podíl chybějícího z cíle, aspoň 20 %) – zvýrazní se v řadě barev */
export function neededColor(rem: Remaining | null): { color: 'protein' | 'carbs' | 'fat'; g: number } | null {
  if (!rem) return null;
  let best: { color: 'protein' | 'carbs' | 'fat'; g: number; share: number } | null = null;
  for (const k of ['protein', 'carbs', 'fat'] as const) {
    const gap = rem.gap[k], goal = rem.goal[k];
    if (gap == null || !goal || gap <= 0) continue;
    const share = gap / goal;
    if (share >= 0.2 && (!best || share > best.share)) best = { color: k, g: Math.round(gap), share };
  }
  return best && { color: best.color, g: best.g };
}
