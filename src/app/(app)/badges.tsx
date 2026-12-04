import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { BadgeDetail, BadgeTile } from '@/components/Badges';
import { LevelBlock, SpecialList } from '@/components/Gamification';
import { Button, Buttons, ErrorBox, H1, H2, Loading, P, Screen, Stats } from '@/components/ui';
import { useMe } from '@/lib/auth';
import { badgeStates, getProgress, SECTIONS, TRAINER_KEYS, TRAINER_SECTIONS, type AchKey } from '@/lib/achievements';
import { getProfile, useLoad } from '@/lib/data';

/** Odznaky klienta: mřížka po oblastech. Klient vidí svoje, trenér odznaky svého klienta (?client=). */
export default function Badges() {
  const me = useMe();
  const params = useLocalSearchParams<{ client?: string }>();
  const clientId = params.client ?? me.id;
  const own = clientId === me.id;
  const trainerView = own && me.role === 'trainer';   // trenér a jeho vlastní (trenérské) odznaky
  const sections = trainerView ? TRAINER_SECTIONS : SECTIONS;
  const [open, setOpen] = useState<AchKey | null>(null);

  const { data, error, loading, reload } = useLoad(async () => {
    const [progress, client] = await Promise.all([getProgress(clientId), own ? Promise.resolve(null) : getProfile(clientId)]);
    return { states: badgeStates(progress, trainerView ? TRAINER_KEYS : undefined), client, progress };
  }, [clientId, trainerView]);

  if (error) return <Screen edges={[]}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!data) return <Screen edges={[]}>{loading ? <Loading /> : null}</Screen>;

  const levels = data.states.reduce((n, s) => n + s.level, 0);
  const total = data.states.reduce((n, s) => n + s.thresholds.length, 0);
  const kinds = data.states.filter(s => s.level > 0).length;

  return (
    <Screen edges={['bottom']} onRefresh={reload} refreshing={loading}>
      <Stack.Screen options={{ title: own ? 'ODZNAKY' : (data.client?.name ?? '').toUpperCase() }} />
      {!own && <H1>Odznaky</H1>}
      {!trainerView && <LevelBlock xp={data.progress.xp} />}
      <Stats items={[
        { value: String(kinds).padStart(2, '0'), label: `Odznaků z ${data.states.length}` },
        { value: String(levels).padStart(2, '0'), label: `Úrovní z ${total}` },
      ]} />
      <P small muted style={{ marginTop: 8 }}>
        {trainerView ? 'Trenérské odznaky za klienty, plný kalendář, vyplněný profil a výzvy, které tví klienti splnili.'
          : own ? 'Odznaky se počítají samy z toho, co zapíšeš. Klepni na odznak a uvidíš, co je potřeba.'
          : 'Odznaky se počítají samy ze záznamů klienta. Klepni na odznak pro podrobnosti.'}
      </P>
      {own && me.trainer_id && <Buttons><Button title="Žebříček" onPress={() => router.push('/leaderboard')} /></Buttons>}
      {!trainerView && <>
        <H2>Od trenéra a výzvy</H2>
        <SpecialList earned={data.progress.earned}
          empty={own ? 'Pochvaly od trenéra, splněné cíle a výzvy se objeví tady.' : 'Zatím žádná pochvala, splněný cíl ani výzva.'} />
      </>}
      {sections.map(sec => {
        const states = data.states.filter(s => sec.keys.includes(s.def.key));
        const sel = states.find(s => s.def.key === open);
        return (
          <View key={sec.title}>
            <H2>{sec.title}</H2>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -6 }}>
              {states.map(s => (
                <BadgeTile key={s.def.key} state={s} selected={open === s.def.key}
                  onPress={() => setOpen(o => (o === s.def.key ? null : s.def.key))} />
              ))}
            </View>
            {sel && <BadgeDetail state={sel} own={own} />}
          </View>
        );
      })}
    </Screen>
  );
}
