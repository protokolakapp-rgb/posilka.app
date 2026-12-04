import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { BadgeIcon } from '@/components/Badges';
import { SessionCard, WorkoutCard } from '@/components/Cards';
import { DaySwitcher, NutritionDay } from '@/components/Nutrition';
import { ProgressView } from '@/components/ProgressView';
import { Avatar, Button, Buttons, Empty, ErrorBox, Field, Flash, H1, H2, Kicker, ListEnd, Loading, P, Row, Screen, Stats, Tabs } from '@/components/ui';
import { ACHIEVEMENTS, getProgress, tierStyle, tierTitle, type AchKey, type Progress } from '@/lib/achievements';
import { useMe } from '@/lib/auth';
import { getMeasurements, getPeople, getProfile, getSessions, getWorkouts, isPast, updateClientPlan, useLoad } from '@/lib/data';
import { dayOffset, fmtNum } from '@/lib/format';
import { useFlash } from '@/lib/flash';
import { errorText } from '@/lib/supabase';

type Tab = 'overview' | 'workouts' | 'progress' | 'food' | 'sessions' | 'plan';

export default function ClientDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useMe();
  const flash = useFlash();
  const [tab, setTab] = useState<Tab>('overview');
  const [foodDate, setFoodDate] = useState(dayOffset(0));
  const [goal, setGoal] = useState<string | null>(null);
  const [plan, setPlan] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const { data, error, loading, reload } = useLoad(async () => {
    const [client, workouts, sessions, measurements, people, progress] = await Promise.all([
      getProfile(id), getWorkouts([id]), getSessions(me), getMeasurements(id), getPeople(),
      getProgress(id).catch(() => null),
    ]);
    return { client, workouts, sessions, measurements, people, progress };
  }, [id, me.id]);

  const onChanged = (t: string, k: 'ok' | 'warn' = 'ok') => { flash.show(t, k); reload(); };

  if (error) return <Screen edges={[]}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!data) return <Screen edges={[]}>{loading ? <Loading /> : null}</Screen>;
  const c = data.client;
  if (!c || c.trainer_id !== me.id) return <Screen edges={[]}><Empty>Klient nenalezen.</Empty></Screen>;

  const mySessions = data.sessions.filter(x => x.client_id === c.id);
  const next = mySessions.find(x => x.status === 'confirmed' && !isPast(x));
  const lastWeight = data.measurements[data.measurements.length - 1];

  async function savePlan() {
    setSaving(true);
    try {
      await updateClientPlan(c!.id, goal ?? c!.goal ?? '', plan ?? c!.plan ?? '');
      flash.show('Plán uložen.'); setGoal(null); setPlan(null); reload();
    } catch (e) { flash.show(errorText(e), 'bad'); }
    finally { setSaving(false); }
  }

  return (
    <Screen edges={[]} onRefresh={reload} refreshing={loading}>
      <Stack.Screen options={{ title: '' }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 }}>
        <Avatar name={c.name} />
        <View style={{ flex: 1 }}><H1>{c.name}</H1></View>
      </View>
      <Tabs<Tab>
        options={[
          { value: 'overview', label: 'Přehled' }, { value: 'workouts', label: 'Tréninky' },
          { value: 'progress', label: 'Pokrok' }, { value: 'food', label: 'Jídlo' }, { value: 'sessions', label: 'Termíny' }, { value: 'plan', label: 'Plán' },
        ]}
        value={tab}
        onChange={setTab}
      />
      <Flash text={flash.msg?.text ?? null} kind={flash.msg?.kind} />

      {tab === 'overview' && <>
        <Stats items={[
          { value: String(data.workouts.length).padStart(2, '0'), label: 'Tréninků' },
          { value: lastWeight ? fmtNum(Number(lastWeight.weight)) : '–', label: 'Váha kg' },
        ]} />
        <Kicker style={{ marginTop: 16 }}>Cíl</Kicker>
        <P bold style={{ fontSize: 18 }}>{c.goal || '–'}</P>
        <P muted small style={{ marginTop: 6 }}>Kontakt: {c.contact || '–'}</P>
        <H2>Odznaky</H2>
        <ClientBadges progress={data.progress} onAll={() => router.push({ pathname: '/badges', params: { client: c.id } })} />
        <H2>Další termín</H2>
        {next ? <><SessionCard session={next} me={me} people={data.people} all={data.sessions} showWho={false} onChanged={onChanged} /><ListEnd /></> : <Empty>Nic naplánováno.</Empty>}
        {data.workouts[0] && <>
          <H2>Poslední trénink</H2>
          <WorkoutCard workout={data.workouts[0]} people={data.people} onDeleted={reload} />
          <ListEnd />
        </>}
      </>}

      {tab === 'workouts' && <>
        <Buttons><Button kind="primary" title="+ Zapsat trénink" onPress={() => router.push({ pathname: '/workout-new', params: { client: c.id } })} /></Buttons>
        <View style={{ height: 12 }} />
        {data.workouts.map(w => <WorkoutCard key={w.id} workout={w} people={data.people} onDeleted={reload} />)}
        {data.workouts.length > 0 ? <ListEnd /> : <Empty>Zatím žádné tréninky.</Empty>}
      </>}

      {tab === 'progress' && <ProgressView clientId={c.id} me={me} />}

      {tab === 'food' && <>
        <DaySwitcher date={foodDate} onChange={setFoodDate} />
        <NutritionDay key={foodDate} clientId={c.id} me={me} date={foodDate} editable={false}
          onGoals={() => router.push({ pathname: '/nutrition-goals', params: { client: c.id } })} />
      </>}

      {tab === 'sessions' && <>
        <Buttons><Button kind="primary" title="+ Navrhnout termín" onPress={() => router.push({ pathname: '/session-new', params: { client: c.id } })} /></Buttons>
        <View style={{ height: 12 }} />
        {[...mySessions].reverse().map(x => <SessionCard key={x.id} session={x} me={me} people={data.people} all={data.sessions} showWho={false} onChanged={onChanged} />)}
        {mySessions.length > 0 ? <ListEnd /> : <Empty>Žádné termíny.</Empty>}
      </>}

      {tab === 'plan' && (
        <View>
          <Field label="Cíl klienta" value={goal ?? c.goal ?? ''} onChangeText={setGoal} />
          <Field label="Tréninkový plán a poznámky (klient je uvidí na svém přehledu)" value={plan ?? c.plan ?? ''} onChangeText={setPlan}
            multiline numberOfLines={8} />
          <Button kind="primary" title="Uložit plán" onPress={savePlan} loading={saving} block />
        </View>
      )}
    </Screen>
  );
}

/** Nejvyšší získané úrovně klienta, nejnovější první */
function ClientBadges({ progress, onAll }: { progress: Progress | null; onAll: () => void }) {
  if (!progress) return <P muted small>Odznaky se nepodařilo načíst.</P>;
  const best = new Map<AchKey, number>();
  for (const e of [...progress.earned].sort((a, b) => b.earned_at.localeCompare(a.earned_at))) {
    if (!best.has(e.key)) best.set(e.key, Math.max(...progress.earned.filter(x => x.key === e.key).map(x => x.tier)));
  }
  const list = [...best.entries()].slice(0, 6);
  return <>
    {list.length === 0 ? <Empty>Zatím žádný odznak.</Empty> : list.map(([key, tier]) => {
      const th = progress.tiers[key] ?? [];
      return (
        <Row key={key} style={{ gap: 10, paddingVertical: 6 }}>
          <BadgeIcon badgeKey={key} tier={tierStyle(tier, th.length)} size={36} />
          <P style={{ flex: 1 }}>{tierTitle(key, tier, th) || ACHIEVEMENTS[key].name}</P>
        </Row>
      );
    })}
    <Buttons><Button title={`Všechny odznaky (${best.size})`} onPress={onAll} /></Buttons>
  </>;
}
