import { router } from 'expo-router';
import { useState } from 'react';
import { Text } from 'react-native';
import { PlanLinks } from '@/components/MealPlan';
import { needsLine } from '@/components/Needs';
import { DaySwitcher, NutritionDay } from '@/components/Nutrition';
import { WeekFood } from '@/components/WeekFood';
import { Button, Buttons, Card, Flash, H1, P, Screen } from '@/components/ui';
import { useMe } from '@/lib/auth';
import { getBody, useLoad } from '@/lib/data';
import { useFlash } from '@/lib/flash';
import { dayOffset } from '@/lib/format';
import { dailyNeeds, missingForNeeds } from '@/lib/needs';
import { getGoals, setGoals } from '@/lib/nutrition';
import { errorText } from '@/lib/supabase';
import { colors, fonts } from '@/theme';
import { tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';

/** Kalorické tabulky klienta: den, souhrn, voda, jídla. */
export default function Food() {
  const me = useMe();
  const flash = useFlash();
  const [date, setDate] = useState(dayOffset(0));
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const info = useLoad(async () => {
    const [body, goals] = await Promise.all([getBody(me.id), getGoals(me.id)]);
    return { ...body, goals };
  }, [me.id, version]);
  const p = info.data?.profile;
  const { on } = useModules();
  const hasTrainer = on.trainers && !!(p ? p.trainer_id : me.trainer_id);
  const goals = info.data?.goals ?? null;
  // cíle si klient nastaví sám bez trenéra, nebo dokud mu je trenér nenastavil
  const canSetGoals = !hasTrainer || (!!info.data && (!goals || goals.updated_by === me.id));
  const input = p ? {
    sex: p.sex, birth_year: p.birth_year, height_cm: p.height_cm, activity: p.activity,
    body_goal: p.body_goal, target_weight: p.target_weight != null ? Number(p.target_weight) : null, weight: info.data?.weight,
  } : null;
  const needs = input ? dailyNeeds(input) : null;
  const missing = input ? missingForNeeds(input) : [];
  const openBody = () => router.push('/body');

  async function useNeeds() {
    if (!needs) return;
    setBusy(true);
    try {
      await setGoals(me.id, { kcal: needs.kcal, protein: needs.protein, carbs: needs.carbs, fat: needs.fat, fiber: needs.fiber, sugars_max: needs.sugars_max, water_ml: needs.water_ml });
      flash.show(tx('Denní cíle nastavené podle výpočtu ✓')); setVersion(v => v + 1);
    } catch (e) { flash.show(errorText(e), 'bad'); } finally { setBusy(false); }
  }

  const title = { fontFamily: fonts.displayBold, fontSize: 20 as const, color: colors.ink };
  return (
    <Screen>
      <H1>{tx('Jídlo')}</H1>
      <Flash text={flash.msg?.text ?? null} kind={flash.msg?.kind} />
      {info.data && !goals && canSetGoals && (
        needs ? (
          <Card panel style={{ marginBottom: 14 }}>
            <Text style={title}>{tx('Tvoje denní potřeba')}</Text>
            <P small style={{ marginTop: 4 }}>{needsLine(needs)}</P>
            <Buttons>
              <Button kind="primary" title={tx('Použít jako denní cíle')} onPress={useNeeds} loading={busy} />
              <Button title={tx('Jak se to počítá')} onPress={openBody} />
            </Buttons>
          </Card>
        ) : (
          <Card panel style={{ marginBottom: 14 }}>
            <Text style={title}>{tx('Kolik čeho potřebuješ?')}</Text>
            <P small style={{ marginTop: 4 }}>{tx('Zadej výšku, váhu a cíl – spočítáme ti kalorie, bílkoviny, sacharidy, tuky i vodu na den.')}{missing.length < 6 ? tx(' Chybí ještě: {p0}.', { p0: missing.join(', ') }) : ''}
            </P>
            <Buttons><Button kind="primary" title={tx('Zadat výšku, váhu a cíl')} onPress={openBody} /></Buttons>
          </Card>
        )
      )}
      {on.mealplan && <PlanLinks date={date} />}
      <DaySwitcher date={date} onChange={setDate} />
      <NutritionDay key={`${date}-${version}`} clientId={me.id} me={me} date={date} editable
        onGoals={canSetGoals ? () => router.push({ pathname: '/nutrition-goals', params: { client: me.id } }) : undefined}
        onBody={openBody} />
      <WeekFood clientId={me.id} date={date} goals={goals} onPick={setDate} />
    </Screen>
  );
}
