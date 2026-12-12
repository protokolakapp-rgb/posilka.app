/**
 * Modul Jídelníček (`mealplan`, 20261212220000_meal_plan.sql): plán jídel na dny, přenos do deníku, nákupní seznam.
 * Čistá logika (Doplň mi den, sčítání surovin, týdny) je v planLogic.ts.
 */
import { aggregateShopping, portionOptions, shoppingKey, type FillCandidate, type Ingredient } from './planLogic';
import { mealPortion, savedMeals, type SavedMeal } from './meals';
import { getLocal, setLocal } from './local';
import { myFoods, NUTRIENT_KEYS, portion, recentFoods, sum, type FoodItem, type Meal, type Nutrients } from './nutrition';
import { supabase } from './supabase';

export type PlanItem = Nutrients & {
  id: string; day: string; meal: Meal; name: string; brand: string | null; barcode: string | null; source: 'off' | 'custom';
  grams: number; saved_meal_id: string | null; portions: number | null; ingredients: Ingredient[]; done_entry: string | null; created_at: string;
};

const num = (v: unknown) => (v == null ? null : Number(v));
const norm = (r: PlanItem): PlanItem => ({
  ...r, grams: Number(r.grams), kcal: Number(r.kcal), protein: num(r.protein), carbs: num(r.carbs), sugars: num(r.sugars),
  fat: num(r.fat), fiber: num(r.fiber), portions: num(r.portions), ingredients: r.ingredients ?? [],
});
const r1 = (n: number) => Math.round(n * 10) / 10;

/** Položky plánu ve dnech from–to (včetně) */
export async function planRange(from: string, to: string): Promise<PlanItem[]> {
  const { data, error } = await supabase.from('meal_plan_items').select('*').gte('day', from).lte('day', to).order('day').order('created_at');
  if (error) throw error;
  return (data as PlanItem[]).map(norm);
}

/** Součet naplánovaného na den (pro „Zbývá v plánu“ a Doplň den) */
export async function planTotals(day: string) {
  return sum(await planRange(day, day));
}

/** Naplánovat potravinu */
export async function planFood(day: string, meal: Meal, item: FoodItem, grams: number) {
  const p = portion(item.per100, grams);
  const { error } = await supabase.from('meal_plan_items').insert({
    day, meal, name: item.name, brand: item.brand, barcode: item.barcode, source: item.source, grams, ...p,
    ingredients: [{ name: item.name, brand: item.brand, grams }],
  });
  if (error) throw error;
}

/** Naplánovat uložené jídlo / recept (porce); suroviny se přepočítají na porce kvůli nákupnímu seznamu */
export async function planSavedMeal(day: string, meal: Meal, m: SavedMeal, portions: number) {
  const p = mealPortion(m, portions);
  const f = portions / Math.max(1, m.servings);
  const { error } = await supabase.from('meal_plan_items').insert({
    day, meal, name: m.name, brand: null, barcode: null, source: 'custom', ...p, grams: p.grams > 0 ? p.grams : 1,
    saved_meal_id: m.id, portions,
    ingredients: m.items.filter(i => i.grams > 0).slice(0, 60).map(i => ({ name: i.name, brand: i.brand, grams: r1(i.grams * f) || 0.1 })),
  });
  if (error) throw error;
}

export async function deletePlanItem(id: string) {
  const { error } = await supabase.from('meal_plan_items').delete().eq('id', id);
  if (error) throw error;
}

/** Snědeno podle plánu: zapíše položky do deníku (stejný den a chod) a označí je jako snědené */
export async function eatPlanned(me: string, items: PlanItem[]) {
  for (const it of items) {
    if (it.done_entry) continue;
    const row: Record<string, unknown> = {
      client_id: me, created_by: me, date: it.day, meal: it.meal, name: it.name, brand: it.brand, barcode: it.barcode, source: it.source, grams: it.grams,
    };
    NUTRIENT_KEYS.forEach(k => { row[k] = it[k]; });
    const { data, error } = await supabase.from('food_entries').insert(row).select('id').single();
    if (error) throw error;
    const { error: e2 } = await supabase.from('meal_plan_items').update({ done_entry: (data as { id: string }).id }).eq('id', it.id);
    if (e2) throw e2;
  }
}

// ---------- Doplň mi den: z čeho vybírat ----------

export type FillSrc = { kind: 'food'; item: FoodItem } | { kind: 'meal'; meal: SavedMeal; portionG: number };

/** Kandidáti: naposledy snědené, vlastní potraviny a uložená jídla (porce ½–2) */
export async function fillCandidates(me: string): Promise<FillCandidate<FillSrc>[]> {
  const [recent, mine, meals] = await Promise.all([recentFoods(me), myFoods(), savedMeals().catch(() => [] as SavedMeal[])]);
  const out: FillCandidate<FillSrc>[] = [];
  const seen = new Set<string>();
  for (const f of [...recent, ...mine]) {
    const k = shoppingKey(`${f.name}|${f.brand ?? ''}`);
    if (seen.has(k) || !(f.per100.kcal >= 0)) continue;
    seen.add(k);
    out.push({ key: `f:${k}`, name: f.name, per100: f.per100, options: portionOptions(f.serving_g), src: { kind: 'food', item: f } });
  }
  for (const m of meals) {
    const one = mealPortion(m, 1);
    if (!(one.grams > 0)) continue;
    const per100 = Object.fromEntries(NUTRIENT_KEYS.map(k => [k, one[k] == null ? null : (one[k]! * 100) / one.grams])) as Nutrients;
    out.push({ key: `m:${m.id}`, name: m.name, per100, options: [0.5, 1, 1.5, 2].map(x => r1(x * one.grams)), src: { kind: 'meal', meal: m, portionG: one.grams } });
  }
  return out;
}

// ---------- nákupní seznam ----------

export type ShoppingItem = { id: string; key: string; name: string; amount_g: number | null; uses: number; from_plan: boolean; checked: boolean; created_at: string };

export async function shoppingList(): Promise<ShoppingItem[]> {
  const { data, error } = await supabase.from('shopping_items').select('*').order('checked').order('name');
  if (error) throw error;
  return (data as ShoppingItem[]).map(r => ({ ...r, amount_g: num(r.amount_g) }));
}

/**
 * Sestavit / aktualizovat seznam z plánu (nesnědené položky ve dnech from–to).
 * Položky z plánu se nahradí, odškrtnuté zůstanou odškrtnuté, vlastní položky se nemění. Vrací počet položek z plánu.
 */
export async function shoppingFromPlan(from: string, to: string): Promise<number> {
  const plan = (await planRange(from, to)).filter(p => !p.done_entry);
  const lines = aggregateShopping(plan);
  const prev = await shoppingList();
  const checked = new Set(prev.filter(p => p.from_plan && p.checked).map(p => p.key));
  const own = new Set(prev.filter(p => !p.from_plan).map(p => p.key));
  const { error } = await supabase.from('shopping_items').delete().eq('from_plan', true);
  if (error) throw error;
  const rows = lines.filter(l => !own.has(l.key)).slice(0, 250)
    .map(l => ({ key: l.key, name: l.name, amount_g: l.grams, uses: Math.min(l.uses, 1000), from_plan: true, checked: checked.has(l.key) }));
  if (rows.length) {
    const { error: e2 } = await supabase.from('shopping_items').insert(rows);
    if (e2) throw e2;
  }
  await setLocal('shoppingRange', JSON.stringify({ from, to }));
  return rows.length;
}

export async function shoppingRange(): Promise<{ from: string; to: string } | null> {
  const s = await getLocal('shoppingRange');
  try { return s ? JSON.parse(s) : null; } catch { return null; }
}

export async function addShoppingItem(name: string) {
  const key = shoppingKey(name);
  if (!key) return;
  const { error } = await supabase.from('shopping_items').insert({ key, name: name.trim().slice(0, 160), from_plan: false });
  if (error) throw error;
}

export async function setShoppingChecked(id: string, checked: boolean) {
  const { error } = await supabase.from('shopping_items').update({ checked }).eq('id', id);
  if (error) throw error;
}

export async function clearCheckedShopping() {
  const { error } = await supabase.from('shopping_items').delete().eq('checked', true);
  if (error) throw error;
}

export async function deleteShoppingItem(id: string) {
  const { error } = await supabase.from('shopping_items').delete().eq('id', id);
  if (error) throw error;
}
