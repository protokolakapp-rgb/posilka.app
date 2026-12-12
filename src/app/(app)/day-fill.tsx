import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { useAchievements } from '@/components/Badges';
import { Button, Card, Chips, Empty, ErrorBox, Flash, Kicker, Loading, P, Screen } from '@/components/ui';
import { useMe } from '@/lib/auth';
import { useLoad } from '@/lib/data';
import { flashNext } from '@/lib/flash';
import { remaining, type Remaining } from '@/lib/foodFit';
import { dayName, dayOffset, fmtNum, fmtShort } from '@/lib/format';
import { tx } from '@/lib/i18n';
import { addSavedMeal } from '@/lib/meals';
import { fillCandidates, planFood, planSavedMeal, planTotals, type FillSrc } from '@/lib/mealPlan';
import { addEntry, getDay, getGoals, MEALS, sum, type Meal } from '@/lib/nutrition';
import { mealForHour, mealSized, suggestFill, worthFilling, type FillSuggestion } from '@/lib/planLogic';
import { errorText } from '@/lib/supabase';
import { colors, fonts } from '@/theme';

/** Doplň mi den: 1–3 věci z tvých potravin a uložených jídel, které nejlíp dorovnají, co do cílů zbývá (deník nebo plán). */
export default function DayFill() {
  const me = useMe();
  const achievements = useAchievements();
  const params = useLocalSearchParams<{ date?: string; mode?: string }>();
  const date = params.date ?? dayOffset(0);
  const plan = params.mode === 'plan' || date > dayOffset(0);
  const [meal, setMeal] = useState<Meal>(mealForHour(new Date().getHours()));
  const [busy, setBusy] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const { data, error, reload } = useLoad(async () => {
    const [goals, eaten, cands] = await Promise.all([
      getGoals(me.id), plan ? planTotals(date) : getDay(me.id, date).then(d => sum(d.food)), fillCandidates(me.id)]);
    const rem = remaining(goals, eaten);
    return { rem, sugg: suggestFill(cands, rem), cands: cands.length };
  }, [me.id, date, plan]);

  async function add(i: number, s: FillSuggestion<FillSrc>) {
    setBusy(i); setErr(null);
    try {
      for (const p of s.picks) {
        const src = p.cand.src;
        if (src.kind === 'food') {
          if (plan) await planFood(date, meal, src.item, p.grams);
          else await addEntry({ client_id: me.id, created_by: me.id, date, meal, item: src.item, grams: p.grams });
        } else {
          const portions = Math.round((p.grams / src.portionG) * 10) / 10;
          if (plan) await planSavedMeal(date, meal, src.meal, portions);
          else await addSavedMeal(me.id, date, meal, src.meal, portions);
        }
      }
      if (!plan) achievements.check();
      flashNext(plan ? tx('Návrh naplánován ✓') : tx('Návrh přidán do deníku ✓'));
      router.back();
    } catch (e) { setErr(errorText(e)); setBusy(null); }
  }

  if (error) return <Screen edges={['bottom']}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!data) return <Screen edges={['bottom']}><Loading /></Screen>;
  const { rem } = data;

  return (
    <Screen edges={['bottom']}>
      <Kicker>{plan ? tx('Plán na {d}', { d: `${dayName(date)} ${fmtShort(date)}` }) : tx('Deník · {d}', { d: `${dayName(date)} ${fmtShort(date)}` })}</Kicker>
      {!rem ? (
        <Card panel>
          <P>{tx('Na doplnění dne potřebuju tvoje denní cíle.')}</P>
          <Button kind="primary" title={tx('Nastavit denní cíle')} style={{ marginTop: 10 }}
            onPress={() => router.push({ pathname: '/nutrition-goals', params: { client: me.id } })} />
        </Card>
      ) : (
        <>
          <LeftLine rem={rem} />
          {!worthFilling(rem) ? (
            <Empty>{tx('Den je skoro splněný – doplňovat nic nemusíš. 👌')}</Empty>
          ) : data.cands === 0 ? (
            <Empty>{tx('Zatím nemám z čeho vybírat. Návrhy skládám z potravin, které jíš, z vlastních potravin a uložených jídel.')}</Empty>
          ) : data.sugg.length === 0 ? (
            <Empty>{tx('Z tvých potravin se nic nehodí – všechno by přešvihlo limit. Zkus vyhledat něco nového.')}</Empty>
          ) : (
            <>
              <Chips label={plan ? tx('Kam naplánovat') : tx('Kam přidat')} options={MEALS.map(m => ({ value: m.key, label: m.label }))} value={meal} onChange={setMeal} />
              <Flash text={err} kind="bad" />
              {data.sugg.map((s, i) => (
                <Suggestion key={i} n={i + 1} s={s} rem={rem} plan={plan} busy={busy === i} disabled={busy != null} onAdd={() => add(i, s)} />
              ))}
              <P small muted>{tx('Návrhy skládám z toho, co jíš, z vlastních potravin a uložených jídel. Porce si můžeš potom upravit.')}</P>
            </>
          )}
        </>
      )}
    </Screen>
  );
}

function LeftLine({ rem }: { rem: Remaining }) {
  const parts = [
    rem.left.kcal != null && tx('{v} kcal', { v: fmtNum(Math.round(rem.left.kcal)) }),
    rem.left.protein != null && tx('B {v} g', { v: fmtNum(Math.round(rem.left.protein)) }),
    rem.left.carbs != null && tx('S {v} g', { v: fmtNum(Math.round(rem.left.carbs)) }),
    rem.left.fat != null && tx('T {v} g', { v: fmtNum(Math.round(rem.left.fat)) }),
  ].filter(Boolean).join(' · ');
  return (
    <View style={{ marginBottom: 12 }}>
      <P bold>{tx('Zbývá: {p}', { p: parts })}</P>
      {mealSized(rem) && <P small muted>{tx('To je víc než na jedno jídlo – návrhy jsou na jeden chod. Po přidání ti poradím zase.')}</P>}
    </View>
  );
}

function Suggestion({ n, s, rem, plan, busy, disabled, onAdd }: {
  n: number; s: FillSuggestion<FillSrc>; rem: Remaining; plan: boolean; busy: boolean; disabled: boolean; onAdd: () => void;
}) {
  const after = (k: 'kcal' | 'protein' | 'carbs' | 'fat') => {
    const goal = rem.goal[k], left = rem.left[k];
    if (goal == null || left == null) return null;
    const v = Math.round(goal - left + s.total[k]);
    const label = k === 'kcal' ? `${fmtNum(v)} / ${fmtNum(goal)} kcal` : `${{ protein: tx('B'), carbs: tx('S'), fat: tx('T') }[k]} ${fmtNum(v)} / ${fmtNum(goal)} g`;
    return label;
  };
  return (
    <Card style={{ marginBottom: 12 }}>
      <Text style={{ fontFamily: fonts.displayBold, fontSize: 20, color: colors.ink }}>{tx('Návrh {n}', { n })}</Text>
      {s.picks.map(p => {
        const src = p.cand.src;
        const amount = src.kind === 'meal' ? tx('{n}× porce', { n: fmtNum(Math.round((p.grams / src.portionG) * 10) / 10) }) : `${fmtNum(p.grams)} g`;
        return (
          <View key={p.cand.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, borderTopWidth: 1, borderColor: colors.line }}>
            <View style={{ flex: 1 }}>
              <P bold>{p.cand.name}</P>
              <P small muted>{`${amount} · B ${fmtNum(Math.round(p.n.protein))} · S ${fmtNum(Math.round(p.n.carbs))} · T ${fmtNum(Math.round(p.n.fat))}`}</P>
            </View>
            <Text style={{ fontFamily: fonts.display, fontSize: 20, color: colors.ink }}>{Math.round(p.n.kcal)}</Text>
          </View>
        );
      })}
      <P small style={{ marginTop: 6 }}>{tx('Po přidání: {p}', { p: [after('kcal'), after('protein'), after('carbs'), after('fat')].filter(Boolean).join(' · ') })}</P>
      <Button kind="primary" title={plan ? tx('Naplánovat') : tx('Přidat do deníku')} loading={busy} disabled={disabled && !busy} onPress={onAdd} style={{ marginTop: 10 }} />
    </Card>
  );
}
