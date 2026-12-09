/** Uložená jídla a recepty (20261209170000_saved_meals.sql) a kopírování jídla z jiného dne */
import { isoDate, parseDate } from './format';
import { NUTRIENT_KEYS, portion, type FoodEntry, type FoodItem, type Meal, type Nutrients } from './nutrition';
import { supabase } from './supabase';

export type MealItem = Nutrients & { name: string; brand: string | null; grams: number };
export type SavedMeal = { id: string; name: string; servings: number; note: string | null; items: MealItem[]; used_at: string | null };

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Součet surovin (gramy a živiny celého jídla) */
export function mealTotals(items: MealItem[]): Nutrients & { grams: number } {
  const out = { grams: 0, kcal: 0, protein: null, carbs: null, sugars: null, fat: null, fiber: null } as Nutrients & { grams: number };
  for (const i of items) {
    out.grams += i.grams; out.kcal += i.kcal;
    for (const k of NUTRIENT_KEYS) {
      if (k === 'kcal' || i[k] == null) continue;
      out[k] = (out[k] ?? 0) + (i[k] as number);
    }
  }
  return out;
}

/** Živiny pro „porce“ porcí jídla, které je na „servings“ porcí */
export function mealPortion(m: Pick<SavedMeal, 'items' | 'servings'>, portions: number) {
  const t = mealTotals(m.items);
  const f = portions / Math.max(1, m.servings);
  const scale = (v: number | null) => (v == null ? null : r1(v * f));
  return { grams: r1(t.grams * f), kcal: r1(t.kcal * f), protein: scale(t.protein), carbs: scale(t.carbs), sugars: scale(t.sugars), fat: scale(t.fat), fiber: scale(t.fiber) };
}

export const itemFromFood = (f: FoodItem, grams: number): MealItem => ({ name: f.name, brand: f.brand, grams, ...portion(f.per100, grams) });
export const itemFromEntry = (e: FoodEntry): MealItem => ({
  name: e.name, brand: e.brand, grams: e.grams, kcal: e.kcal, protein: e.protein, carbs: e.carbs, sugars: e.sugars, fat: e.fat, fiber: e.fiber,
});

const norm = (m: SavedMeal): SavedMeal => ({
  ...m, servings: Number(m.servings),
  items: (m.items ?? []).map(i => ({
    ...i, grams: Number(i.grams), kcal: Number(i.kcal),
    protein: i.protein == null ? null : Number(i.protein), carbs: i.carbs == null ? null : Number(i.carbs),
    sugars: i.sugars == null ? null : Number(i.sugars), fat: i.fat == null ? null : Number(i.fat), fiber: i.fiber == null ? null : Number(i.fiber),
  })),
});

export async function savedMeals(): Promise<SavedMeal[]> {
  const { data, error } = await supabase.from('saved_meals').select('id, name, servings, note, items, used_at')
    .order('used_at', { ascending: false, nullsFirst: false }).order('name');
  if (error) throw error;
  return (data as SavedMeal[]).map(norm);
}

export async function savedMeal(id: string): Promise<SavedMeal> {
  const { data, error } = await supabase.from('saved_meals').select('id, name, servings, note, items, used_at').eq('id', id).single();
  if (error) throw error;
  return norm(data as SavedMeal);
}

export async function saveMeal(m: { id?: string; name: string; servings: number; note: string | null; items: MealItem[] }) {
  const row = { name: m.name.trim(), servings: m.servings, note: m.note?.trim() || null, items: m.items, updated_at: new Date().toISOString() };
  const q = m.id ? supabase.from('saved_meals').update(row).eq('id', m.id) : supabase.from('saved_meals').insert(row);
  const { error } = await q.select('id').single();
  if (error) throw error;
}

export async function deleteMeal(id: string) {
  const { error } = await supabase.from('saved_meals').delete().eq('id', id);
  if (error) throw error;
}

/** Přidat uložené jídlo do jídelníčku jako jednu položku */
export async function addSavedMeal(me: string, date: string, meal: Meal, m: SavedMeal, portions: number) {
  const p = mealPortion(m, portions);
  const { error } = await supabase.from('food_entries').insert({
    client_id: me, created_by: me, date, meal, name: m.name, brand: null, barcode: null, source: 'custom', ...p,
  }).select('id').single();
  if (error) throw error;
  await supabase.from('saved_meals').update({ used_at: new Date().toISOString() }).eq('id', m.id);
}

/** Zkopírovat záznamy (např. včerejší snídani) do dne a chodu */
export async function copyEntries(me: string, date: string, meal: Meal, entries: FoodEntry[]) {
  const rows = entries.map(e => ({
    client_id: me, created_by: me, date, meal, name: e.name, brand: e.brand, barcode: e.barcode, source: e.source,
    grams: e.grams, kcal: e.kcal, protein: e.protein, carbs: e.carbs, sugars: e.sugars, fat: e.fat, fiber: e.fiber,
  }));
  const { error } = await supabase.from('food_entries').insert(rows);
  if (error) throw error;
}

export const prevDay = (iso: string) => { const d = parseDate(iso); d.setDate(d.getDate() - 1); return isoDate(d); };
