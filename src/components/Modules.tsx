import { useState } from 'react';
import { Text, View } from 'react-native';
import { useAuth } from '@/lib/auth';
import { tx } from '@/lib/i18n';
import { useModules, type ModuleKey } from '@/lib/modules';
import { errorText, supabase } from '@/lib/supabase';
import { colors, fonts } from '@/theme';
import { Button, Flash, ListCard, P, Screen, Toggle } from './ui';

/** Trenérský účet, když jsou trenéři vypnutí: vysvětlení a přepnutí na sportovce */
export function TrainersOff() {
  const { refreshProfile, signOut } = useAuth();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  async function switchRole() {
    setBusy(true); setMsg(null);
    const { error } = await supabase.rpc('switch_to_athlete');
    if (error) { setMsg(errorText(error)); setBusy(false); return; }
    await refreshProfile();
  }
  return (
    <Screen>
      <View style={{ marginTop: 40 }}>
        <Text style={{ fontFamily: fonts.display, fontSize: 34, lineHeight: 36, textTransform: 'uppercase', color: colors.ink }}>
          {tx('Účty trenérů jsou dočasně vypnuté')}
        </Text>
        <P style={{ marginTop: 12 }}>
          {tx('Posilka se teď zaměřuje na sportovce: tréninky, jídlo, odznaky a brzy i přátele a komunitu. Trenéry vrátíme později.')}
        </P>
        <P style={{ marginTop: 8 }}>
          {tx('Účet můžeš přepnout na sportovce a používat Posilku pro sebe. Tvoji klienti zůstanou bez trenéra, jejich data se nesmažou.')}
        </P>
        <Flash text={msg} kind="bad" />
        <Button kind="primary" block title={busy ? tx('Přepínám…') : tx('Přepnout na sportovce')} onPress={switchRole} loading={busy} style={{ marginTop: 16 }} />
        <Button block title={tx('Odhlásit se')} onPress={signOut} style={{ marginTop: 8 }} />
      </View>
    </Screen>
  );
}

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
