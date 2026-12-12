import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { FoodPicker } from '@/components/FoodPicker';
import { SavedMealsList } from '@/components/SavedMeals';
import { Chips, Flash, Kicker, Screen } from '@/components/ui';
import { flashNext } from '@/lib/flash';
import { dayName, dayOffset, fmtShort } from '@/lib/format';
import { tx } from '@/lib/i18n';
import { planFood, planSavedMeal } from '@/lib/mealPlan';
import { MEALS, mealGenitive, type Meal } from '@/lib/nutrition';

/** Naplánovat jídlo na den a chod: stejné hledání jako Přidat jídlo, hodnotí se podle plánu toho dne. */
export default function PlanAdd() {
  const params = useLocalSearchParams<{ day?: string; meal?: string }>();
  const day = params.day ?? dayOffset(0);
  const [meal, setMeal] = useState<Meal>((MEALS.some(m => m.key === params.meal) ? params.meal : 'obed') as Meal);
  const [note, setNote] = useState<string | null>(null);
  const done = (name: string) => {
    flashNext(tx('{name} naplánováno ✓', { name }));
    router.back();
  };
  return (
    <Screen edges={['bottom']}>
      <Kicker>{`${dayName(day)} ${fmtShort(day)}`}</Kicker>
      <Chips label={tx('Jídlo')} options={MEALS.map(m => ({ value: m.key, label: m.label }))} value={meal} onChange={setMeal} />
      <Flash text={note} kind="warn" />
      <FoodPicker day={day} plan
        target={tx('Do plánu {meal}', { meal: mealGenitive(meal) })}
        addLabel={() => tx('Naplánovat do {p0}', { p0: mealGenitive(meal) })}
        onNote={setNote}
        extra={(q, rem, color) => <SavedMealsList q={q} date={day} meal={meal} rem={rem} color={color}
          onAdd={(m, portions) => planSavedMeal(day, meal, m, portions)} onAdded={done} />}
        onAdd={async (item, grams) => { await planFood(day, meal, item, grams); done(item.name); }} />
    </Screen>
  );
}
