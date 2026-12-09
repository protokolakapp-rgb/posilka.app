import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Button, Card, Chips, Flash, ListEnd, P, Row } from '@/components/ui';
import { useMe } from '@/lib/auth';
import { useLoad } from '@/lib/data';
import { fmtNum } from '@/lib/format';
import { tn, tx } from '@/lib/i18n';
import { addSavedMeal, mealPortion, savedMeals, type SavedMeal } from '@/lib/meals';
import type { Meal } from '@/lib/nutrition';
import { errorText } from '@/lib/supabase';
import { colors, fonts } from '@/theme';

const PORTIONS = [0.5, 1, 1.5, 2, 3];
const portionLabel = (p: number) => (p === 0.5 ? '½' : p === 1.5 ? '1½' : String(p));

/** Uložená jídla v Přidat jídlo: klepnutím vybrat porce a přidat jako jednu položku */
export function SavedMealsList({ q, date, meal, onAdded }: { q: string; date: string; meal: Meal; onAdded: (name: string) => void }) {
  const { data } = useLoad(savedMeals, []);
  const [open, setOpen] = useState<string | null>(null);
  if (!data) return null;
  const hits = data.filter(m => !q || m.name.toLowerCase().includes(q));
  if (q && hits.length === 0) return null;
  return (
    <View>
      <Row style={{ marginTop: 18, alignItems: 'flex-end' }}>
        <Text style={{ fontFamily: fonts.display, fontSize: 22, color: colors.ink, textTransform: 'uppercase', marginBottom: 4 }}>{tx('Uložená jídla')}</Text>
        <Pressable onPress={() => router.push({ pathname: '/meal/[id]', params: { id: 'new' } })} accessibilityRole="button"
          accessibilityLabel={tx('Nové uložené jídlo')} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingBottom: 6 }}>
          <Ionicons name="add" size={20} color={colors.ink} />
          <Text style={{ fontFamily: fonts.displayBold, fontSize: 15, letterSpacing: 1, color: colors.ink }}>{tx('NOVÉ')}</Text>
        </Pressable>
      </Row>
      {hits.length === 0 && (
        <Card panel style={{ marginBottom: 10 }}>
          <P small>{tx('Jíš často totéž? Ulož si jídlo nebo recept a příště ho přidáš jedním klepnutím. Nejrychleji: v Jídle u chodu klepni na „Uložit jako jídlo“.')}</P>
        </Card>
      )}
      {hits.map((m, i) => (
        <MealRow key={m.id} m={m} first={i === 0} open={open === m.id} onToggle={() => setOpen(o => (o === m.id ? null : m.id))}
          date={date} meal={meal} onAdded={onAdded} />
      ))}
      {hits.length > 0 && <ListEnd />}
    </View>
  );
}

function MealRow({ m, first, open, onToggle, date, meal, onAdded }: {
  m: SavedMeal; first: boolean; open: boolean; onToggle: () => void; date: string; meal: Meal; onAdded: (name: string) => void;
}) {
  const me = useMe();
  const [portions, setPortions] = useState(1);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const one = mealPortion(m, 1);
  const p = mealPortion(m, portions);
  async function add() {
    setBusy(true); setErr(null);
    try { await addSavedMeal(me.id, date, meal, m, portions); onAdded(m.name); }
    catch (e) { setErr(errorText(e)); setBusy(false); }
  }
  return (
    <View style={{ borderTopWidth: first ? 0 : 1, borderColor: colors.line }}>
      <Pressable onPress={onToggle} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={m.name}
        style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9 }, pressed && { backgroundColor: colors.surface2 }]}>
        <Ionicons name={m.servings > 1 ? 'restaurant' : 'bookmark'} size={20} color={colors.ink} />
        <View style={{ flex: 1 }}>
          <P bold style={{ fontSize: 15 }}>{m.name}</P>
          <P small muted>
            {[m.servings > 1 ? tx('recept · 1 porce') : tn(m.items.length, '{n} položka|{n} položky|{n} položek'),
              one.protein != null ? `B ${fmtNum(one.protein)}` : null, one.carbs != null ? `S ${fmtNum(one.carbs)}` : null,
              one.fat != null ? `T ${fmtNum(one.fat)}` : null].filter(Boolean).join(' · ')}
          </P>
        </View>
        <Text style={{ fontFamily: fonts.display, fontSize: 20, color: colors.ink }}>{Math.round(one.kcal)}</Text>
      </Pressable>
      {open && (
        <View style={{ paddingBottom: 12 }}>
          <Chips label={m.servings > 1 ? tx('Kolik porcí') : tx('Kolikrát')}
            options={PORTIONS.map(x => ({ value: x, label: m.servings > 1 ? portionLabel(x) : `${portionLabel(x)}×` }))}
            value={portions} onChange={setPortions} />
          <Flash text={err} kind="bad" />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button kind="primary" title={tx('Přidat · {kcal} kcal', { kcal: Math.round(p.kcal) })} loading={busy} onPress={add} style={{ flex: 1 }} />
            <Button title={tx('Upravit')} onPress={() => router.push({ pathname: '/meal/[id]', params: { id: m.id } })} />
          </View>
        </View>
      )}
    </View>
  );
}
