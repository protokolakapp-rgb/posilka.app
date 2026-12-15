import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { AvatarStrip } from '@/components/AvatarStrip';
import { SkillStrip } from '@/components/Skills';
import { BadgeDetail, BadgeTile } from '@/components/Badges';
import { TitlePicker } from '@/components/Titles';
import { getRarity, type RarityRow } from '@/lib/titles';
import { LevelBlock, SpecialList } from '@/components/Gamification';
import { Button, Buttons, ErrorBox, H1, H2, Loading, P, Screen, Stats } from '@/components/ui';
import { useMe } from '@/lib/auth';
import { badgeStates, getProgress, isSecret, isSpecial, SECTIONS, SOCIAL_BOUND, TRAINER_BOUND, TRAINER_KEYS, TRAINER_SECTIONS, type AchKey } from '@/lib/achievements';
import { getProfile, useLoad } from '@/lib/data';
import { tn, tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';

/** Odznaky klienta: mřížka po oblastech. Klient vidí svoje, trenér odznaky svého klienta (?client=). */
export default function Badges() {
  const me = useMe();
  const params = useLocalSearchParams<{ client?: string }>();
  const clientId = params.client ?? me.id;
  const own = clientId === me.id;
  const trainerView = own && me.role === 'trainer';   // trenér a jeho vlastní (trenérské) odznaky
  const sections = trainerView ? TRAINER_SECTIONS : SECTIONS;
  const [open, setOpen] = useState<AchKey | null>(null);
  const { on } = useModules();

  const { data, error, loading, reload } = useLoad(async () => {
    const [progress, client, rarity] = await Promise.all([getProgress(clientId, trainerView), own ? Promise.resolve(null) : getProfile(clientId),
      on.gamification && !trainerView ? getRarity().catch(() => [] as RarityRow[]) : Promise.resolve([] as RarityRow[])]);
    // vypnutí trenéři: odznaky vázané na trenéra jen když už je klient má
    const states = badgeStates(progress, trainerView ? TRAINER_KEYS : undefined)
      .filter(s => on.trainers || !TRAINER_BOUND.includes(s.def.key) || s.level > 0)
      .filter(s => on.social || !SOCIAL_BOUND.includes(s.def.key) || s.level > 0);
    return { states, client, progress, rarity };
  }, [clientId, trainerView, on.trainers, on.gamification, on.social]);

  if (error) return <Screen edges={[]}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!data) return <Screen edges={[]}>{loading ? <Loading /> : null}</Screen>;

  // skryté odznaky se počítají až po získání
  const shown = data.states.filter(s => !isSecret(s));
  const levels = shown.reduce((n, s) => n + s.level, 0);
  const total = shown.reduce((n, s) => n + s.thresholds.length, 0);
  const kinds = shown.filter(s => s.level > 0).length;

  return (
    <Screen edges={['bottom']} onRefresh={reload} refreshing={loading}>
      <Stack.Screen options={{ title: own ? tx('ODZNAKY') : (data.client?.name ?? '').toUpperCase() }} />
      {!own && <H1>{tx('Odznaky')}</H1>}
      {!trainerView && <LevelBlock xp={data.progress.xp} />}
      {own && !trainerView && <AvatarStrip />}
      {own && !trainerView && <SkillStrip />}
      {own && !trainerView && <TitlePicker />}
      <Stats items={[
        { value: String(kinds).padStart(2, '0'), label: tx('Odznaků z {length}', { length: shown.length }) },
        { value: String(levels).padStart(2, '0'), label: tx('Úrovní z {total}', { total: total }) },
      ]} />
      <P small muted style={{ marginTop: 8 }}>
        {trainerView ? tx('Trenérské odznaky za klienty, plný kalendář, vyplněný profil a výzvy, které tví klienti splnili.')
          : own ? tx('Odznaky se počítají samy z toho, co zapíšeš. Klepni na odznak a uvidíš, co je potřeba.')
          : tx('Odznaky se počítají samy ze záznamů klienta. Klepni na odznak pro podrobnosti.')}
      </P>
      {own && on.trainers && me.trainer_id && <Buttons><Button title={tx('Žebříček')} onPress={() => router.push('/leaderboard')} /></Buttons>}
      {!trainerView && (on.trainers || data.progress.earned.some(e => isSpecial(e.key))) && <>
        <H2>{tx('Od trenéra a výzvy')}</H2>
        <SpecialList earned={data.progress.earned}
          empty={own ? tx('Pochvaly od trenéra, splněné cíle a výzvy se objeví tady.') : tx('Zatím žádná pochvala, splněný cíl ani výzva.')} />
      </>}
      {sections.map(sec => {
        const all = data.states.filter(s => sec.keys.includes(s.def.key));
        const states = all.filter(s => !isSecret(s));
        const secret = all.length - states.length;
        const sel = states.find(s => s.def.key === open);
        if (!all.length) return null;
        return (
          <View key={sec.title}>
            <H2>{sec.title}</H2>
            {secret > 0 && (
              <P small muted style={{ marginBottom: 6 }}>
                {secret === all.length ? tx('Tyhle odznaky se ukážou, až je získáš') : tn(secret, 'Ještě {n} skrytý odznak|Ještě {n} skryté odznaky|Ještě {n} skrytých odznaků')}
                {secret === all.length ? ` – ${own ? tx('zkus na nějaký přijít') : tx('klient je zatím nemá')}.` : '.'}
              </P>
            )}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -6 }}>
              {states.map(s => (
                <BadgeTile key={s.def.key} state={s} selected={open === s.def.key}
                  onPress={() => setOpen(o => (o === s.def.key ? null : s.def.key))} />
              ))}
            </View>
            {sel && <BadgeDetail state={sel} own={own} rarity={trainerView ? undefined : data.rarity.filter(r => r.key === sel.def.key)} />}
          </View>
        );
      })}
    </Screen>
  );
}
