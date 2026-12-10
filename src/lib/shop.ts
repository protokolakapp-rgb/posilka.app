/**
 * Obchod Posilky (modul `shop`): katalog vybraných produktů z e-shopu na Shoptetu.
 * Aplikace jen ukazuje produkty a otevře jejich stránku v e-shopu – nákup, platba, doprava i reklamace probíhají tam.
 * Fyzické zboží smí jít mimo platby Google Play. Železo (za XP) s obchodem nikdy nesouvisí.
 */
import { openInApp } from './browser';
import { supabase } from './supabase';

export type ProductKind = 'gear' | 'supplement';
export type Product = {
  id: string; kind: ProductKind; category: string; name: string; short: string;
  price_czk: number; old_price_czk: number | null; image_url: string | null; url: string; in_stock: boolean; sort: number;
};

export async function listProducts(): Promise<Product[]> {
  const { data, error } = await supabase.from('shop_products')
    .select('id, kind, category, name, short, price_czk, old_price_czk, image_url, url, in_stock, sort')
    .order('sort').order('name');
  if (error) throw error;
  return ((data ?? []) as Product[]).map(p => ({ ...p, price_czk: Number(p.price_czk), old_price_czk: p.old_price_czk == null ? null : Number(p.old_price_czk) }));
}

/** Odkaz do e-shopu s označením, že člověk přišel z aplikace (vidět ve statistikách Shoptetu) – bez jakýchkoli osobních údajů */
export function productLink(p: Pick<Product, 'url'>, place: 'shop' | 'home' = 'shop') {
  const u = p.url;
  const sep = u.includes('?') ? '&' : '?';
  return `${u}${sep}utm_source=posilka&utm_medium=app&utm_campaign=${place}`;
}

/** Stránka produktu v prohlížeči uvnitř aplikace (nákup proběhne v e-shopu, po zavření je člověk zpět v Obchodě) */
export const openProduct = (p: Pick<Product, 'url'>, place: 'shop' | 'home' = 'shop') => openInApp(productLink(p, place));

/** Sleva v procentech (zaokrouhleně dolů), nebo null */
export const discount = (p: Pick<Product, 'price_czk' | 'old_price_czk'>) =>
  p.old_price_czk && p.old_price_czk > p.price_czk ? Math.floor((1 - p.price_czk / p.old_price_czk) * 100) : null;
