import { GymHome } from '@/components/GymMode';
import { useAdmin } from '@/lib/admin';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { AvatarStrip } from '@/components/AvatarStrip';
import { SkillStrip } from '@/components/Skills';
import { StageUp } from '@/components/StageUp';
import { NextBadgeCard, useAchievements } from '@/components/Badges';
import { PendingPanel, SessionCard, WorkoutRow } from '@/components/Cards';
import { GymHomeRows } from '@/components/Clubs';
import { AttentionSection, CoachTemplateRow, CoachUnseenRow, MyPackageRow } from '@/components/Coach';
import { Shortcuts, TodayCard } from '@/components/Home';
import { ProgramHomeRow } from '@/components/Programs';
import { HomeRow } from '@/components/HomeRow';
import { ClientChallengeCard, LevelBlock } from '@/components/Gamification';
import { NotifyPrompt } from '@/components/Notifications';
import { ActivitySummary, ConnectWatchCard } from '@/components/Watch';
import { getActivity } from '@/lib/activity';
import { syncActivity } from '@/lib/health';
import { scheduleStreakReminder } from '@/lib/notifications';
import { prefOn } from '@/lib/notifications.types';
import { RequestsPanel } from '@/components/Trainers';
import { Button, Buttons, Card, Empty, ErrorBox, Flash, H2, Kicker, ListEnd, Loading, P, Screen, Stats } from '@/components/ui';
import { type AchKey, achName, badgeStates, getProgress, getTiers, isSpecial, nextBadge, tierTitle, TRAINER_KEYS } from '@/lib/achievements';
import { clientChallenges, joinChallenge, leaveChallenge, recentBadges } from '@/lib/challenges';
import { errorText } from '@/lib/supabase';
import { useMe } from '@/lib/auth';
import { getClients, getPeople, getProfile, getRequests, getSessions, getTrainer, getWorkouts, homeSummary, isPast, pendingFor, personalRecords, useLoad } from '@/lib/data';
import { dayLabel, dayName, dayOffset, fmtDate, fmtNum, localDay } from '@/lib/format';
import { weekStart } from '@/lib/planLogic';
import { dataVersion } from '@/lib/dataVersion';
import { useFlash } from '@/lib/flash';
import type { Profile, Session, TrainerRequest, Workout } from '@/lib/types';
import { box, colors, fonts, radius } from '@/theme';
import { tx, u } from '@/lib/i18n';
import { useModules } from '@/lib/modules';
import { QuestsCard, RecapRow } from '@/components/Quests';
import { getQuests, getRecap } from '@/lib/quests';
import { ShareSuggestionCard } from '@/components/Feed';
import { SeasonHomeCards } from '@/components/Seasons';
import { FriendRequestsRow, FriendsCard } from '@/components/Social';
import { friendsActivity, myFriends } from '@/lib/social';

const two = (n: number) => String(n).padStart(2, '0');

function greeting() {
  const h = new Date().getHours();
  return h < 10 ? tx('Dobré ráno') : h < 18 ? tx('Dobrý den') : tx('Dobrý večer');
}

/** Datum a pozdrav verzálkami (hlavička přehledu v návrhu C); pod tím cíl ze začátku, ať je pořád na očích */
function Hello({ me, goal }: { me: Profile; goal?: string | null }) {
  const today = dayOffset(0);
  return (
    <View style={{ marginBottom: 14 }}>
      <Kicker>{dayName(today)} · {fmtDate(today)} · {me.name.split(' ')[0]}</Kicker>
      <Text style={{ fontFamily: fonts.display, fontSize: 36, lineHeight: 40, color: colors.ink, textTransform: 'uppercase', marginTop: 2 }}>
        {greeting()}
      </Text>
      {goal ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}>
          <Ionicons name="flag" size={14} color={colors.accentInk} />
          <Text numberOfLines={1} style={{ flex: 1, fontFamily: fonts.bodySemi, fontSize: 14, color: colors.ink }}>{tx('Cíl: {goal}', { goal })}</Text>
        </View>
      ) : null}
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
  const { mode } = useAdmin();
  if (mode === 'gym') return <GymHome />;
  return me.role === 'trainer' ? <TrainerHome me={me} /> : <ClientHome me={me} />;
}

function TrainerHome({ me }: { me: Profile }) {
  const flash = useFlash();
  const { check } = useAchievements();
  useFocusEffect(useCallback(() => { check(); }, [check]));
  const { data, error, loading, reload } = useLoad(async () => {
    const [clients, sessions, people, requests, profile, badges, tiers, progress] = await Promise.all([
      getClients(me.id), getSessions(me), getPeople(), getRequests(), getProfile(me.id),
      recentBadges(new Date(Date.now() - 7 * 86400000).toISOString()).catch(() => []), getTiers().catch((): Partial<Record<AchKey, number[]>> => ({})),
      getProgress(me.id).catch(() => null),
    ]);
    const workouts = clients.length ? await getWorkouts(clients.map(c => c.id)) : [];
    // pochvaly posílá trenér sám – v aktivitě je neukazujeme
    return {
      clients, sessions, people, workouts, requests, listed: !!profile?.listed, tiers, maxClients: profile?.max_clients ?? null,
      // aktivita klientů: bez pochval (posílá je trenér sám) a bez vlastních trenérských odznaků
      badges: badges.filter(b => b.key !== 'kudos' && b.client_id !== me.id),
      nextBadge: progress ? nextBadge(badgeStates(progress, TRAINER_KEYS)) : null,
    };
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
            { value: two(data.clients.length), label: tx('Klientů') },
            { value: two(upcoming.length), label: tx('Termínů') },
            { value: two(recent.length), label: tx('Tréninků / 7 d') },
          ]} />

          <NotifyPrompt role="trainer" />
          <AttentionSection />
          <View style={{ height: 12 }} />
          {data.maxClients != null && data.clients.length >= data.maxClients && (
            <Card panel style={{ marginTop: 12 }}>
              <Text style={{ fontFamily: fonts.displayBold, fontSize: 20, color: colors.ink }}>{tx('Plná kapacita · {n} / {max}', { n: data.clients.length, max: data.maxClients })}
              </Text>
              <P small style={{ marginTop: 4 }}>
                {data.requests.some(r => r.status === 'pending')
                  ? tx('Čekající žádost teď nepřijmeš. Zvyš kapacitu, nebo žádost odmítni.')
                  : tx('V seznamu trenérů jsi jako „Plno“ a nové žádosti nepřijdou.')}
              </P>
              <Buttons><Button kind="primary" title={tx('Upravit kapacitu')} onPress={() => router.push('/profile-edit')} /></Buttons>
            </Card>
          )}
          <RequestsPanel requests={data.requests} onChanged={onChanged} />

          {!data.listed && (
            <Card panel>
              <Text style={{ fontFamily: fonts.displayBold, fontSize: 20, color: colors.ink }}>{tx('Ať tě klienti najdou')}</Text>
              <P small style={{ marginTop: 4 }}>{tx('Vyplň veřejný profil – město, zaměření, cenu – a zobraz se v seznamu trenérů.')}</P>
              <Buttons><Button kind="primary" title={tx('Vyplnit profil')} onPress={() => router.push('/profile-edit')} /></Buttons>
            </Card>
          )}

          {data.clients.length === 0 && (
            <Card panel style={{ marginTop: 12 }}>
              <Text style={{ fontFamily: fonts.displayBold, fontSize: 20, color: colors.ink }}>{tx('Tvůj kód trenéra')}</Text>
              <Text style={{ fontFamily: fonts.display, fontSize: 44, letterSpacing: 6, color: colors.ink, marginVertical: 4 }}>{me.trainer_code}</Text>
              <P small>{tx('Ukaž klientovi QR kód v Profilu – naskenuje ho v Posilce a je připojený.')}</P>
            </Card>
          )}

          <View style={{ height: 12 }} />
          <PendingPanel sessions={pending} me={me} people={data.people} all={data.sessions} onChanged={onChanged} />

          <Upcoming sessions={upcoming} me={me} people={data.people} all={data.sessions} onChanged={onChanged} />
          {upcoming.length === 0 && <>{data.nextBadge && <>
            <H2>{tx('Odznaky')}</H2>
            <NextBadgeCard state={data.nextBadge} onPress={() => router.push('/badges')} />
            <ListEnd />
          </>}

          <H2>{tx('Nejbližší tréninky')}</H2><Empty>{tx('Žádné potvrzené termíny.')}</Empty></>}
          {data.clients.length > 0 && (
            <Buttons><Button kind="primary" title={tx('+ Navrhnout termín')} onPress={() => router.push('/session-new')} /></Buttons>
          )}

          <Kicker style={{ marginTop: 26, marginBottom: 6 }}>{tx('Aktivita klientů')}</Kicker>
          {recent.slice(0, 8).map(w => {
            const prs = newRecords(w, data.workouts);
            return (
              <P key={w.id} style={{ fontSize: 15, marginBottom: 6 }}>
                <Text style={{ fontFamily: fonts.bodySemi }}>{shortName(data.people[w.client_id]?.name)}</Text>
                {` · ${w.title || tx('trénink')} · ${dayLabel(w.date).toLowerCase()}`}
                {prs.length > 0 && <>
                  {tx(' · nový rekord ')}
                  <Text style={{ fontFamily: fonts.bodySemi }}>{prs.map(e => `${e.name} ${fmtNum(e.weight)} ${u('kg')}`).join(', ')}</Text>
                </>}
              </P>
            );
          })}
          {recent.length === 0 && <P muted small>{tx('Tento týden zatím nikdo nic nezapsal.')}</P>}
          {data.badges.slice(0, 8).map(b => (
            <P key={b.id} style={{ fontSize: 15, marginBottom: 6 }}>
              <Text style={{ fontFamily: fonts.bodySemi }}>{shortName(data.people[b.client_id]?.name)}</Text>
              {' · '}{isSpecial(b.key) ? achName(b.key).toLowerCase() : tx('odznak')}{' '}
              <Text style={{ fontFamily: fonts.bodySemi }}>
                {isSpecial(b.key) ? (b.label ?? '') : tierTitle(b.key, b.tier, data.tiers[b.key] ?? [])}
              </Text>
            </P>
          ))}
        </>;
      })()}
    </Screen>
  );
}

/** Velké tlačítko akce na Přehledu: ikona nad krátkým slovem */
function QuickAction({ icon, label, onPress, primary }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; primary?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => [{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: 12, borderRadius: radius.md, borderWidth: 1 },
        primary ? { backgroundColor: colors.accent, borderColor: colors.accent } : { backgroundColor: colors.surface, borderColor: colors.line },
        pressed && { opacity: 0.75 }]}>
      <Ionicons name={icon} size={24} color={primary ? colors.onAccent : colors.ink} />
      <Text style={{ fontFamily: fonts.bodySemi, fontSize: 14, color: primary ? colors.onAccent : colors.ink }}>{label}</Text>
    </Pressable>
  );
}

/** Chod podle denní doby (Přehled → Jídlo): do 10 snídaně, do 15 oběd, do 17 svačina, pak večeře */
function mealByTime() {
  const h = new Date().getHours();
  return h < 10 ? 'snidane' : h < 15 ? 'obed' : h < 17 ? 'svacina' : 'vecere';
}

/** Pondělí tohoto týdne (místní čas) */
const mondayIso = () => weekStart(dayOffset(0));

function ClientHome({ me }: { me: Profile }) {
  const flash = useFlash();
  const { on } = useModules();
  const { check } = useAchievements();
  // přepočet odznaků při návratu na Přehled jen po změně dat nebo po minutě (po uložení se volá i přímo)
  const checked = useRef<{ at: number; version: number } | null>(null);
  useFocusEffect(useCallback(() => {
    const c = checked.current, now = Date.now();
    if (c && c.version === dataVersion() && now - c.at < 60_000) return;
    checked.current = { at: now, version: dataVersion() };
    check();
  }, [check]));
  const { data, error, loading, reload } = useLoad(async () => {
    // trenérská data (termíny, žádosti, jména trenérů) jen se zapnutým modulem; jinak stačí vlastní profil z přihlášení
    const trainers = on.trainers;
    const [profile, sessions, people, summary, requests, progress, activity] = await Promise.all([
      trainers ? getProfile(me.id) : Promise.resolve(me),
      trainers ? getSessions(me) : Promise.resolve([] as Session[]),
      trainers ? getPeople() : Promise.resolve({ [me.id]: me } as Record<string, Profile>),
      homeSummary(mondayIso(), dayOffset(0)),
      trainers ? getRequests() : Promise.resolve([] as TrainerRequest[]),
      on.gamification ? getProgress(me.id).catch(() => null) : Promise.resolve(null), // odznaky nesmí zablokovat přehled
      // hodinky: synchronizace nejvýš jednou za 15 minut, chyba nevadí
      syncActivity(me.id).catch(() => null).then(() => getActivity(me.id, 14)).catch(() => []),
    ]);
    const pendingReq = requests.find(r => r.status === 'pending');
    const [pendingTrainer, challenges] = await Promise.all([
      pendingReq && on.trainers ? getTrainer(pendingReq.trainer_id) : Promise.resolve(null),
      on.gamification && on.trainers ? clientChallenges().catch(() => []) : Promise.resolve([]),
    ]);
    const badge = progress ? nextBadge(badgeStates(progress)) : null;
    // úkoly a shrnutí týdne (gamifikace); chyba nesmí zablokovat přehled
    const dow = new Date().getDay();   // 0 = neděle
    const joined = !!(me.nick && me.social_ok_at);
    const [quests, recap, friends, friendsAct] = await Promise.all([
      on.gamification ? getQuests().catch(() => []) : Promise.resolve([]),
      on.gamification && (dow === 0 || dow === 1 || dow === 2) ? getRecap().catch(() => null) : Promise.resolve(null),
      on.social && joined ? myFriends().catch(() => null) : Promise.resolve(null),
      on.social && joined ? friendsActivity(10).catch(() => null) : Promise.resolve(null),
    ]);
    return {
      loadedAt: Date.now(),
      joined, friends, friendsAct,
      quests, recap: recap ? { week: dow === 0 ? recap.this : recap.last, title: dow === 0 ? tx('Tvůj týden') : tx('Minulý týden') } : null,
      profile: profile ?? me, sessions, people, summary, pendingTrainer, badge, xp: progress?.xp ?? null, challenges,
      activity, streakWeeks: Number(progress?.metrics.streak_weeks ?? 0),
    };
  }, [me.id, on.gamification, on.trainers, on.social, me.nick, me.social_ok_at]);
  const [busy, setBusy] = useState<string | null>(null);

  // připomínka série na neděli 17:00 – přeplánuje se po každém načtení přehledu (i po uložení tréninku)
  useEffect(() => {
    if (!data) return;
    scheduleStreakReminder({
      enabled: on.gamification && prefOn(data.profile.notify_prefs, 'streak'),
      workoutsThisWeek: data.summary.week,
      streakWeeks: data.streakWeeks,
    });
  }, [data, on.gamification]);

  async function join(id: string) {
    setBusy(id);
    try {
      const won = await joinChallenge(id);
      flash.show(tx('Výzva přijata ✓ Počítá se všechno, co zapíšeš v jejím termínu.'));
      if (won.length) check();
      reload();
    } catch (e) { flash.show(errorText(e), 'bad'); }
    finally { setBusy(null); }
  }

  async function leave(id: string) {
    try { await leaveChallenge(id); flash.show(tx('Z výzvy jsi odstoupil/a.'), 'warn'); reload(); }
    catch (e) { flash.show(errorText(e), 'bad'); }
  }

  const onChanged = (t: string, k: 'ok' | 'warn' = 'ok') => { flash.show(t, k); reload(); };

  return (
    <Screen onRefresh={reload} refreshing={loading && !!data}>
      <Hello me={me} goal={data?.profile.goal ?? me.goal} />
      <Flash text={flash.msg?.text ?? null} kind={flash.msg?.kind} />
      {error ? <ErrorBox error={error} onRetry={reload} /> : null}
      {!data ? (loading ? <Loading /> : null) : (() => {
        const p = data.profile;
        const upcoming = data.sessions.filter(s => s.status === 'confirmed' && !isPast(s));
        const pending = pendingFor(me.id, data.sessions);
        const trainerId = on.trainers ? p.trainer_id : null;   // vypnutí trenéři: vazba se jen skryje
        const trainer = trainerId ? data.people[trainerId] : null;
        return <>
          {/* 1. dnešek a hlavní akce – co člověk dělá denně */}
          <TodayCard s={data.summary} me={me} onChanged={(t, k) => { flash.show(t, k ?? 'ok'); if (k !== 'bad') { check(); reload(); } }} />
          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
            <QuickAction icon="barbell" label={tx('Trénink')} primary onPress={() => router.push('/workout-new')} />
            <QuickAction icon="football" label={tx('Sport')} onPress={() => router.push('/sport-new')} />
            <QuickAction icon="restaurant" label={tx('Jídlo')} onPress={() => router.push({ pathname: '/food-add', params: { meal: mealByTime() } })} />
          </View>

          {/* 2. co čeká na mě – každá věc jeden řádek (klepnutím tam, ✕ = teď ne) */}
          {data.xp && <StageUp />}
          <ProgramHomeRow />
          {data.pendingTrainer && (
            <HomeRow icon="hourglass" accent title={tx('Žádost čeká na schválení')}
              sub={tx('Trenér {name} tvou žádost o trénink ještě neschválil.', { name: data.pendingTrainer.name })}
              onPress={() => router.push({ pathname: '/trainer/[id]', params: { id: data.pendingTrainer!.id } })} />
          )}
          {on.clubs && on.social && <GymHomeRows />}
          {on.trainers && <><CoachUnseenRow /><CoachTemplateRow /><MyPackageRow /></>}
          {on.social && data.joined && <FriendRequestsRow friends={data.friends} />}
          {on.social && data.joined && <ShareSuggestionCard />}
          {data.recap && <RecapRow week={data.recap.week} title={data.recap.title} />}
          {on.gamification && <SeasonHomeCards />}
          {on.social && !data.joined && <FriendsCard joined={false} friends={null} />}
          <NotifyPrompt role="client" />
          {data.activity.length === 0 && <ConnectWatchCard clientId={me.id} onConnected={reload} />}

          {/* 3. hra: úroveň, postava, strom; úkoly; další odznak */}
          {data.xp && (
            <View style={{ ...box, overflow: 'hidden', marginTop: 4, marginBottom: 8 }}>
              <LevelBlock xp={data.xp} onPress={() => router.push('/badges')} inline />
              <View style={{ flexDirection: 'row', borderTopWidth: 1, borderColor: colors.lineSoft }}>
                <AvatarStrip inline />
                <View style={{ width: 1, backgroundColor: colors.lineSoft }} />
                <SkillStrip inline />
              </View>
            </View>
          )}
          <QuestsCard quests={data.quests} now={data.loadedAt} />
          {data.badge && <View style={{ marginTop: 8 }}><NextBadgeCard state={data.badge} onPress={() => router.push('/badges')} /></View>}

          {/* 4. poslední trénink – jeden řádek, detail a akce po klepnutí */}
          {data.summary.last && <>
            <H2>{tx('Poslední trénink')}</H2>
            <WorkoutRow workout={data.summary.last} meId={me.id}
              onPress={() => router.push({ pathname: '/workout/[id]', params: { id: data.summary.last!.id } })} />
          </>}

          {/* 5. rozcestník – všechno, co není ve spodní liště */}
          <H2>{tx('Všechno v Posilce')}</H2>
          <Shortcuts />

          {/* 6. přátelé a hodinky */}
          {on.social && data.joined && <FriendsCard joined friends={data.friends} activity={data.friendsAct} hideRequests limit={3} />}
          {data.activity.length > 0 && <ActivitySummary list={data.activity} onPress={() => router.push('/activity')} />}

          {/* 7. trenér (modul trenéři) */}
          {on.trainers && !p.trainer_id && !data.pendingTrainer && (
            <Card panel style={{ marginTop: 14 }}>
              <Text style={{ fontFamily: fonts.displayBold, fontSize: 20, color: colors.ink }}>{tx('Ještě nemáš trenéra')}</Text>
              <P small style={{ marginTop: 4 }}>{tx('Najdi si ho v seznamu trenérů, nebo naskenuj QR kód, který ti ukáže.')}</P>
              <Buttons>
                <Button kind="primary" title={tx('Najít trenéra')} onPress={() => router.push('/trainers')} />
                <Button title={tx('Naskenovat QR')} onPress={() => router.push('/scan')} />
              </Buttons>
            </Card>
          )}
          {on.trainers && <View style={{ height: 12 }} />}
          {on.trainers && <PendingPanel sessions={pending} me={me} people={data.people} onChanged={onChanged} />}
          {data.challenges.length > 0 && <>
            <H2>{tx('Výzvy')}</H2>
            {data.challenges.map(c => (
              <ClientChallengeCard key={c.id} c={c} optedIn={!!data.profile.leaderboard_opt_in} busy={busy === c.id}
                onJoin={() => join(c.id)} onLeave={() => leave(c.id)} />
            ))}
            <ListEnd />
          </>}
          {on.trainers && <Upcoming sessions={upcoming} me={me} people={data.people} onChanged={onChanged} limit={3} />}
          {on.trainers && trainerId && upcoming.length === 0 && <><H2>{tx('Příští trénink')}</H2><Empty>{tx('Zatím nemáš potvrzený termín.')}</Empty></>}
          {trainerId && (
            <Buttons>
              <Button kind="primary" title={tx('+ Požádat o termín')} onPress={() => router.push('/session-new')} />
              {on.gamification && <Button title={tx('Žebříček')} onPress={() => router.push('/leaderboard')} />}
            </Buttons>
          )}
          {trainerId && p.plan ? <>
            <H2>{tx('Plán od trenéra')}</H2>
            <Card><P>{p.plan}</P>{trainer && <P muted small style={{ marginTop: 6 }}>{trainer.name}</P>}</Card>
            <ListEnd />
          </> : null}
        </>;
      })()}
    </Screen>
  );
}
