import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Text, View } from 'react-native';
import { NextBadgeCard, useAchievements } from '@/components/Badges';
import { PendingPanel, SessionCard, WorkoutCard } from '@/components/Cards';
import { RequestsPanel } from '@/components/Trainers';
import { Button, Buttons, Card, Empty, ErrorBox, Flash, H2, Kicker, ListEnd, Loading, P, Screen, Stats } from '@/components/ui';
import { badgeStates, getProgress, nextBadge } from '@/lib/achievements';
import { useMe } from '@/lib/auth';
import { getClients, getMeasurements, getPeople, getProfile, getRequests, getSessions, getTrainer, getWorkouts, isPast, pendingFor, personalRecords, useLoad } from '@/lib/data';
import { dayLabel, dayName, dayOffset, fmtDate, fmtNum, localDay } from '@/lib/format';
import { useFlash } from '@/lib/flash';
import type { Profile, Session, Workout } from '@/lib/types';
import { colors, fonts } from '@/theme';

const two = (n: number) => String(n).padStart(2, '0');

function greeting() {
  const h = new Date().getHours();
  return h < 10 ? 'Dobré ráno' : h < 18 ? 'Dobrý den' : 'Dobrý večer';
}

/** Datum a pozdrav verzálkami (hlavička přehledu v návrhu C) */
function Hello({ me }: { me: Profile }) {
  const today = dayOffset(0);
  return (
    <View style={{ marginBottom: 18 }}>
      <Kicker>{dayName(today)} · {fmtDate(today)} · {me.name.split(' ')[0]}</Kicker>
      <Text style={{ fontFamily: fonts.display, fontSize: 48, lineHeight: 46, color: colors.ink, textTransform: 'uppercase', marginTop: 6 }}>
        {greeting()}
      </Text>
    </View>
  );
}

/** Nadcházející termíny po dnech: „Dnes“, „Zítra“, datum… */
function Upcoming({ sessions, me, people, all, onChanged, limit = 6 }: {
  sessions: Session[]; me: Profile; people: Record<string, Profile>; all?: Session[];
  onChanged: (t: string, k?: 'ok' | 'warn') => void; limit?: number;
}) {
  const list = sessions.slice(0, limit);
  const days: string[] = [];
  list.forEach(s => { const d = localDay(s.start_at); if (!days.includes(d)) days.push(d); });
  return <>
    {days.map(d => (
      <View key={d}>
        <H2>{dayLabel(d)}</H2>
        {list.filter(s => localDay(s.start_at) === d).map(s => (
          <SessionCard key={s.id} session={s} me={me} people={people} all={all} showDay={false} onChanged={onChanged} />
        ))}
        <ListEnd />
      </View>
    ))}
  </>;
}

const shortName = (name?: string) => {
  if (!name) return '–';
  const [first, last] = name.split(' ');
  return last ? `${first} ${last[0]}.` : first;
};

/** Nové rekordy zapsané v daném tréninku (cvik má rekord ze stejného dne) */
function newRecords(w: Workout, all: Workout[]) {
  const prs = personalRecords(all.filter(x => x.client_id === w.client_id));
  return w.exercises.filter(e => e.weight > 0 && prs[e.name]?.date === w.date && prs[e.name]?.weight === e.weight);
}

export default function Home() {
  const me = useMe();
  return me.role === 'trainer' ? <TrainerHome me={me} /> : <ClientHome me={me} />;
}

function TrainerHome({ me }: { me: Profile }) {
  const flash = useFlash();
  const { data, error, loading, reload } = useLoad(async () => {
    const [clients, sessions, people, requests, profile] = await Promise.all([
      getClients(me.id), getSessions(me), getPeople(), getRequests(), getProfile(me.id),
    ]);
    const workouts = clients.length ? await getWorkouts(clients.map(c => c.id)) : [];
    return { clients, sessions, people, workouts, requests, listed: !!profile?.listed };
  }, [me.id]);

  const onChanged = (t: string, k: 'ok' | 'warn' = 'ok') => { flash.show(t, k); reload(); };

  return (
    <Screen onRefresh={reload} refreshing={loading && !!data}>
      <Hello me={me} />
      <Flash text={flash.msg?.text ?? null} kind={flash.msg?.kind} />
      {error ? <ErrorBox error={error} onRetry={reload} /> : null}
      {!data ? (loading ? <Loading /> : null) : (() => {
        const upcoming = data.sessions.filter(s => s.status === 'confirmed' && !isPast(s));
        const pending = pendingFor(me.id, data.sessions);
        const weekAgo = dayOffset(-7);
        const recent = data.workouts.filter(w => w.date >= weekAgo);
        return <>
          <Stats items={[
            { value: two(data.clients.length), label: 'Klientů' },
            { value: two(upcoming.length), label: 'Termínů' },
            { value: two(recent.length), label: 'Tréninků / 7 d' },
          ]} />

          <View style={{ height: 12 }} />
          <RequestsPanel requests={data.requests} onChanged={onChanged} />

          {!data.listed && (
            <Card panel>
              <Text style={{ fontFamily: fonts.display, fontSize: 20, textTransform: 'uppercase', color: colors.ink }}>Ať tě klienti najdou</Text>
              <P small style={{ marginTop: 4 }}>Vyplň veřejný profil – město, zaměření, cenu – a zobraz se v seznamu trenérů.</P>
              <Buttons><Button kind="primary" title="Vyplnit profil" onPress={() => router.push('/profile-edit')} /></Buttons>
            </Card>
          )}

          {data.clients.length === 0 && (
            <Card panel style={{ marginTop: 12 }}>
              <Text style={{ fontFamily: fonts.display, fontSize: 20, textTransform: 'uppercase', color: colors.ink }}>Tvůj kód trenéra</Text>
              <Text style={{ fontFamily: fonts.display, fontSize: 44, letterSpacing: 6, color: colors.ink, marginVertical: 4 }}>{me.trainer_code}</Text>
              <P small>Ukaž klientovi QR kód v Profilu – naskenuje ho v Posilce a je připojený.</P>
            </Card>
          )}

          <View style={{ height: 12 }} />
          <PendingPanel sessions={pending} me={me} people={data.people} all={data.sessions} onChanged={onChanged} />

          <Upcoming sessions={upcoming} me={me} people={data.people} all={data.sessions} onChanged={onChanged} />
          {upcoming.length === 0 && <><H2>Nejbližší tréninky</H2><Empty>Žádné potvrzené termíny.</Empty></>}
          {data.clients.length > 0 && (
            <Buttons><Button kind="primary" title="+ Navrhnout termín" onPress={() => router.push('/session-new')} /></Buttons>
          )}

          <Kicker style={{ marginTop: 26, marginBottom: 6 }}>Aktivita klientů</Kicker>
          {recent.slice(0, 8).map(w => {
            const prs = newRecords(w, data.workouts);
            return (
              <P key={w.id} style={{ fontSize: 15, marginBottom: 6 }}>
                <Text style={{ fontFamily: fonts.bodySemi }}>{shortName(data.people[w.client_id]?.name)}</Text>
                {` · ${w.title || 'trénink'} · ${dayLabel(w.date).toLowerCase()}`}
                {prs.length > 0 && <>
                  {' · nový rekord '}
                  <Text style={{ fontFamily: fonts.bodySemi }}>{prs.map(e => `${e.name} ${fmtNum(e.weight)} kg`).join(', ')}</Text>
                </>}
              </P>
            );
          })}
          {recent.length === 0 && <P muted small>Tento týden zatím nikdo nic nezapsal.</P>}
        </>;
      })()}
    </Screen>
  );
}

function ClientHome({ me }: { me: Profile }) {
  const flash = useFlash();
  const { check } = useAchievements();
  useFocusEffect(useCallback(() => { check(); }, [check]));
  const { data, error, loading, reload } = useLoad(async () => {
    const [profile, sessions, people, workouts, measurements, requests, progress] = await Promise.all([
      getProfile(me.id), getSessions(me), getPeople(), getWorkouts([me.id]), getMeasurements(me.id), getRequests(),
      getProgress(me.id).catch(() => null), // odznaky nesmí zablokovat přehled
    ]);
    const pendingReq = requests.find(r => r.status === 'pending');
    const pendingTrainer = pendingReq ? await getTrainer(pendingReq.trainer_id) : null;
    const badge = progress ? nextBadge(badgeStates(progress)) : null;
    return { profile: profile ?? me, sessions, people, workouts, measurements, pendingTrainer, badge };
  }, [me.id]);

  const onChanged = (t: string, k: 'ok' | 'warn' = 'ok') => { flash.show(t, k); reload(); };

  return (
    <Screen onRefresh={reload} refreshing={loading && !!data}>
      <Hello me={me} />
      <Flash text={flash.msg?.text ?? null} kind={flash.msg?.kind} />
      {error ? <ErrorBox error={error} onRetry={reload} /> : null}
      {!data ? (loading ? <Loading /> : null) : (() => {
        const p = data.profile;
        const upcoming = data.sessions.filter(s => s.status === 'confirmed' && !isPast(s));
        const pending = pendingFor(me.id, data.sessions);
        const trainer = p.trainer_id ? data.people[p.trainer_id] : null;
        const lastWeight = data.measurements[data.measurements.length - 1];
        return <>
          <Stats items={[
            { value: two(data.workouts.length), label: 'Tréninků' },
            { value: two(Object.keys(personalRecords(data.workouts)).length), label: 'Rekordů' },
            { value: lastWeight ? fmtNum(Number(lastWeight.weight)) : '–', label: 'Váha kg' },
          ]} />

          {p.goal ? <>
            <Kicker style={{ marginTop: 16 }}>Tvůj cíl</Kicker>
            <Text style={{ fontFamily: fonts.display, fontSize: 24, lineHeight: 26, textTransform: 'uppercase', color: colors.ink, marginTop: 2 }}>{p.goal}</Text>
          </> : null}

          {data.pendingTrainer && (
            <Card panel style={{ marginTop: 14 }} onPress={() => router.push({ pathname: '/trainer/[id]', params: { id: data.pendingTrainer!.id } })}>
              <Text style={{ fontFamily: fonts.display, fontSize: 20, textTransform: 'uppercase', color: colors.ink }}>Žádost čeká na schválení</Text>
              <P small style={{ marginTop: 4 }}>Trenér {data.pendingTrainer.name} tvou žádost o trénink ještě neschválil.</P>
            </Card>
          )}
          {!p.trainer_id && !data.pendingTrainer && (
            <Card panel style={{ marginTop: 14 }}>
              <Text style={{ fontFamily: fonts.display, fontSize: 20, textTransform: 'uppercase', color: colors.ink }}>Ještě nemáš trenéra</Text>
              <P small style={{ marginTop: 4 }}>Najdi si ho v seznamu trenérů, nebo naskenuj QR kód, který ti ukáže.</P>
              <Buttons>
                <Button kind="primary" title="Najít trenéra" onPress={() => router.push('/trainers')} />
                <Button title="Naskenovat QR" onPress={() => router.push('/scan')} />
              </Buttons>
            </Card>
          )}

          <View style={{ height: 12 }} />
          <PendingPanel sessions={pending} me={me} people={data.people} onChanged={onChanged} />

          <Upcoming sessions={upcoming} me={me} people={data.people} onChanged={onChanged} limit={3} />
          {upcoming.length === 0 && <><H2>Příští trénink</H2><Empty>Zatím nemáš potvrzený termín.</Empty></>}
          <Buttons>
            {p.trainer_id && <Button kind="primary" title="+ Požádat o termín" onPress={() => router.push('/session-new')} />}
            <Button title="+ Zapsat trénink" onPress={() => router.push('/workout-new')} />
          </Buttons>

          {data.badge && <>
            <H2>Odznaky</H2>
            <NextBadgeCard state={data.badge} onPress={() => router.push('/badges')} />
            <ListEnd />
          </>}

          {p.plan ? <>
            <H2>Plán od trenéra</H2>
            <Card><P>{p.plan}</P>{trainer && <P muted small style={{ marginTop: 6 }}>{trainer.name}</P>}</Card>
            <ListEnd />
          </> : null}

          {data.workouts[0] && <>
            <H2>Poslední trénink</H2>
            <WorkoutCard workout={data.workouts[0]} people={data.people} onDeleted={reload} />
            <ListEnd />
          </>}
        </>;
      })()}
    </Screen>
  );
}
