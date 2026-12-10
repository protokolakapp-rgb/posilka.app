import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { supabase } from './supabase';
import { getLang, tx } from './i18n';

// ---------- typy ----------

export type Meal = 'snidane' | 'obed' | 'vecere' | 'svacina';
export const MEALS: { key: Meal; label: string }[] = [
  { key: 'snidane', get label() { return tx('Snídaně'); } },
  { key: 'obed', get label() { return tx('Oběd'); } },
  { key: 'vecere', get label() { return tx('Večeře'); } },
  { key: 'svacina', get label() { return tx('Svačiny'); } },
];
export const mealLabel = (m: Meal) => MEALS.find(x => x.key === m)?.label ?? m;
/** 2. pád pro „do …“: do snídaně, do oběda, do večeře, do svačiny */
export const mealGenitive = (m: Meal) => ({ snidane: tx('snídaně'), obed: tx('oběda'), vecere: tx('večeře'), svacina: tx('svačiny') })[m];

/** Živiny – na 100 g (potravina) nebo na porci (záznam) */
export type Nutrients = { kcal: number; protein: number | null; carbs: number | null; sugars: number | null; fat: number | null; fiber: number | null };
export const NUTRIENT_KEYS = ['kcal', 'protein', 'carbs', 'sugars', 'fat', 'fiber'] as const;

/** Potravina k výběru (z Open Food Facts nebo vlastní) */
export type FoodItem = {
  key: string;
  name: string;
  brand: string | null;
  barcode: string | null;
  source: 'off' | 'custom';
  per100: Nutrients;
  serving_g: number | null;
  /** načteno naskenováním čárového kódu (odznak Skener) */
  scanned?: boolean;
};

export type FoodEntry = Nutrients & {
  id: string; client_id: string; created_by: string; date: string; meal: Meal;
  name: string; brand: string | null; barcode: string | null; source: 'off' | 'custom'; grams: number; created_at: string;
};

export type WaterEntry = { id: string; client_id: string; date: string; ml: number; created_at: string };

export type Goals = {
  client_id: string; kcal: number | null; protein: number | null; carbs: number | null; fat: number | null;
  fiber: number | null; sugars_max: number | null; water_ml: number | null; updated_by: string | null; updated_at: string;
};

export type CustomFood = Nutrients & {
  id: string; owner_id: string; name: string; brand: string | null; barcode: string | null; serving_g: number | null;
};

// ---------- výpočty ----------

const num = (v: unknown): number | null => {
  const n = typeof v === 'string' ? parseFloat(v.replace(',', '.')) : typeof v === 'number' ? v : NaN;
  return Number.isFinite(n) ? n : null;
};
const round1 = (n: number) => Math.round(n * 10) / 10;

/** Živiny porce z hodnot na 100 g */
export function portion(per100: Nutrients, grams: number): Nutrients {
  const f = grams / 100;
  const m = (v: number | null) => (v == null ? null : round1(v * f));
  return { kcal: round1(per100.kcal * f), protein: m(per100.protein), carbs: m(per100.carbs), sugars: m(per100.sugars), fat: m(per100.fat), fiber: m(per100.fiber) };
}

/** Součet živin záznamů (chybějící hodnoty = 0) */
export function sum(entries: Nutrients[]): Record<(typeof NUTRIENT_KEYS)[number], number> {
  const out = { kcal: 0, protein: 0, carbs: 0, sugars: 0, fat: 0, fiber: 0 };
  entries.forEach(e => NUTRIENT_KEYS.forEach(k => { out[k] += Number(e[k] ?? 0); }));
  NUTRIENT_KEYS.forEach(k => { out[k] = round1(out[k]); });
  return out;
}

/** Kalorie z maker (4 / 4 / 9 kcal na gram) */
export const kcalFromMacros = (p: number, c: number, f: number) => Math.round(p * 4 + c * 4 + f * 9);

// ---------- Open Food Facts ----------

// název výrobku v jazyce aplikace (product_name_uk…), jinak česky, jinak výchozí
const offLangs = () => [...new Set([getLang(), 'cs', 'en'])];
const offFields = () => `code,product_name,${offLangs().map(l => `product_name_${l}`).join(',')},generic_name,brands,nutriments,serving_quantity`;
// Open Food Facts chce, aby se aplikace představila vlastním User-Agentem (v prohlížeči hlavičku nastavit nejde)
const UA = `Posilka/${Constants.expoConfig?.version ?? '0'} (${Platform.OS}; github.com/protokolakapp-rgb/posilka.app)`;
const offHeaders: Record<string, string> = Platform.OS === 'web' ? {} : { 'User-Agent': UA };

async function offFetch(url: string, timeoutMs = 12_000): Promise<unknown> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { headers: offHeaders, signal: ctrl.signal });
    if (!r.ok) throw new Error(tx('Open Food Facts odpověděl {status}', { status: r.status }));
    return await r.json();
  } finally { clearTimeout(t); }
}

/** „xx:ferrero“ → „Ferrero“; pole i text s čárkami */
function cleanBrand(b: unknown): string | null {
  const list = Array.isArray(b) ? b : typeof b === 'string' ? b.split(',') : [];
  const first = list.map(x => String(x).trim().replace(/^[a-z]{2}:/, '')).find(Boolean);
  if (!first) return null;
  return first.replace(/-/g, ' ').replace(/^./, c => c.toUpperCase());
}

type OffProduct = Record<string, unknown> & { nutriments?: Record<string, unknown> };

/** Převede produkt z Open Food Facts; bez kalorií vrátí null (nedá se použít) */
export function fromOff(p: OffProduct): FoodItem | null {
  const n = p.nutriments ?? {};
  const kcal = num(n['energy-kcal_100g']) ?? (num(n['energy-kj_100g']) ?? num(n['energy_100g']) ?? NaN) / 4.184;
  if (!Number.isFinite(kcal)) return null;
  const name = [...offLangs().map(l => p[`product_name_${l}`]), p.product_name, p.generic_name].map(x => (typeof x === 'string' ? x.trim() : '')).find(Boolean);
  if (!name) return null;
  const code = typeof p.code === 'string' ? p.code : p.code != null ? String(p.code) : null;
  const r = (v: number | null) => (v == null ? null : round1(v));
  return {
    key: `off:${code ?? name}`,
    name,
    brand: cleanBrand(p.brands),
    barcode: code,
    source: 'off',
    per100: {
      kcal: round1(kcal), protein: r(num(n.proteins_100g)), carbs: r(num(n.carbohydrates_100g)),
      sugars: r(num(n.sugars_100g)), fat: r(num(n.fat_100g)), fiber: r(num(n.fiber_100g)),
    },
    serving_g: num(p.serving_quantity),
  };
}

/** Hledání podle názvu: Search-a-licious, při chybě nebo prázdném výsledku starší vyhledávání OFF */
export async function searchOff(q: string): Promise<FoodItem[]> {
  const query = q.trim();
  if (query.length < 3) return [];
  const pick = (list: unknown) => (Array.isArray(list) ? list : []).map(p => fromOff(p as OffProduct)).filter((x): x is FoodItem => !!x);
  try {
    const j = await offFetch(`https://search.openfoodfacts.org/search?q=${encodeURIComponent(query)}&langs=${offLangs().join(',')}&page_size=25&fields=${offFields()}`) as { hits?: unknown; products?: unknown };
    const items = pick(j.hits ?? j.products);
    if (items.length) return items;
  } catch { /* zkusí se starší vyhledávání */ }
  const j = await offFetch(`https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(query)}&search_simple=1&action=process&json=1&page_size=25&lc=${getLang()}&fields=${offFields()}`) as { products?: unknown };
  return pick(j.products);
}

/** Produkt podle čárového kódu (null = v databázi není nebo nemá kalorie) */
export async function productByBarcode(code: string): Promise<FoodItem | null> {
  const j = await offFetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}?fields=${offFields()}`) as { status?: number; product?: OffProduct };
  if (!j.product || j.status === 0) return null;
  return fromOff({ ...j.product, code });
}

// ---------- Supabase ----------

async function unwrap<T>(p: PromiseLike<{ data: T | null; error: unknown }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw error;
  return data as T;
}

export async function getDay(clientId: string, date: string) {
  const [food, water] = await Promise.all([
    unwrap<FoodEntry[]>(supabase.from('food_entries').select('*').eq('client_id', clientId).eq('date', date).order('created_at')),
    unwrap<WaterEntry[]>(supabase.from('water_entries').select('*').eq('client_id', clientId).eq('date', date).order('created_at')),
  ]);
  return { food: food.map(normalizeEntry), water };
}

const normalizeEntry = (e: FoodEntry): FoodEntry => ({
  ...e, grams: Number(e.grams), kcal: Number(e.kcal),
  protein: e.protein == null ? null : Number(e.protein), carbs: e.carbs == null ? null : Number(e.carbs),
  sugars: e.sugars == null ? null : Number(e.sugars), fat: e.fat == null ? null : Number(e.fat), fiber: e.fiber == null ? null : Number(e.fiber),
});

/** Součty kalorií a bílkovin po dnech (týdenní graf) */
export async function weekFood(clientId: string, from: string, to: string) {
  const rows = await unwrap<{ date: string; kcal: number; protein: number | null }[]>(
    supabase.from('food_entries').select('date, kcal, protein').eq('client_id', clientId).gte('date', from).lte('date', to));
  const out: Record<string, { kcal: number; protein: number }> = {};
  for (const r of rows) {
    const d = (out[r.date] ??= { kcal: 0, protein: 0 });
    d.kcal += Number(r.kcal) || 0; d.protein += Number(r.protein) || 0;
  }
  return out;
}

export const getGoals = (clientId: string) =>
  unwrap<Goals | null>(supabase.from('nutrition_goals').select('*').eq('client_id', clientId).maybeSingle());

export async function setGoals(clientId: string, g: Omit<Goals, 'client_id' | 'updated_by' | 'updated_at'>) {
  await unwrap(supabase.rpc('set_nutrition_goals', {
    p_client: clientId, p_kcal: g.kcal, p_protein: g.protein, p_carbs: g.carbs, p_fat: g.fat,
    p_fiber: g.fiber, p_sugars_max: g.sugars_max, p_water_ml: g.water_ml,
  }));
}

export async function addEntry(e: { client_id: string; created_by: string; date: string; meal: Meal; item: FoodItem; grams: number }) {
  const p = portion(e.item.per100, e.grams);
  await unwrap(supabase.from('food_entries').insert({
    client_id: e.client_id, created_by: e.created_by, date: e.date, meal: e.meal,
    name: e.item.name, brand: e.item.brand, barcode: e.item.barcode, source: e.item.source, grams: e.grams, ...p,
    ...(e.item.scanned && e.item.barcode ? { scanned: true } : {}),
  }).select().single());
}

export async function deleteEntry(id: string) {
  await unwrap(supabase.from('food_entries').delete().eq('id', id));
}

export async function addWater(clientId: string, createdBy: string, date: string, ml: number) {
  await unwrap(supabase.from('water_entries').insert({ client_id: clientId, created_by: createdBy, date, ml }).select().single());
}

export async function deleteWater(id: string) {
  await unwrap(supabase.from('water_entries').delete().eq('id', id));
}

const customToItem = (f: CustomFood): FoodItem => ({
  key: `custom:${f.id}`, name: f.name, brand: f.brand, barcode: f.barcode, source: 'custom',
  per100: {
    kcal: Number(f.kcal), protein: f.protein == null ? null : Number(f.protein), carbs: f.carbs == null ? null : Number(f.carbs),
    sugars: f.sugars == null ? null : Number(f.sugars), fat: f.fat == null ? null : Number(f.fat), fiber: f.fiber == null ? null : Number(f.fiber),
  },
  serving_g: f.serving_g == null ? null : Number(f.serving_g),
});

export async function myFoods(): Promise<FoodItem[]> {
  const list = await unwrap<CustomFood[]>(supabase.from('foods').select('*').order('name'));
  return list.map(customToItem);
}

export async function createFood(f: { name: string; brand?: string | null; barcode?: string | null; per100: Nutrients; serving_g: number | null }): Promise<FoodItem> {
  const row = await unwrap<CustomFood>(supabase.from('foods').insert({
    name: f.name.trim(), brand: f.brand?.trim() || null, barcode: f.barcode || null, ...f.per100, serving_g: f.serving_g,
  }).select().single());
  return customToItem(row);
}

/** Naposledy snězené potraviny klienta (přepočtené zpět na 100 g), bez duplicit */
export async function recentFoods(clientId: string): Promise<FoodItem[]> {
  const rows = await unwrap<FoodEntry[]>(supabase.from('food_entries').select('*').eq('client_id', clientId)
    .order('created_at', { ascending: false }).limit(80));
  const seen = new Set<string>();
  const out: FoodItem[] = [];
  rows.map(normalizeEntry).forEach(e => {
    const k = `${e.name}|${e.brand ?? ''}`;
    if (seen.has(k) || e.grams <= 0) return;
    seen.add(k);
    const back = (v: number | null) => (v == null ? null : round1((v * 100) / e.grams));
    out.push({
      key: `recent:${k}`, name: e.name, brand: e.brand, barcode: e.barcode, source: e.source,
      per100: { kcal: back(e.kcal) ?? 0, protein: back(e.protein), carbs: back(e.carbs), sugars: back(e.sugars), fat: back(e.fat), fiber: back(e.fiber) },
      serving_g: e.grams,
    });
  });
  return out.slice(0, 20);
}
