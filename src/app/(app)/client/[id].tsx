import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { BadgeIcon } from '@/components/Badges';
import { KudosForm, LevelBlock } from '@/components/Gamification';
import { ActivitySummary } from '@/components/Watch';
import { getActivity } from '@/lib/activity';
import { SessionCard, WorkoutCard } from '@/components/Cards';
import { CommentLink, PackagesTab, SendTemplateRow } from '@/components/Coach';
import { ClientProgramsSection } from '@/components/Programs';
import { DaySwitcher, NutritionDay } from '@/components/Nutrition';
import { ProgressView } from '@/components/ProgressView';
import { Avatar, Button, Buttons, Empty, ErrorBox, Field, Flash, H1, H2, Kicker, ListEnd, Loading, P, Row, Screen, Stats, Tabs } from '@/components/ui';
import { getProgress, isSpecial, specialTier, tierStyle, tierTitle, type AnyKey, type Progress } from '@/lib/achievements';
import { markGoalDone } from '@/lib/challenges';
import { useMe } from '@/lib/auth';
import { getMeasurements, getPeople, getProfile, getSessions, getWorkouts, isPast, updateClientPlan, useLoad } from '@/lib/data';
import { dayOffset, fmtNum } from '@/lib/format';
import { useFlash } from '@/lib/flash';
import { errorText } from '@/lib/supabase';
import { tx } from '@/lib/i18n';

type Tab = 'overview' | 'workouts' | 'progress' | 'food' | 'sessions' | 'packages' | 'plan';

export default function ClientDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useMe();
  const flash = useFlash();
  const [tab, setTab] = useState<Tab>('overview');
  const [foodDate, setFoodDate] = useState(dayOffset(0));
  const [goal, setGoal] = useState<string | null>(null);
  const [plan, setPlan] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [kudos, setKudos] = useState(false);
  const [goalConfirm, setGoalConfirm] = useState(false);
  const [goalBusy, setGoalBusy] = useState(false);

  const { data, error, loading, reload } = useLoad(async () => {
    const [client, workouts, sessions, measurements, people, progress] = await Promise.all([
      getProfile(id), getWorkouts([id]), getSessions(me), getMeasurements(id), getPeople(),
      getProgress(id).catch(() => null),
    ]);
    const activity = await getActivity(id, 14).catch(() => []);
    return { client, workouts, sessions, measurements, people, progress, activity };
  }, [id, me.id]);

  const onChanged = (t: string, k: 'ok' | 'warn' = 'ok') => { flash.show(t, k); reload(); };

  if (error) return <Screen edges={[]}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!data) return <Screen edges={[]}>{loading ? <Loading /> : null}</Screen>;
  const c = data.client;
  if (!c || c.trainer_id !== me.id) return <Screen edges={[]}><Empty>{tx('Klient nenalezen.')}</Empty></Screen>;

  const mySessions = data.sessions.filter(x => x.client_id === c.id);
  const next = mySessions.find(x => x.status === 'confirmed' && !isPast(x));
  const lastWeight = data.measurements[data.measurements.length - 1];

  async function goalDone() {
    if (!goalConfirm) { setGoalConfirm(true); return; }
    setGoalBusy(true);
    try {
      await markGoalDone(c!.id);
      flash.show(tx('Cíl „{goal}“ splněn ✓ Klient dostane odznak. Nový cíl zapiš v Plánu.', { goal: c!.goal }));
      setGoalConfirm(false); reload();
    } catch (e) { flash.show(errorText(e), 'bad'); }
    finally { setGoalBusy(false); }
  }

  async function savePlan() {
    setSaving(true);
    try {
      await updateClientPlan(c!.id, goal ?? c!.goal ?? '', plan ?? c!.plan ?? '');
      flash.show(tx('Plán uložen.')); setGoal(null); setPlan(null); reload();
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
          { value: 'overview', label: tx('Přehled') }, { value: 'workouts', label: tx('Tréninky') },
          { value: 'progress', label: tx('Pokrok') }, { value: 'food', label: tx('Jídlo') }, { value: 'sessions', label: tx('Termíny') },
          { value: 'packages', label: tx('Balíčky') }, { value: 'plan', label: tx('Plán') },
        ]}
        value={tab}
        onChange={setTab}
      />
      <Flash text={flash.msg?.text ?? null} kind={flash.msg?.kind} />

      {tab === 'overview' && <>
        <Stats items={[
          { value: String(data.workouts.length).padStart(2, '0'), label: tx('Tréninků') },
          { value: lastWeight ? fmtNum(Number(lastWeight.weight)) : '–', label: tx('Váha kg') },
        ]} />
        {data.progress && <LevelBlock xp={data.progress.xp} compact />}
        <Kicker style={{ marginTop: 16 }}>{tx('Cíl')}</Kicker>
        <P bold style={{ fontSize: 18 }}>{c.goal || '–'}</P>
        <Buttons>
          {c.goal && !data.progress?.earned.some(e => e.key === 'goal_done' && e.label === c.goal?.trim())
            ? <Button small kind={goalConfirm ? 'primary' : 'default'} title={goalConfirm ? tx('Opravdu splněn?') : tx('Cíl splněn')}
                onPress={goalDone} loading={goalBusy} /> : null}
          <Button small title={tx('Pochválit')} onPress={() => setKudos(k => !k)} />
        </Buttons>
        {kudos && <KudosForm clientId={c.id} onCancel={() => setKudos(false)}
          onSent={() => { setKudos(false); flash.show(tx('Pochvala odeslána ✓ Klient ji uvidí při dalším otevření aplikace.')); reload(); }} />}
        <P muted small style={{ marginTop: 6 }}>Kontakt: {c.contact || '–'}</P>
        <H2>{tx('Z hodinek')}</H2>
        {data.activity.length
          ? <ActivitySummary list={data.activity} onPress={() => router.push({ pathname: '/activity', params: { client: c.id } })} />
          : <P small muted>{tx('Klient zatím nepropojil hodinky (Profil → Hodinky v jeho aplikaci).')}</P>}
        <H2>{tx('Odznaky')}</H2>
        <ClientBadges progress={data.progress} onAll={() => router.push({ pathname: '/badges', params: { client: c.id } })} />
        <H2>{tx('Další termín')}</H2>
        {next ? <><SessionCard session={next} me={me} people={data.people} all={data.sessions} showWho={false} onChanged={onChanged} /><ListEnd /></> : <Empty>{tx('Nic naplánováno.')}</Empty>}
        {data.workouts[0] && <>
          <H2>{tx('Poslední trénink')}</H2>
          <WorkoutCard workout={data.workouts[0]} people={data.people} onDeleted={reload} />
          <ListEnd />
        </>}
      </>}

      {tab === 'workouts' && <>
        <Buttons><Button kind="primary" title={tx('+ Zapsat trénink')} onPress={() => router.push({ pathname: '/workout-new', params: { client: c.id } })} /></Buttons>
        <ClientProgramsSection clientId={c.id} />
        <SendTemplateRow clientId={c.id} />
        <View style={{ height: 12 }} />
        {data.workouts.map(w => <View key={w.id}><WorkoutCard workout={w} people={data.people} onDeleted={reload} /><CommentLink workoutId={w.id} /></View>)}
        {data.workouts.length > 0 ? <ListEnd /> : <Empty>{tx('Zatím žádné tréninky.')}</Empty>}
      </>}

      {tab === 'progress' && <ProgressView clientId={c.id} me={me} />}
      {tab === 'packages' && <PackagesTab clientId={c.id} />}

      {tab === 'food' && <>
        <DaySwitcher date={foodDate} onChange={setFoodDate} />
        <NutritionDay key={foodDate} clientId={c.id} me={me} date={foodDate} editable={false}
          onGoals={() => router.push({ pathname: '/nutrition-goals', params: { client: c.id } })} />
      </>}

      {tab === 'sessions' && <>
        <Buttons><Button kind="primary" title={tx('+ Navrhnout termín')} onPress={() => router.push({ pathname: '/session-new', params: { client: c.id } })} /></Buttons>
        <View style={{ height: 12 }} />
        {[...mySessions].reverse().map(x => <SessionCard key={x.id} session={x} me={me} people={data.people} all={data.sessions} showWho={false} onChanged={onChanged} />)}
        {mySessions.length > 0 ? <ListEnd /> : <Empty>{tx('Žádné termíny.')}</Empty>}
      </>}

      {tab === 'plan' && (
        <View>
          <Field label={tx('Cíl klienta')} value={goal ?? c.goal ?? ''} onChangeText={setGoal} />
          <Field label={tx('Tréninkový plán a poznámky (klient je uvidí na svém přehledu)')} value={plan ?? c.plan ?? ''} onChangeText={setPlan}
            multiline numberOfLines={8} />
          <Button kind="primary" title={tx('Uložit plán')} onPress={savePlan} loading={saving} block />
        </View>
      )}
    </Screen>
  );
}

/** Nejvyšší získané úrovně klienta a zvláštní odznaky (pochvaly, cíle, výzvy), nejnovější první */
function ClientBadges({ progress, onAll }: { progress: Progress | null; onAll: () => void }) {
  if (!progress) return <P muted small>{tx('Odznaky se nepodařilo načíst.')}</P>;
  const items: { id: string; key: AnyKey; tier: number; title: string; at: string }[] = [];
  const seen = new Set<string>();
  for (const e of [...progress.earned].sort((a, b) => b.earned_at.localeCompare(a.earned_at))) {
    if (isSpecial(e.key)) {
      items.push({ id: e.id, key: e.key, tier: e.tier, title: tierTitle(e.key, e.tier, [], e.label), at: e.earned_at });
    } else if (!seen.has(e.key)) {
      seen.add(e.key);
      const th = progress.tiers[e.key] ?? [];
      const top = Math.max(...progress.earned.filter(x => x.key === e.key).map(x => x.tier));
      items.push({ id: e.id, key: e.key, tier: top, title: tierTitle(e.key, top, th), at: e.earned_at });
    }
  }
  const styleOf = (k: AnyKey, tier: number) => (isSpecial(k) ? specialTier(k) : tierStyle(tier, (progress.tiers[k] ?? []).length));
  return <>
    {items.length === 0 ? <Empty>{tx('Zatím žádný odznak.')}</Empty> : items.slice(0, 6).map(it => (
      <Row key={it.id} style={{ gap: 10, paddingVertical: 6 }}>
        <BadgeIcon badgeKey={it.key} tier={styleOf(it.key, it.tier)} size={36} />
        <P style={{ flex: 1 }}>{it.title}</P>
      </Row>
    ))}
    <Buttons><Button title={tx('Všechny odznaky ({length})', { length: items.length })} onPress={onAll} /></Buttons>
  </>;
}
