import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { P, Toggle } from '@/components/ui';
import type { Fit, FitKey, Remaining } from '@/lib/foodFit';
import { fmtNum } from '@/lib/format';
import { tn, tx } from '@/lib/i18n';
import { colors, fonts } from '@/theme';

/** Nahoře v hledání: co dnes zbývá + přepínač „Podle mých maker“. Bez cílů jen odkaz na jejich nastavení. */
export function FitBar({ rem, on, onChange, clientId }: { rem: Remaining | null; on: boolean; onChange: (v: boolean) => void; clientId: string }) {
  if (!rem) {
    return (
      <Pressable onPress={() => router.push({ pathname: '/nutrition-goals', params: { client: clientId } })} accessibilityRole="button"
        style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, marginBottom: 4 }, pressed && { opacity: 0.6 }]}>
        <Ionicons name="options-outline" size={18} color={colors.ink} />
        <P small style={{ flex: 1 }}>{tx('Nastav si denní cíle a hledání ti ukáže, co doplní chybějící makra.')}</P>
        <Ionicons name="chevron-forward" size={16} color={colors.muted} />
      </Pressable>
    );
  }
  const part = (k: FitKey, label: (v: string) => string) => {
    if (rem.left[k] == null) return null;
    const v = Math.round(rem.left[k]!);
    // přes cíl bílkovin/vlákniny není problém → jen u limitů červeně
    const over = v < 0;
    return (
      <Text key={k} style={{ fontFamily: fonts.bodySemi, fontSize: 14, color: over && k !== 'protein' ? colors.bad : colors.ink }}>
        {over ? tx('přes {v}', { v: label(fmtNum(-v)) }) : label(fmtNum(v))}
      </Text>
    );
  };
  const parts = [
    part('kcal', v => tx('{v} kcal', { v })), part('protein', v => tx('B {v} g', { v })),
    part('carbs', v => tx('S {v} g', { v })), part('fat', v => tx('T {v} g', { v })),
  ].filter(Boolean);
  return (
    <View style={{ borderWidth: 1, borderColor: on ? colors.accentLine : colors.line, backgroundColor: on ? colors.accentSoft : colors.surface, borderRadius: 4, paddingHorizontal: 12, paddingTop: 10, marginBottom: 10 }}>
      <Text style={{ fontFamily: fonts.displayBold, fontSize: 12, letterSpacing: 1, color: colors.muted }}>{tx('ZBÝVÁ DNES')}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 2, marginTop: 2, marginBottom: 8 }}>{parts}</View>
      <Toggle label={tx('Podle mých maker')} value={on} onChange={onChange}
        hint={on ? tx('Nahoře je, co doplní, co ti chybí. Co by přešvihlo limit, schovám.') : tx('Zapni a hledání se zařídí podle toho, co dnes zbývá.')} />
    </View>
  );
}

const FILL_WORD = { protein: () => tx('bílkovin'), fiber: () => tx('vlákniny'), carbs: () => tx('sacharidů'), fat: () => tx('tuků') };
const OVER_WORD = { kcal: () => tx('přes kalorie'), carbs: () => tx('přes sacharidy'), fat: () => tx('přes tuky'), sugars: () => tx('přes cukry') };

/** Odznáčky u potraviny: „+30 g bílkovin“ / „přes tuky · vejde se 40 g“. `perServing` = jídlo po porcích, gramy se neukazují. */
export function FitBadges({ fit, perServing }: { fit: Fit; perServing?: boolean }) {
  const badges: { text: string; bad?: boolean }[] = [];
  if (!fit.fits) {
    fit.over.forEach(k => badges.push({ text: OVER_WORD[k](), bad: true }));
    if (!perServing && fit.maxGrams && fit.maxGrams >= 5) badges.push({ text: tx('vejde se {g} g', { g: fmtNum(fit.maxGrams) }), bad: true });
  }
  fit.fills.slice(0, 2).forEach(f => badges.push({ text: tx('+{g} g {what}', { g: fmtNum(f.g), what: FILL_WORD[f.key]() }) }));
  if (!badges.length) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
      {badges.map(b => (
        <Text key={b.text} style={{
          fontFamily: fonts.bodySemi, fontSize: 12, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 3, overflow: 'hidden',
          color: b.bad ? colors.bad : colors.ok, borderWidth: 1, borderColor: b.bad ? colors.badLine : colors.ok,
        }}>{b.text}</Text>
      ))}
    </View>
  );
}

/** „Skryto 3 – přešvihly by limit“ pod seznamem; klepnutím se ukážou */
export function HiddenToggle({ n, open, onToggle }: { n: number; open: boolean; onToggle: () => void }) {
  return (
    <Pressable onPress={onToggle} accessibilityRole="button" accessibilityState={{ expanded: open }}
      style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 10, borderTopWidth: 1, borderColor: colors.line }, pressed && { backgroundColor: colors.surface2 }]}>
      <Ionicons name={open ? 'eye-off-outline' : 'eye-outline'} size={18} color={colors.muted} />
      <P small muted style={{ flex: 1 }}>{tn(n, 'Skryta {n} položka – přešvihla by limit|Skryty {n} položky – přešvihly by limit|Skryto {n} položek – přešvihly by limit')}</P>
      <Text style={{ fontFamily: fonts.bodySemi, fontSize: 13, color: colors.ink, textTransform: 'uppercase', letterSpacing: 0.9 }}>{open ? tx('Schovat') : tx('Ukázat')}</Text>
    </Pressable>
  );
}
