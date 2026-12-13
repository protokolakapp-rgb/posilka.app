import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { Button, P, Row } from '@/components/ui';
import type { Remaining } from '@/lib/foodFit';
import { fmtNum } from '@/lib/format';
import { tx } from '@/lib/i18n';
import type { PlanItem } from '@/lib/mealPlan';
import { sum } from '@/lib/nutrition';
import { colors, fonts, radius } from '@/theme';

/** Jídlo nahoře: Jídelníček (plán na týden) a Nákupní seznam – jen se zapnutým modulem */
export function PlanLinks({ date }: { date: string }) {
  const link = (icon: 'calendar-outline' | 'cart-outline', label: string, onPress: () => void) => (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => [{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 40, paddingHorizontal: 10,
        borderRadius: radius.pill, borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: colors.surface }, pressed && { backgroundColor: colors.surface2 }]}>
      <Ionicons name={icon} size={18} color={colors.ink} />
      <Text numberOfLines={1} adjustsFontSizeToFit style={{ flexShrink: 1, fontFamily: fonts.bodySemi, fontSize: 14, color: colors.ink }}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
      {link('calendar-outline', tx('Jídelníček'), () => router.push({ pathname: '/meal-plan', params: { day: date } }))}
      {link('cart-outline', tx('Nákupní seznam'), () => router.push('/shopping'))}
    </View>
  );
}

/** U chodu v deníku: co je na něj naplánované a ještě nesnědené → Snědeno jedním klepnutím */
export function PlannedCard({ items, busy, onEat, date }: { items: PlanItem[]; busy: boolean; onEat: () => void; date: string }) {
  const kcal = Math.round(sum(items).kcal);
  return (
    <View style={{ borderWidth: 1, borderColor: colors.accentLine, backgroundColor: colors.accentSoft, borderRadius: radius.sm, padding: 10, marginBottom: 6 }}>
      <Row style={{ justifyContent: 'flex-start', gap: 6 }}>
        <Ionicons name="calendar" size={16} color={colors.accentInk} />
        <Text style={{ fontFamily: fonts.bodySemi, fontSize: 12, letterSpacing: 0.9, color: colors.accentInk, textTransform: 'uppercase' }}>{tx('Podle plánu')}</Text>
      </Row>
      <P small numberOfLines={2} style={{ marginTop: 2 }}>{`${items.map(i => i.name).join(', ')} · ${fmtNum(kcal)} kcal`}</P>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
        <Button small kind="primary" title={tx('Snědeno ✓')} loading={busy} onPress={onEat} />
        <Button small title={tx('Upravit plán')} onPress={() => router.push({ pathname: '/meal-plan', params: { day: date } })} />
      </View>
    </View>
  );
}

/** V deníku pod makry: když něco zbývá → Doplň mi den */
export function DayFillLink({ rem, date }: { rem: Remaining; date: string }) {
  const kcal = Math.max(0, Math.round(rem.left.kcal ?? 0));
  const protein = Math.max(0, Math.round(rem.gap.protein ?? 0));
  const what = protein >= 12
    ? tx('Zbývá {k} kcal a {p} g bílkovin – navrhnu, čím to dorovnat.', { k: fmtNum(kcal), p: fmtNum(protein) })
    : tx('Zbývá {k} kcal – navrhnu, čím to dorovnat.', { k: fmtNum(kcal) });
  return (
    <Pressable onPress={() => router.push({ pathname: '/day-fill', params: { date } })} accessibilityRole="button" accessibilityLabel={tx('Doplň mi den')}
      style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, marginTop: 10, borderRadius: radius.md,
        backgroundColor: colors.bar }, pressed && { opacity: 0.85 }]}>
      <Ionicons name="sparkles" size={22} color={colors.accent} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: fonts.displayBold, fontSize: 18, color: colors.onBar }}>{tx('Doplň mi den')}</Text>
        <Text style={{ fontFamily: fonts.body, fontSize: 13, color: colors.onBar, opacity: 0.8 }}>{what}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.onBar} />
    </Pressable>
  );
}
