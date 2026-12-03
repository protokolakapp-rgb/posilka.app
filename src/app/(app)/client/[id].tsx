import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { SessionCard, WorkoutCard } from '@/components/Cards';
import { ProgressView } from '@/components/ProgressView';
import { Avatar, Button, Buttons, Card, Chips, Empty, ErrorBox, Field, Flash, Grid2, H1, H2, Loading, P, Screen, Stat } from '@/components/ui';
import { useMe } from '@/lib/auth';
import { getMeasurements, getPeople, getProfile, getSessions, getWorkouts, isPast, updateClientPlan, useLoad } from '@/lib/data';
import { fmtNum } from '@/lib/format';
import { useFlash } from '@/lib/flash';
import { errorText } from '@/lib/supabase';

type Tab = 'overview' | 'workouts' | 'progress' | 'sessions' | 'plan';

export default function ClientDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useMe();
  const flash = useFlash();
  const [tab, setTab] = useState<Tab>('overview');
  const [goal, setGoal] = useState<string | null>(null);
  const [plan, setPlan] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const { data, error, loading, reload } = useLoad(async () => {
    const [client, workouts, sessions, measurements, people] = await Promise.all([
      getProfile(id), getWorkouts([id]), getSessions(me), getMeasurements(id), getPeople(),
    ]);
    return { client, workouts, sessions, measurements, people };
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
      <Stack.Screen options={{ title: c.name }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 }}>
        <Avatar name={c.name} />
        <View style={{ flex: 1 }}><H1>{c.name}</H1></View>
      </View>
      <Chips<Tab>
        options={[
          { value: 'overview', label: 'Přehled' }, { value: 'workouts', label: 'Tréninky' },
          { value: 'progress', label: 'Pokrok' }, { value: 'sessions', label: 'Termíny' }, { value: 'plan', label: 'Plán' },
        ]}
        value={tab}
        onChange={setTab}
      />
      <Flash text={flash.msg?.text ?? null} kind={flash.msg?.kind} />

      {tab === 'overview' && <>
        <Card>
          <P muted small>Cíl</P>
          <P style={{ fontWeight: '700' }}>{c.goal || '–'}</P>
          <P muted small style={{ marginTop: 8 }}>Kontakt: {c.contact || '–'}</P>
        </Card>
        <Grid2>
          <Stat value={data.workouts.length} label="tréninků" />
          <Stat value={lastWeight ? fmtNum(Number(lastWeight.weight)) : '–'} label="poslední váha (kg)" />
        </Grid2>
        <H2>Další termín</H2>
        {next ? <SessionCard session={next} me={me} people={data.people} all={data.sessions} showWho={false} onChanged={onChanged} /> : <Empty>Nic naplánováno.</Empty>}
        {data.workouts[0] && <>
          <H2>Poslední trénink</H2>
          <WorkoutCard workout={data.workouts[0]} people={data.people} onDeleted={reload} />
        </>}
      </>}

      {tab === 'workouts' && <>
        <Buttons><Button kind="primary" title="+ Zapsat trénink" onPress={() => router.push({ pathname: '/workout-new', params: { client: c.id } })} /></Buttons>
        <View style={{ height: 12 }} />
        {data.workouts.map(w => <WorkoutCard key={w.id} workout={w} people={data.people} onDeleted={reload} />)}
        {data.workouts.length === 0 && <Empty>Zatím žádné tréninky.</Empty>}
      </>}

      {tab === 'progress' && <ProgressView clientId={c.id} me={me} />}

      {tab === 'sessions' && <>
        <Buttons><Button kind="primary" title="+ Navrhnout termín" onPress={() => router.push({ pathname: '/session-new', params: { client: c.id } })} /></Buttons>
        <View style={{ height: 12 }} />
        {[...mySessions].reverse().map(x => <SessionCard key={x.id} session={x} me={me} people={data.people} all={data.sessions} showWho={false} onChanged={onChanged} />)}
        {mySessions.length === 0 && <Empty>Žádné termíny.</Empty>}
      </>}

      {tab === 'plan' && (
        <Card>
          <Field label="Cíl klienta" value={goal ?? c.goal ?? ''} onChangeText={setGoal} />
          <Field label="Tréninkový plán a poznámky (klient je uvidí na svém přehledu)" value={plan ?? c.plan ?? ''} onChangeText={setPlan}
            multiline numberOfLines={8} />
          <Button kind="primary" title="Uložit plán" onPress={savePlan} loading={saving} block />
        </Card>
      )}
    </Screen>
  );
}
