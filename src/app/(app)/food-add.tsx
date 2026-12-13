import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useAchievements } from '@/components/Badges';
import { FoodPicker } from '@/components/FoodPicker';
import { SavedMealsList } from '@/components/SavedMeals';
import { Chips, Flash, Screen } from '@/components/ui';
import { useMe } from '@/lib/auth';
import { flashNext, useFlash } from '@/lib/flash';
import { dayOffset } from '@/lib/format';
import { tx } from '@/lib/i18n';
import { addEntry, MEALS, mealGenitive, type Meal } from '@/lib/nutrition';
import { play } from '@/lib/sound';

/** Přidání jídla: uložená jídla, hledání (vlastní + Open Food Facts), čárový kód, vlastní potravina → porce → uložit. */
export default function FoodAdd() {
  const me = useMe();
  const achievements = useAchievements();
  const params = useLocalSearchParams<{ meal?: string; date?: string }>();
  const [meal, setMeal] = useState<Meal>((MEALS.some(m => m.key === params.meal) ? params.meal : 'snidane') as Meal);
  const date = params.date ?? dayOffset(0);
  const [note, setNote] = useState<string | null>(null);
  const flash = useFlash();

  return (
    <Screen edges={['bottom']}>
      <Chips label={tx('Jídlo')} options={MEALS.map(m => ({ value: m.key, label: m.label }))} value={meal} onChange={setMeal} />
      <Flash text={flash.msg?.text ?? null} kind={flash.msg?.kind} />
      <Flash text={note} kind="warn" />
      <FoodPicker
        target={tx('Do {meal}', { meal: mealGenitive(meal) })}
        addLabel={() => tx('Přidat do {p0}', { p0: mealGenitive(meal) })}
        onNote={setNote}
        day={date}
        extra={(q, rem, color) => <SavedMealsList q={q} date={date} meal={meal} rem={rem} color={color} onAdded={name => {
          achievements.check();
          play('pop');
          flashNext(tx('{name} přidáno do {p1} ✓', { name, p1: mealGenitive(meal) }));
          router.back();
        }} />}
        onAdd={async (item, grams) => {
          await addEntry({ client_id: me.id, created_by: me.id, date, meal, item, grams });
          achievements.check();
          play('pop');
          flashNext(tx('{name} přidáno do {p1} ✓', { name: item.name, p1: mealGenitive(meal) }));
          router.back();
        }} />
    </Screen>
  );
}
