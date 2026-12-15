import { useState } from 'react';
import { View } from 'react-native';
import { tx } from '@/lib/i18n';
import { useModules, type ModuleKey } from '@/lib/modules';
import { errorText } from '@/lib/supabase';
import { Flash, ListCard, P, Toggle } from './ui';

const LABELS: Record<ModuleKey, { title: string; hint: string }> = {
  trainers: { get title() { return tx('Trenéři'); }, get hint() { return ''; } },
  gamification: {
    get title() { return tx('Odznaky a hra'); },
    get hint() { return tx('odznaky, XP a úrovně, výzvy, žebříček'); },
  },
  social: {
    get title() { return tx('Komunita'); },
    get hint() { return tx('profil, přátelé, příspěvky'); },
  },
  shop: {
    get title() { return tx('Obchod'); },
    get hint() { return tx('vybavení a doplňky stravy z e-shopu Posilky'); },
  },
  mealplan: {
    get title() { return tx('Jídelníček'); },
    get hint() { return tx('plán jídel na týden, Doplň mi den, nákupní seznam'); },
  },
  sports: {
    get title() { return tx('Sporty'); },
    get hint() { return tx('kolový časovač, kola a sparing, techniky, pásky, sparing parťák'); },
  },
  clubs: { get title() { return tx('Účty posiloven'); }, get hint() { return ''; } },
};

/** Profil → Moduly: co si uživatel může vypnout (jen moduly zapnuté pro celou aplikaci) */
export function ModuleToggles() {
  const { app, on, setUserModule } = useModules();
  const [msg, setMsg] = useState<string | null>(null);
  const keys = (['gamification', 'social', 'shop', 'mealplan', 'sports'] as ModuleKey[]).filter(k => app[k]);
  if (!keys.length) return null;
  return (
    <View>
      <ListCard>{keys.map(k => (
        <Toggle key={k} label={LABELS[k].title} hint={LABELS[k].hint} value={on[k]}
          onChange={v => { setMsg(null); setUserModule(k, v).catch(e => setMsg(errorText(e))); }} />
      ))}</ListCard>
      <P small muted style={{ marginTop: 4 }}>{tx('Vypnutá část zmizí z aplikace a nechodí z ní upozornění. Data zůstávají, zapnout ji můžeš kdykoli.')}</P>
      <Flash text={msg} kind="bad" />
    </View>
  );
}
