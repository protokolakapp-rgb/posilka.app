import Ionicons from '@expo/vector-icons/Ionicons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { FoodPicker } from '@/components/FoodPicker';
import { Button, ErrorBox, Field, Flash, H2, Kicker, ListEnd, Loading, P, Row, Screen } from '@/components/ui';
import { useLoad } from '@/lib/data';
import { flashNext } from '@/lib/flash';
import { fmtNum, parseNum } from '@/lib/format';
import { tx } from '@/lib/i18n';
import { deleteMeal, itemFromEntry, itemFromFood, mealPortion, mealTotals, saveMeal, savedMeal, type MealItem } from '@/lib/meals';
import { getDay, mealLabel, type Meal } from '@/lib/nutrition';
import { useMe } from '@/lib/auth';
import { useModules } from '@/lib/modules';
import { errorText } from '@/lib/supabase';
import { card, colors, fonts, radius } from '@/theme';

/** Uložené jídlo / recept: název, porce, suroviny (z hledání nebo z jídelníčku), postup */
export default function MealEdit() {
  const me = useMe();
  const { id, from_date, from_meal } = useLocalSearchParams<{ id: string; from_date?: string; from_meal?: string }>();
  const isNew = !id || id === 'new';
  const { data, error, reload } = useLoad(async () => {
    if (!isNew) return savedMeal(id);
    if (from_date && from_meal) {
      const day = await getDay(me.id, from_date);
      const items = day.food.filter(e => e.meal === from_meal).map(itemFromEntry);
      return { id: '', name: mealLabel(from_meal as Meal), servings: 1, note: null, items, used_at: null };
    }
    return { id: '', name: '', servings: 1, note: null, items: [] as MealItem[], used_at: null };
  }, [id, from_date, from_meal]);

  if (error) return <Screen edges={['bottom']}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!data) return <Screen edges={['bottom']}><Loading /></Screen>;
  return <Editor key={data.id || 'new'} initial={data} isNew={isNew} />;
}

function Editor({ initial, isNew }: { initial: { id: string; name: string; servings: number; note: string | null; items: MealItem[] }; isNew: boolean }) {
  const [name, setName] = useState(initial.name);
  const [servings, setServings] = useState(String(initial.servings));
  const [note, setNote] = useState(initial.note ?? '');
  const [items, setItems] = useState<MealItem[]>(initial.items);
  const [adding, setAdding] = useState(initial.items.length === 0);
  const [busy, setBusy] = useState(false);
  const [armed, setArmed] = useState(false);
  const [msg, setMsg] = useState<{ text: string; kind: 'ok' | 'bad' | 'warn' } | null>(null);
  const { on } = useModules();

  const n = Math.round(parseNum(servings));
  const sv = n >= 1 && n <= 50 ? n : 1;
  const total = mealTotals(items);
  const one = mealPortion({ items, servings: sv }, 1);

  async function save() {
    if (!name.trim()) { setMsg({ text: tx('Napiš název.'), kind: 'bad' }); return; }
    if (!(n >= 1 && n <= 50)) { setMsg({ text: tx('Počet porcí musí být 1 až 50.'), kind: 'bad' }); return; }
    if (!items.length) { setMsg({ text: tx('Přidej aspoň jednu surovinu.'), kind: 'bad' }); return; }
    setBusy(true);
    try {
      await saveMeal({ id: isNew ? undefined : initial.id, name, servings: n, note, items });
      flashNext(tx('Jídlo „{name}“ uložené ✓', { name: name.trim() }));
      router.back();
    } catch (e) { setMsg({ text: errorText(e), kind: 'bad' }); setBusy(false); }
  }

  async function remove() {
    if (!armed) { setArmed(true); return; }
    setBusy(true);
    try { await deleteMeal(initial.id); flashNext(tx('Uložené jídlo smazané.')); router.back(); }
    catch (e) { setMsg({ text: errorText(e), kind: 'bad' }); setBusy(false); }
  }

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: isNew ? tx('NOVÉ JÍDLO') : tx('ULOŽENÉ JÍDLO') }} />
      <Flash text={msg?.text ?? null} kind={msg?.kind} />
      <Field label={tx('Název')} value={name} onChangeText={setName} placeholder={tx('např. Ovesná kaše s banánem')} maxLength={80} />
      <Field label={tx('Počet porcí')} value={servings} onChangeText={setServings} keyboardType="number-pad" placeholder="1" />
      <P small muted style={{ marginTop: -6, marginBottom: 10 }}>
        {tx('Recept na celý hrnec? Zadej, na kolik porcí vyjde – do jídelníčku pak přidáš jen svou porci.')}
      </P>

      <H2>{tx('Suroviny')}</H2>
      {items.map((it, i) => (
        <Row key={`${it.name}-${i}`} style={{ paddingVertical: 8, borderTopWidth: 1, borderColor: colors.line, alignItems: 'center' }}>
          <View style={{ flex: 1 }}>
            <P bold style={{ fontSize: 15 }}>{it.name}</P>
            <P small muted>{[`${fmtNum(it.grams)} g`, it.brand].filter(Boolean).join(' · ')}</P>
          </View>
          <Text style={{ fontFamily: fonts.display, fontSize: 20, color: colors.ink }}>{Math.round(it.kcal)}</Text>
          <Pressable onPress={() => setItems(list => list.filter((_, k) => k !== i))} accessibilityRole="button"
            accessibilityLabel={tx('Odebrat {name}', { name: it.name })} hitSlop={6}
            style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.lineStrong, borderRadius: radius.sm }}>
            <Ionicons name="close" size={20} color={colors.ink} />
          </Pressable>
        </Row>
      ))}
      {items.length > 0 && <ListEnd />}

      {adding ? (
        <View style={{ ...card, padding: 12, marginTop: 6 }}>
          <Row style={{ marginBottom: 6 }}>
            <Kicker>{tx('Přidat surovinu')}</Kicker>
            {items.length > 0 && (
              <Pressable onPress={() => setAdding(false)} accessibilityRole="button" accessibilityLabel={tx('Zavřít')} hitSlop={8}>
                <Ionicons name="close" size={22} color={colors.ink} />
              </Pressable>
            )}
          </Row>
          <FoodPicker target={tx('Do receptu')} addLabel={() => tx('Přidat do receptu')}
            onNote={t => setMsg(t ? { text: t, kind: 'warn' } : null)}
            onAdd={async (f, grams) => { setItems(list => [...list, itemFromFood(f, grams)]); setMsg(null); }} />
        </View>
      ) : (
        <Button title={tx('+ Přidat surovinu')} onPress={() => setAdding(true)} block style={{ marginTop: 6 }} />
      )}

      {items.length > 0 && (
        <View style={{ marginTop: 16 }}>
          <Kicker>{sv > 1 ? tx('1 porce z {n}', { n: sv }) : tx('Celkem')}</Kicker>
          <Text style={{ fontFamily: fonts.display, fontSize: 56, lineHeight: 58, color: colors.ink }}>
            {Math.round(one.kcal)}<Text style={{ fontSize: 22 }}> {tx('KCAL')}</Text>
          </Text>
          <P small muted>
            {[`${fmtNum(one.grams)} g`, one.protein != null ? tx('bílkoviny {v} g', { v: fmtNum(one.protein) }) : null,
              one.carbs != null ? tx('sacharidy {v} g', { v: fmtNum(one.carbs) }) : null, one.fat != null ? tx('tuky {v} g', { v: fmtNum(one.fat) }) : null]
              .filter(Boolean).join(' · ')}
            {sv > 1 ? `\n${tx('Celý recept: {kcal} kcal, {g} g', { kcal: Math.round(total.kcal), g: fmtNum(Math.round(total.grams)) })}` : ''}
          </P>
        </View>
      )}

      <Field label={tx('Postup (nepovinné)')} value={note} onChangeText={setNote} multiline maxLength={3000}
        placeholder={tx('např. Vločky zalij mlékem, povař 3 minuty, přidej banán.')} style={{ marginTop: 16 }} />

      <Button kind="primary" title={tx('Uložit jídlo')} onPress={save} loading={busy && !armed} block />
      {!isNew && on.social && (
        <Button title={tx('Sdílet s přáteli')} onPress={() => router.push({ pathname: '/post-new', params: { meal: initial.id } })}
          block style={{ marginTop: 10 }} />
      )}
      {!isNew && (
        <Button kind={armed ? 'bad' : 'default'} title={armed ? tx('Opravdu smazat?') : tx('Smazat uložené jídlo')} onPress={remove}
          loading={busy && armed} block style={{ marginTop: 10 }} />
      )}
    </Screen>
  );
}
