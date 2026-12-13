/** Avatar (fáze 6): katalog předmětů, peněženka se železem, načítání vzhledu ostatních po dávkách.
 *  Ceny a odemykání drží databáze (20261209210000_avatar.sql), vzhled kreslí components/Avatar.tsx. */
import { useEffect, useState } from 'react';
import type { Form } from '@/components/avatarArt';
import { tx } from './i18n';
import { supabase } from './supabase';

export type Slot = 'skin' | 'build' | 'face' | 'hair' | 'hair_color' | 'beard' | 'top' | 'bg' | 'acc';
export type Look = Partial<Record<Slot, string>>;
export type Cosmetic = { key: string; slot: Slot; price: number; min_level: number; sort: number; skill_node: string | null };
/** Tělo postavy podle skutečného tréninku (20261210170000_avatar_growth.sql) */
export type Body = { stage: number; form: Form; workouts: number; tonnage: number; recent: number };
export type Wallet = { xp: number; earned: number; spent: number; iron: number; level: number; owned: string[]; skills: string[]; look: Look | null; body?: Body };
/** Vzhled jiného člověka: předměty + stupeň a forma (null, když je jeho úroveň skrytá) */
export type PersonLook = { look: Look; stage: number | null; form: Form | null };

/** Prahy stupňů postavy: tréninky celkem nebo zvednuto celkem (kg) – stejné jako _avatar_body v databázi */
/** Název stupně postavy 1–5 */
export function stageName(n: number) {
  return [tx('Začátek'), tx('Rozjezd'), tx('Sportovec'), tx('Atlet'), tx('Legenda')][Math.max(0, Math.min(4, n - 1))];
}
export const STAGE_WORKOUTS = [0, 15, 50, 120, 250];
export const STAGE_TONNAGE = [0, 15000, 75000, 250000, 600000];

export const SLOTS: { slot: Slot; label: string }[] = [
  { slot: 'skin', get label() { return tx('Pleť'); } },
  { slot: 'build', get label() { return tx('Postava'); } },
  { slot: 'face', get label() { return tx('Obličej'); } },
  { slot: 'hair', get label() { return tx('Účes'); } },
  { slot: 'hair_color', get label() { return tx('Barva vlasů'); } },
  { slot: 'beard', get label() { return tx('Vousy'); } },
  { slot: 'top', get label() { return tx('Oblečení'); } },
  { slot: 'bg', get label() { return tx('Pozadí'); } },
  { slot: 'acc', get label() { return tx('Doplněk'); } },
];

/** Výchozí postava je neutrální: vyrovnaná stavba, oválný obličej, jemné obočí */
export const DEFAULT_LOOK: Look = { skin: 'skin_2', build: 'build_even', face: 'face_oval', hair: 'hair_short', hair_color: 'hc_brown', beard: 'beard_none', top: 'top_tee', bg: 'bg_plain', acc: 'acc_none' };

/**
 * Úplný vzhled k vykreslení. Postavy uložené dřív, než šla vybrat stavba a obličej (bez klíče build),
 * zůstanou, jak byly (široká ramena, hranatý obličej) – nikomu se postava sama nezmění.
 */
export function fullLook(look: Look | null | undefined): Look {
  if (look?.skin && !look.build) return { ...DEFAULT_LOOK, build: 'build_v', face: 'face_square', ...look };
  return { ...DEFAULT_LOOK, ...(look ?? {}) };
}

/** Název předmětu (barvy pleti se jmenují číslem) */
export function itemName(key: string): string {
  if (key.startsWith('skin_')) return tx('Odstín {n}', { n: key.slice(5) });
  const n: Record<string, () => string> = {
    hair_none: () => tx('Bez vlasů'), hair_buzz: () => tx('Na ježka'), hair_short: () => tx('Krátké'), hair_long: () => tx('Dlouhé'),
    hair_ponytail: () => tx('Culík'), hair_bun: () => tx('Drdol'), hair_afro: () => tx('Afro'), hair_mohawk: () => tx('Číro'),
    hc_black: () => tx('Černá'), hc_brown: () => tx('Hnědá'), hc_auburn: () => tx('Kaštanová'), hc_blond: () => tx('Blond'),
    hc_red: () => tx('Zrzavá'), hc_grey: () => tx('Šedivá'), hc_blue: () => tx('Modrá'), hc_pink: () => tx('Růžová'),
    hc_green: () => tx('Zelená'), hc_orange: () => tx('Posilka oranžová'), hc_purple: () => tx('Fialová'), hc_platinum: () => tx('Platinová'),
    build_even: () => tx('Vyrovnaná'), build_v: () => tx('Široká ramena'), build_narrow: () => tx('Útlá ramena'),
    face_oval: () => tx('Oválný'), face_round: () => tx('Kulatý'), face_square: () => tx('Hranatý'),
    hair_bob: () => tx('Mikádo'), hair_curly: () => tx('Kudrny'), hair_braids: () => tx('Copánky'), hair_sidepart: () => tx('S pěšinkou'),
    top_polo: () => tx('Polokošile'), top_stripes: () => tx('Pruhované triko'), top_track: () => tx('Tepláková bunda'), top_rash: () => tx('Rashguard'),
    acc_beanie: () => tx('Kulich'), acc_earrings: () => tx('Náušnice'), acc_gloves: () => tx('Boxerské rukavice'), acc_towel: () => tx('Ručník'),
    bg_beach: () => tx('Pláž'), bg_mountains: () => tx('Hory'), bg_ring: () => tx('Ring'),
    beard_none: () => tx('Bez vousů'), beard_stubble: () => tx('Strniště'), beard_mustache: () => tx('Knír'), beard_full: () => tx('Plnovous'),
    top_tee: () => tx('Šedé triko'), top_white: () => tx('Bílé triko'), top_tank: () => tx('Tílko'), top_hoodie: () => tx('Mikina'),
    top_jacket: () => tx('Sportovní bunda'), top_jersey: () => tx('Dres se sedmičkou'), top_kimono: () => tx('Kimono'),
    top_posilka: () => tx('Triko Posilka'), top_gold: () => tx('Zlatý dres'),
    bg_plain: () => tx('Šedé'), bg_white: () => tx('Bílé'), bg_orange: () => tx('Oranžové'), bg_stripes: () => tx('Pruhy'),
    bg_gym: () => tx('Posilovna'), bg_sunset: () => tx('Západ slunce'), bg_night: () => tx('Noc'), bg_fire: () => tx('Oheň'), bg_gold: () => tx('Zlaté'),
    acc_none: () => tx('Nic'), acc_headband: () => tx('Čelenka'), acc_glasses: () => tx('Brýle'), acc_cap: () => tx('Kšiltovka'),
    acc_sunglasses: () => tx('Sluneční brýle'), acc_headphones: () => tx('Sluchátka'), acc_medal: () => tx('Medaile'),
    acc_chain: () => tx('Řetěz'), acc_crown: () => tx('Koruna'),
    bg_str: () => tx('Kotouče'), bg_end: () => tx('Atletická dráha'), bg_dis: () => tx('Kalendář'), bg_nut: () => tx('Jablíčka'), bg_con: () => tx('Plamen série'),
    acc_str: () => tx('Řetízek s činkou'), acc_end: () => tx('Startovní číslo'), acc_dis: () => tx('Píšťalka'), acc_nut: () => tx('Kuchařská čepice'), acc_con: () => tx('Odznak série'),
    top_str: () => tx('Silový dres'), top_end: () => tx('Běžecké triko'), top_dis: () => tx('Uniforma'), top_nut: () => tx('Zástěra'), top_con: () => tx('Mikina série'),
  };
  return n[key]?.() ?? key;
}

/** Železo: „12 železa“ */
export const ironText = (n: number) => tx('{n} železa', { n });

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data as T;
}

/** Železo nikdy neukazujeme v mínusu (po resetu XP nebo odebraných trénincích může výpočet klesnout pod nulu) */
const noDebt = (w: Wallet): Wallet => (w && w.iron < 0 ? { ...w, iron: 0 } : w);
/** Dvě části obrazovky, které chtějí peněženku naráz (postava + oslava růstu), dostanou jeden společný dotaz */
let walletInFlight: Promise<Wallet> | null = null;
export function myWallet() {
  walletInFlight ??= rpc<Wallet>('my_wallet').then(noDebt).finally(() => { walletInFlight = null; });
  return walletInFlight;
}
export const buyCosmetic = (key: string) => rpc<Wallet>('buy_cosmetic', { p_key: key }).then(noDebt);
export async function setAvatarLook(me: string, look: Look | null) {
  const w = noDebt(await rpc<Wallet>('set_avatar_look', { p: look }));
  const prev = cache.get(me);
  cache.set(me, look ? { look, stage: prev?.stage ?? w.body?.stage ?? null, form: prev?.form ?? w.body?.form ?? null } : null); notify();
  return w;
}
export async function cosmetics(): Promise<Cosmetic[]> {
  const { data, error } = await supabase.from('cosmetics').select('key, slot, price, min_level, sort, skill_node').order('slot').order('sort');
  if (error) throw error;
  return data as Cosmetic[];
}

// ---------- vzhled ostatních: dávkové načítání s pamětí ----------
const cache = new Map<string, PersonLook | null>();
const waiting = new Set<string>();
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;
const notify = () => listeners.forEach(l => l());

function request(id: string) {
  if (cache.has(id) || waiting.has(id)) return;
  waiting.add(id);
  if (timer) return;
  timer = setTimeout(async () => {
    timer = null;
    const ids = [...waiting].slice(0, 200);
    ids.forEach(i => waiting.delete(i));
    try {
      const rows = await rpc<{ id: string; look: Look; stage: number | null; form: Form | null }[]>('avatar_looks', { p_ids: ids });
      ids.forEach(i => cache.set(i, null));
      rows.forEach(r => cache.set(r.id, { look: r.look, stage: r.stage, form: r.form }));
    } catch {
      ids.forEach(i => cache.set(i, null));
    }
    notify();
    if (waiting.size) { const next = [...waiting][0]; waiting.delete(next); request(next); }
  }, 60);
}

/** Vzhled postavy člověka (null = nemá, undefined = ještě se načítá) */
export function useLook(id: string | null | undefined): PersonLook | null | undefined {
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force(x => x + 1);
    listeners.add(l);
    if (id) request(id);
    return () => { listeners.delete(l); };
  }, [id]);
  return id ? cache.get(id) : null;
}

/** Po odhlášení zapomenout (jiný účet může vidět jiné lidi) */
export const clearLooks = () => { cache.clear(); notify(); };
