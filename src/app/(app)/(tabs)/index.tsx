import { router } from 'expo-router';
import { SessionCard, WorkoutCard } from '@/components/Cards';
import { Button, Buttons, Card, Empty, ErrorBox, Flash, Grid2, H1, H2, Loading, P, Screen, Stat } from '@/components/ui';
import { useMe } from '@/lib/auth';
import { getClients, getPeople, getProfile, getSessions, getWorkouts, isPast, pendingFor, personalRecords, useLoad } from '@/lib/data';
import { dayOffset } from '@/lib/format';
import { useFlash } from '@/lib/flash';
import type { Profile } from '@/lib/types';

export default function Home() {
  const me = useMe();
  return me.role === 'trainer' ? <TrainerHome me={me} /> : <ClientHome me={me} />;
}

function TrainerHome({ me }: { me: Profile }) {
  const flash = useFlash();
  const { data, error, loading, reload } = useLoad(async () => {
    const [clients, sessions, people] = await Promise.all([getClients(me.id), getSessions(me), getPeople()]);
    const recent = clients.length ? await getWorkouts(clients.map(c => c.id), dayOffset(-7)) : [];
    return { clients, sessions, people, recent };
  }, [me.id]);

  const onChanged = (t: string, k: 'ok' | 'warn' = 'ok') => { flash.show(t, k); reload(); };

  return (
    <Screen onRefresh={reload} refreshing={loading && !!data}>
      <H1>Ahoj, {me.name.split(' ')[0]} 👋</H1>
      <Flash text={flash.msg?.text ?? null} kind={flash.msg?.kind} />
      {error ? <ErrorBox error={error} onRetry={reload} /> : null}
      {!data ? (loading ? <Loading /> : null) : (() => {
        const upcoming = data.sessions.filter(s => s.status === 'confirmed' && !isPast(s));
        const pending = pendingFor(me.id, data.sessions);
        return <>
          <Grid2>
            <Stat value={data.clients.length} label="klientů" />
            <Stat value={upcoming.length} label="potvrzených termínů" />
          </Grid2>
          {data.clients.length === 0 && (
            <Card>
              <P>Zatím nemáš žádné klienty. Pošli jim svůj kód trenéra:</P>
              <P style={{ fontSize: 28, fontWeight: '900', letterSpacing: 4, marginVertical: 8 }}>{me.trainer_code}</P>
              <P muted small>Klient si stáhne Posilku, založí účet a při registraci zadá tento kód.</P>
            </Card>
          )}
          {pending.length > 0 && <>
            <H2>Čeká na tebe ({pending.length})</H2>
            {pending.map(s => <SessionCard key={s.id} session={s} me={me} people={data.people} all={data.sessions} onChanged={onChanged} />)}
          </>}
          <H2>Nejbližší tréninky</H2>
          {upcoming.slice(0, 3).map(s => <SessionCard key={s.id} session={s} me={me} people={data.people} all={data.sessions} onChanged={onChanged} />)}
          {upcoming.length === 0 && <Empty>Žádné potvrzené termíny.</Empty>}
          {data.clients.length > 0 && (
            <Buttons><Button kind="primary" title="+ Navrhnout termín" onPress={() => router.push('/session-new')} /></Buttons>
          )}
          <H2>Za posledních 7 dní</H2>
          {data.recent.map(w => <WorkoutCard key={w.id} workout={w} people={data.people} showClient onDeleted={reload} />)}
          {data.recent.length === 0 && <Empty>Tento týden zatím žádné zapsané tréninky.</Empty>}
        </>;
      })()}
    </Screen>
  );
}

function ClientHome({ me }: { me: Profile }) {
  const flash = useFlash();
  const { data, error, loading, reload } = useLoad(async () => {
    const [profile, sessions, people, workouts] = await Promise.all([
      getProfile(me.id), getSessions(me), getPeople(), getWorkouts([me.id]),
    ]);
    return { profile: profile ?? me, sessions, people, workouts };
  }, [me.id]);

  const onChanged = (t: string, k: 'ok' | 'warn' = 'ok') => { flash.show(t, k); reload(); };

  return (
    <Screen onRefresh={reload} refreshing={loading && !!data}>
      <H1>Ahoj, {me.name.split(' ')[0]} 💪</H1>
      <Flash text={flash.msg?.text ?? null} kind={flash.msg?.kind} />
      {error ? <ErrorBox error={error} onRetry={reload} /> : null}
      {!data ? (loading ? <Loading /> : null) : (() => {
        const p = data.profile;
        const next = data.sessions.find(s => s.status === 'confirmed' && !isPast(s));
        const pending = pendingFor(me.id, data.sessions);
        const trainer = p.trainer_id ? data.people[p.trainer_id] : null;
        return <>
          {!p.trainer_id && (
            <Card>
              <P>Zatím nejsi připojený/á k trenérovi.</P>
              <Buttons><Button kind="primary" title="Zadat kód trenéra" onPress={() => router.push('/settings')} /></Buttons>
            </Card>
          )}
          {p.goal ? <Card><P muted small>Tvůj cíl</P><P style={{ fontWeight: '700' }}>{p.goal}</P></Card> : null}
          {pending.length > 0 && <>
            <H2>Návrhy termínů</H2>
            {pending.map(s => <SessionCard key={s.id} session={s} me={me} people={data.people} onChanged={onChanged} />)}
          </>}
          <H2>Příští trénink</H2>
          {next ? <SessionCard session={next} me={me} people={data.people} onChanged={onChanged} /> : <Empty>Zatím nemáš potvrzený termín.</Empty>}
          <Buttons>
            {p.trainer_id && <Button kind="primary" title="+ Požádat o termín" onPress={() => router.push('/session-new')} />}
            <Button title="+ Zapsat trénink" onPress={() => router.push('/workout-new')} />
          </Buttons>
          {p.plan ? <>
            <H2>Plán od trenéra</H2>
            <Card><P>{p.plan}</P>{trainer && <P muted small style={{ marginTop: 6 }}>{trainer.name}</P>}</Card>
          </> : null}
          <H2>Rychlý přehled</H2>
          <Grid2>
            <Stat value={data.workouts.length} label="zapsaných tréninků" />
            <Stat value={Object.keys(personalRecords(data.workouts)).length} label="cviků s rekordem" />
          </Grid2>
          {data.workouts[0] && <>
            <H2>Poslední trénink</H2>
            <WorkoutCard workout={data.workouts[0]} people={data.people} onDeleted={reload} />
          </>}
        </>;
      })()}
    </Screen>
  );
}
