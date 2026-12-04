import { router } from 'expo-router';
import { useState } from 'react';
import { DaySwitcher, NutritionDay } from '@/components/Nutrition';
import { Flash, H1, Screen } from '@/components/ui';
import { useMe } from '@/lib/auth';
import { getProfile, useLoad } from '@/lib/data';
import { useFlash } from '@/lib/flash';
import { dayOffset } from '@/lib/format';

/** Kalorické tabulky klienta: den, souhrn, voda, jídla. */
export default function Food() {
  const me = useMe();
  const flash = useFlash();
  const [date, setDate] = useState(dayOffset(0));
  // cíle si klient nastaví sám jen bez trenéra (jinak je nastavuje trenér)
  const fresh = useLoad(() => getProfile(me.id), [me.id]);
  const hasTrainer = !!(fresh.data?.trainer_id ?? me.trainer_id);

  return (
    <Screen>
      <H1>Jídlo</H1>
      <Flash text={flash.msg?.text ?? null} kind={flash.msg?.kind} />
      <DaySwitcher date={date} onChange={setDate} />
      <NutritionDay key={date} clientId={me.id} me={me} date={date} editable
        onGoals={hasTrainer ? undefined : () => router.push({ pathname: '/nutrition-goals', params: { client: me.id } })} />
    </Screen>
  );
}
