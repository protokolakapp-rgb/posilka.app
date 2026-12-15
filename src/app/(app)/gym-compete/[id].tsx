import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Button, Chips, Empty, ErrorBox, H1, Loading, P, Screen } from '@/components/ui';
import { CircleNote, GchCard, GchReward, GymRankingView } from '@/components/GymChallenges';
import { ModuleOff } from '@/components/ModuleOff';
import { useLoad } from '@/lib/data';
import { gymChallenges } from '@/lib/gymChallenges';
import { tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';

type Tab = 'vyzvy' | 'zebricek';

/** Výzvy a žebříček posilovny (fáze 5). `?tab=zebricek` otevře rovnou žebříček. */
export default function GymCompete() {
  const { id, tab: tab0 } = useLocalSearchParams<{ id: string; tab?: string }>();
  const { on } = useModules();
  const [tab, setTab] = useState<Tab>(tab0 === 'zebricek' ? 'zebricek' : 'vyzvy');
  const { data, error, reload } = useLoad(() => gymChallenges(id), [id]);
  if (!on.clubs || !on.social) return <ModuleOff text={tx('Výzvy posiloven patří k účtům posiloven a Komunitě.')} />;
  if (error) return <Screen edges={['bottom']}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!data) return <Screen edges={['bottom']}><Loading /></Screen>;
  const t: Tab = on.gamification ? tab : 'vyzvy';
  const canSee = data.eligible || data.can_create;

  return (
    <Screen edges={['bottom']} onRefresh={reload}>
      <Stack.Screen options={{ title: on.gamification ? tx('VÝZVY A ŽEBŘÍČEK') : tx('VÝZVY') }} />
      {data.gym && <H1>{data.gym.name}</H1>}
      {!data.verified ? <Empty>{tx('Výzvy a žebříček má jen ověřená posilovna.')}</Empty> : <>
        {on.gamification && (
          <Chips options={[{ value: 'vyzvy' as const, label: tx('Výzvy') }, { value: 'zebricek' as const, label: tx('Žebříček') }]} value={t} onChange={setTab} />
        )}
        {!data.eligible && !data.can_create && <CircleNote gymId={id} social={data.social} onChanged={reload} />}
        {!data.eligible && data.can_create && t === 'vyzvy' && (
          <P small muted style={{ marginBottom: 10 }}>{tx('Výzvy vyhlašuješ za posilovnu. Přidávají se k nim její členové a lidé, kteří ji mají jako svou.')}</P>
        )}

        {t === 'vyzvy' && <>
          {data.can_create && (
            <Button kind="primary" title={tx('+ Nová výzva')} onPress={() => router.push({ pathname: '/gym-challenge-new', params: { gym: id } })}
              style={{ alignSelf: 'flex-start', marginBottom: 12 }} />
          )}
          {data.challenges.length === 0
            ? <Empty>{data.can_create ? tx('Zatím žádná výzva. Vyhlas první – lidé z posilovny dostanou upozornění.') : tx('Posilovna zatím žádnou výzvu nevyhlásila.')}</Empty>
            : data.challenges.map(c => <GchCard key={c.id} c={c} />)}
          {on.gamification && data.challenges.length > 0 && <GchReward />}
        </>}

        {t === 'zebricek' && (canSee
          ? <GymRankingView gymId={id} joined={data.ranking} eligible={data.eligible} onChanged={reload} />
          : <P small muted>{tx('Žebříček vidí lidé z posilovny.')}</P>)}
      </>}
    </Screen>
  );
}
