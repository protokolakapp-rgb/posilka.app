/**
 * Moduly aplikace, které jdou zapnout a vypnout:
 *   trainers      – trenéři, klienti, termíny, žádosti, seznam trenérů
 *   gamification  – odznaky, XP, úrovně, výzvy, žebříček (později questy)
 *   social        – profily, přátelé, feed…
 *   shop          – Obchod Posilky (katalog, nákup v e-shopu na Shoptetu)
 *   mealplan      – Jídelníček: plán jídel na týden, Doplň mi den, nákupní seznam (zapisování jídla je vždycky)
 *   sports        – Sporty: kolový časovač, kola / sparing / techniky u bojových sportů, pásky, sparing parťák (zápis sportu je vždycky)
 * Vypínač pro celou aplikaci je v databázi (tabulka app_modules – mění správce v Supabase),
 * gamifikaci a sociální síť si navíc může vypnout každý sám v Profilu (profiles.modules_off).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { useAuth } from './auth';
import { getLocal, setLocal } from './local';
import { supabase } from './supabase';

export type ModuleKey = 'trainers' | 'gamification' | 'social' | 'shop' | 'mealplan' | 'sports' | 'clubs';
export type Modules = Record<ModuleKey, boolean>;

/** Výchozí stav, než se načte databáze (a když není spojení) */
const DEFAULT: Modules = { trainers: false, gamification: true, social: false, shop: false, mealplan: true, sports: true, clubs: false };
/** Moduly, které si uživatel může vypnout sám */
export const USER_MODULES: ModuleKey[] = ['gamification', 'social', 'shop', 'mealplan', 'sports'];

type Ctx = {
  /** zapnuto pro celou aplikaci */
  app: Modules;
  /** zapnuto pro přihlášeného uživatele (aplikace a jeho volba) */
  on: Modules;
  setUserModule: (key: ModuleKey, enabled: boolean) => Promise<void>;
  /** znovu načíst vypínače z databáze (po změně v admin režimu) */
  reload: () => Promise<void>;
};

const ModulesContext = createContext<Ctx>({ app: DEFAULT, on: DEFAULT, setUserModule: async () => {}, reload: async () => {} });

async function fetchAppModules(): Promise<Modules | null> {
  const { data, error } = await supabase.from('app_modules').select('key, enabled');
  if (error || !data) return null;
  const m = { ...DEFAULT };
  for (const r of data as { key: ModuleKey; enabled: boolean }[]) if (r.key in m) m[r.key] = r.enabled;
  return m;
}

export function ModulesProvider({ children }: { children: ReactNode }) {
  const { profile, refreshProfile } = useAuth();
  const [app, setApp] = useState<Modules>(DEFAULT);

  const reload = useCallback(async () => {
    const m = await fetchAppModules().catch(() => null);
    if (m) { setApp(m); setLocal('modules', JSON.stringify(m)).catch(() => {}); }
  }, []);

  useEffect(() => {
    // nejdřív uložený stav (rychlý start bez sítě), pak databáze; znovu při návratu do aplikace
    getLocal('modules')
      .then(s => { if (s) { try { setApp({ ...DEFAULT, ...JSON.parse(s) }); } catch { /* nic */ } } })
      .catch(() => {})
      .finally(() => { reload(); });
    const sub = AppState.addEventListener('change', st => { if (st === 'active') reload(); });
    return () => sub.remove();
  }, [reload]);

  const off = useMemo(() => profile?.modules_off ?? [], [profile?.modules_off]);
  const on = useMemo<Modules>(() => ({
    trainers: app.trainers,
    gamification: app.gamification && !off.includes('gamification'),
    social: app.social && !off.includes('social'),
    shop: app.shop && !off.includes('shop'),
    mealplan: app.mealplan && !off.includes('mealplan'),
    sports: app.sports && !off.includes('sports'),
    clubs: app.clubs,
  }), [app, off]);

  const setUserModule = useCallback(async (key: ModuleKey, enabled: boolean) => {
    if (!profile) return;
    const next = enabled ? off.filter(k => k !== key) : [...new Set([...off, key])];
    const { error } = await supabase.from('profiles').update({ modules_off: next }).eq('id', profile.id);
    if (error) throw error;
    await refreshProfile();
  }, [profile, off, refreshProfile]);

  const value = useMemo(() => ({ app, on, setUserModule, reload }), [app, on, setUserModule, reload]);
  return <ModulesContext.Provider value={value}>{children}</ModulesContext.Provider>;
}

export const useModules = () => useContext(ModulesContext);
