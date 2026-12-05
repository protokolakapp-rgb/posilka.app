import { fmtNumL, tx } from './i18n';
/**
 * Doporučená denní potřeba podle údajů o těle (výška, váha, věk, pohlaví, aktivita, cíl).
 * Bazální metabolismus: Mifflin–St Jeor. Jen odhad – po 2–3 týdnech se upraví podle toho, jak se hýbe váha.
 */

export type Sex = 'm' | 'f';
export type Activity = 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active';
export type BodyGoal = 'lose' | 'maintain' | 'gain';

export const ACTIVITIES: { key: Activity; label: string; hint: string; factor: number }[] = [
  { key: 'sedentary', get label() { return tx('Sedavá'); }, get hint() { return tx('práce v sedě, skoro bez sportu'); }, factor: 1.2 },
  { key: 'light', get label() { return tx('Lehká'); }, get hint() { return tx('trénink 1–2× týdně nebo hodně chůze'); }, factor: 1.375 },
  { key: 'moderate', get label() { return tx('Střední'); }, get hint() { return tx('trénink 3–4× týdně'); }, factor: 1.55 },
  { key: 'active', get label() { return tx('Vysoká'); }, get hint() { return tx('trénink 5–6× týdně nebo fyzická práce'); }, factor: 1.725 },
  { key: 'very_active', get label() { return tx('Velmi vysoká'); }, get hint() { return tx('tvrdý trénink denně + fyzická práce'); }, factor: 1.9 },
];

export const BODY_GOALS: { key: BodyGoal; label: string }[] = [
  { key: 'lose', get label() { return tx('Zhubnout'); } },
  { key: 'maintain', get label() { return tx('Udržet váhu'); } },
  { key: 'gain', get label() { return tx('Nabrat svaly'); } },
];

export type BodyInput = {
  sex?: Sex | null; birth_year?: number | null; height_cm?: number | null; activity?: Activity | null;
  body_goal?: BodyGoal | null; target_weight?: number | null;
  /** aktuální váha (poslední vážení, jinak počáteční) */
  weight?: number | null;
};

export type Needs = {
  bmr: number; tdee: number; kcal: number;
  protein: number; carbs: number; fat: number; fiber: number; sugars_max: number; water_ml: number;
  goal: BodyGoal; age: number;
  /** změna váhy za týden v kg (záporná = hubnutí), přibližně */
  weekly: number;
  /** odhad týdnů k cílové váze (jen když je cílová váha zadaná a jde správným směrem) */
  weeks: number | null;
  /** upozornění (dospělý výpočet, podváha…) */
  notes: string[];
};

const round = (n: number, step: number) => Math.round(n / step) * step;
const bmiWeight = (bmi: number, heightCm: number) => bmi * (heightCm / 100) ** 2;

const inRange = (v: number | null | undefined, min: number, max: number) => v != null && Number.isFinite(v) && v >= min && v <= max;

/** Co chybí nebo nedává smysl (názvy pro větu „Doplň …“). Rozepsaný rok „19“ ani výška „1,8“ se nepočítají. */
export function missingForNeeds(b: BodyInput, year = new Date().getFullYear()): string[] {
  const m: string[] = [];
  if (!b.sex) m.push(tx('pohlaví'));
  if (!inRange(b.birth_year, 1920, year - 10)) m.push(tx('rok narození (4 číslice)'));
  if (!inRange(b.height_cm, 100, 250)) m.push(tx('výšku v cm'));
  if (!inRange(b.weight, 20, 400)) m.push(tx('váhu v kg'));
  if (!b.activity) m.push(tx('aktivitu'));
  if (!b.body_goal) m.push(tx('cíl'));
  return m;
}

export function dailyNeeds(b: BodyInput, year = new Date().getFullYear()): Needs | null {
  if (missingForNeeds(b, year).length) return null;
  const w = b.weight!, h = b.height_cm!, age = year - b.birth_year!;
  const notes: string[] = [];
  let goal = b.body_goal!;
  if (age < 18) {
    notes.push(tx('Výpočet je pro dospělé. Do 18 let počítáme jen s udržením váhy – hubnutí nebo nabírání prober s trenérem nebo lékařem.'));
    goal = 'maintain';
  }
  const bmr = 10 * w + 6.25 * h - 5 * age + (b.sex === 'm' ? 5 : -161);
  const factor = ACTIVITIES.find(a => a.key === b.activity)!.factor;
  const tdee = bmr * factor;

  let kcal = tdee;
  if (goal === 'lose') {
    // deficit 20 %, nejvýš 750 kcal, a ne pod bazál ani pod 1 200 / 1 500 kcal
    kcal = Math.max(tdee - Math.min(tdee * 0.2, 750), bmr, b.sex === 'm' ? 1500 : 1200);
  } else if (goal === 'gain') {
    kcal = tdee + Math.min(tdee * 0.1, 300);
  }
  kcal = round(kcal, 10);

  // bílkoviny na „rozumnou“ váhu: při vyšším BMI se počítá z váhy při BMI 25
  const refWeight = Math.min(w, bmiWeight(25, h));
  const protein = Math.round(refWeight * (goal === 'lose' ? 2.0 : goal === 'gain' ? 1.8 : 1.6));
  const fat = Math.round(Math.max((kcal * 0.27) / 9, refWeight * 0.8));
  const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));
  const fiber = Math.max(25, Math.round((kcal / 1000) * 14));
  const sugars_max = Math.round((kcal * 0.1) / 4);
  const water_ml = Math.min(4000, Math.max(1500, round(w * 35 + (factor >= 1.55 ? 500 : 0), 250)));

  const weekly = Math.round(((kcal - tdee) * 7 / 7700) * 10) / 10;
  let weeks: number | null = null;
  const t = inRange(b.target_weight, 20, 400) ? b.target_weight : null;
  if (t && weekly !== 0 && Math.sign(t - w) === Math.sign(weekly) && Math.abs(t - w) >= 0.5) {
    weeks = Math.ceil(Math.abs(t - w) / Math.abs(weekly));
  }
  if (t) {
    if (t < bmiWeight(18.5, h)) notes.push(tx('Cílová váha {t} kg je pod zdravým rozmezím pro tvou výšku (BMI 18,5 = {min} kg).', { t: fmtNumL(t), min: Math.round(bmiWeight(18.5, h)) }));
    if (goal === 'lose' && t > w) notes.push(tx('Cílová váha je vyšší než současná, ale cíl je zhubnout – zkontroluj to.'));
    if (goal === 'gain' && t < w) notes.push(tx('Cílová váha je nižší než současná, ale cíl je nabrat – zkontroluj to.'));
  }

  return { bmr: Math.round(bmr), tdee: Math.round(tdee), kcal, protein, carbs, fat, fiber, sugars_max, water_ml, goal, age, weekly, weeks, notes };
}
