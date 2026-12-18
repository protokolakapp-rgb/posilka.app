import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { GymSchedule } from '@/components/Classes';
import { GymEvents } from '@/components/Events';
import { GymCompeteRow } from '@/components/GymChallenges';
import { GymLiveCard } from '@/components/GymLive';
import { PlansGymRow } from '@/components/GymPlans';
import { IssueGymRow } from '@/components/Issues';
import { TrialGymRow } from '@/components/Trial';
import { BranchesRow } from '@/components/Network';
import { MembershipRow } from '@/components/Members';
import { GymClaimRow, GymNewsList, GymTrainers, OfficialInfo, VerifiedBadge } from '@/components/Clubs';
import { OsmNote, Stars } from '@/components/Gyms';
import { PersonAvatar } from '@/components/Media';
import { PartnerCard } from '@/components/Partners';
import { PtGymRow } from '@/components/PersonalTraining';
import { Button, Card, Chips, ErrorBox, Flash, H1, H2, Loading, P, Screen } from '@/components/ui';
import { useMe } from '@/lib/auth';
import { gymNewsList, gymOfficial, gymTeam } from '@/lib/clubs';
import { openInApp } from '@/lib/browser';
import { useLoad } from '@/lib/data';
import { fmtNum } from '@/lib/format';
import { groupsList } from '@/lib/groups';
import { EQUIPMENT, gymAddress, gymDetail, gymEquipmentToggle, gymRate, openInMaps, setHomeGym, type EquipmentKey } from '@/lib/gyms';
import { tn, tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';
import { errorText } from '@/lib/supabase';
import { colors, fonts, radius } from '@/theme';
import { ModuleOff } from '@/components/ModuleOff';

export default function GymScreen() {
  const { id, sent, claimed } = useLocalSearchParams<{ id: string; sent?: string; claimed?: string }>();
  const me = useMe();
  const { on } = useModules();
  const joined = !!(me.nick && me.social_ok_at);
  const { data: g, error, reload } = useLoad(() => gymDetail(id), [id]);
  const club = useLoad(() => (on.clubs && on.social ? gymOfficial(id) : Promise.resolve(null)), [id, on.clubs, on.social]);
  const extra = useLoad(async () => {
    if (!on.clubs || !on.social) return null;
    const [team, news] = await Promise.all([gymTeam(id), gymNewsList(id)]);
    return { team, news };
  }, [id, on.clubs, on.social]);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; kind: 'ok' | 'bad' } | null>(
    sent ? { text: tx('Posláno ke schválení. Mezitím ji vidíš jen ty.'), kind: 'ok' }
    : claimed ? { text: tx('Žádost odeslána. Jak rozhodneme, dáme ti vědět upozorněním.'), kind: 'ok' } : null);
  const [pickGroup, setPickGroup] = useState(false);
  const groups = useLoad(() => (pickGroup ? groupsList() : Promise.resolve(null)), [pickGroup]);

  if (!on.social) return <ModuleOff text={tx('Posilovny patří ke Komunitě. Zapneš ji v Nastavení → Části aplikace.')} />;
  if (error) return <Screen edges={['bottom']}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!g) return <Screen edges={['bottom']}><Loading /></Screen>;

  async function run(key: string, fn: () => Promise<unknown>, ok?: string) {
    setBusy(key); setMsg(null);
    try { await fn(); if (ok) setMsg({ text: ok, kind: 'ok' }); reload(); club.reload(); extra.reload(); } catch (e) { setMsg({ text: errorText(e), kind: 'bad' }); } finally { setBusy(null); }
  }
  const active = g.status === 'active';
  const myGroups = (groups.data ?? []).filter(x => x.role);
  const addr = gymAddress(g);
  const official = club.data?.official ?? null;

  return (
    <Screen edges={['bottom']} onRefresh={() => { reload(); club.reload(); extra.reload(); }}>
      <H1>{g.name}</H1>
      {official && <View style={{ marginBottom: 4 }}><VerifiedBadge test={official.test} /></View>}
      {addr ? <P muted>{addr}</P> : null}
      {g.ratings > 0 && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
          <Stars value={g.rating} /><P small muted>{fmtNum(Number(g.rating))} · {tn(g.ratings, '{n} hodnocení|{n} hodnocení|{n} hodnocení')}</P>
        </View>
      )}
      {!active && <Card panel style={{ marginTop: 10 }}><P small>{tx('Čeká na schválení. Zatím ji vidíš jen ty.')}</P></Card>}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
        <Button title={tx('Otevřít v mapách')} onPress={() => { openInMaps(g); }} />
        {active && (g.home
          ? <Button title={tx('Už to není moje posilovna')} loading={busy === 'home'} onPress={() => run('home', () => setHomeGym(null))} />
          : <Button kind="primary" title={tx('Tohle je moje posilovna')} loading={busy === 'home'}
              onPress={() => run('home', () => setHomeGym(g.id), tx('Uloženo. Přátelé uvidí, kde cvičíš (změníš v soukromí profilu).'))} />)}
      </View>
      <Flash text={msg?.text ?? null} kind={msg?.kind} />
      {official && on.clubs && <GymLiveCard gymId={g.id} />}
      {club.data && (club.data.my_role === 'owner' || club.data.my_role === 'manager' || club.data.my_claim?.status === 'pending') && (
        <View style={{ marginTop: 12 }}><GymClaimRow gymId={g.id} s={club.data} onChanged={club.reload} /></View>
      )}

      {official && <OfficialInfo o={official} osmHours={g.opening_hours} osmWebsite={g.website} />}
      {official && <View style={{ marginTop: 12 }}><TrialGymRow gymId={g.id} /><MembershipRow gymId={g.id} /><PtGymRow gymId={g.id} staff={!!club.data?.my_role} /><GymCompeteRow gymId={g.id} /><PlansGymRow gymId={g.id} /><IssueGymRow gymId={g.id} /><BranchesRow gymId={g.id} /></View>}
      {official && on.clubs && <GymEvents gymId={g.id} />}
      {official && <GymSchedule gymId={g.id} title={tx('Rozvrh')} />}
      {extra.data && extra.data.news.length > 0 && <><H2>{tx('Novinky')}</H2><GymNewsList items={extra.data.news} onChanged={extra.reload} canReport={joined} /></>}
      {extra.data && <GymTrainers gymId={g.id} team={extra.data.team} onChanged={() => { extra.reload(); club.reload(); }} />}
      {!official && (g.opening_hours || g.website) && <>
        <H2>{tx('Informace')}</H2>
        {g.opening_hours ? <P><Text style={{ fontFamily: fonts.bodySemi }}>{tx('Otevírací doba')}: </Text>{g.opening_hours}</P> : null}
        {g.website ? (
          <Pressable onPress={() => { openInApp(g.website!); }} accessibilityRole="link" style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
            <Ionicons name="globe-outline" size={16} color={colors.accentInk} /><P style={{ color: colors.accentInk }}>{g.website.replace(/^https?:\/\//, '').replace(/\/$/, '')}</P>
          </Pressable>
        ) : null}
      </>}

      {(g.friend_list.length > 0 || g.members) && <>
        <H2>{tx('Kdo tu cvičí')}</H2>
        {g.friend_list.map(f => (
          <Pressable key={f.id} onPress={() => router.push({ pathname: '/person/[id]', params: { id: f.id } })} accessibilityRole="button"
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 }}>
            <PersonAvatar name={f.name} path={f.avatar} id={f.id} size={36} />
            <P bold>{f.name}</P>{f.nick ? <P small muted>@{f.nick}</P> : null}
          </Pressable>
        ))}
        {g.members ? <P small muted>{tn(g.members, 'Z Posilky ji má jako svou {n} člověk.|Z Posilky ji mají jako svou {n} lidé.|Z Posilky ji má jako svou {n} lidí.')}</P> : null}
      </>}

      {active && <>
        <H2>{tx('Hodnocení')}</H2>
        {joined ? <>
          <Stars value={g.my_rating} size={30} onChange={n => run('rate', () => gymRate(g.id, n))} />
          <P small muted style={{ marginTop: 4 }}>{g.my_rating ? tx('Tvoje hodnocení – klepnutím změníš.') : tx('Klepni na hvězdičky a ohodnoť ji.')}</P>
        </> : <P small muted>{tx('Hodnotit a doplňovat vybavení můžeš, až si v Komunitě založíš profil.')}</P>}

        <H2>{tx('Vybavení')}</H2>
        <P small muted style={{ marginBottom: 8 }}>{joined ? tx('Klepni na to, co tam opravdu je. Číslo = kolik lidí to potvrdilo.') : tx('Číslo = kolik lidí to potvrdilo.')}</P>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {EQUIPMENT.map(e => {
            const n = g.equipment[e.key] ?? 0;
            const mine = g.my_equipment.includes(e.key as EquipmentKey);
            if (!joined && !n) return null;
            return (
              <Pressable key={e.key} disabled={!joined || busy === e.key} onPress={() => run(e.key, () => gymEquipmentToggle(g.id, e.key))}
                accessibilityRole="checkbox" accessibilityState={{ checked: mine }} accessibilityLabel={`${e.label}${n ? `, ${n}` : ''}`}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 7, borderRadius: radius.pill, borderWidth: 1,
                  borderColor: mine ? colors.accent : n ? colors.lineStrong : colors.line, backgroundColor: mine ? colors.accentSoft : colors.surface, opacity: n || mine || joined ? 1 : 0.6 }}>
                <Ionicons name={e.icon} size={15} color={n ? colors.ink : colors.faint} />
                <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 14, color: n ? colors.ink : colors.muted }}>{e.label}</Text>
                {n > 0 && <Text style={{ fontFamily: fonts.bodySemi, fontSize: 13, color: colors.accentInk }}>{n}</Text>}
              </Pressable>
            );
          })}
        </View>
        {!joined && !Object.keys(g.equipment).length && <P small muted>{tx('Zatím nikdo nic nepotvrdil.')}</P>}

        {joined && <>
          <H2>{tx('Hledám parťáka')}</H2>
          {g.partner_ads.map(a => <PartnerCard key={a.id} a={a} onChanged={reload} />)}
          {!g.partner_ads.length && <P small muted style={{ marginBottom: 8 }}>{tx('Tady zatím nikdo z tvých skupin parťáka nehledá.')}</P>}
          {!pickGroup
            ? <Button title={tx('Hledám parťáka tady')} onPress={() => setPickGroup(true)} style={{ alignSelf: 'flex-start' }} />
            : groups.data == null ? <Loading />
            : myGroups.length
              ? <Chips label={tx('Ve které skupině inzerát dát?')} options={myGroups.map(x => ({ value: x.id, label: x.name }))} value={''}
                  onChange={(gid: string) => router.push({ pathname: '/partner-new', params: { group: gid, gym: g.id } })} />
              : <P small muted>{tx('Inzeráty „Hledám parťáka“ jsou ve skupinách. Přidej se do nějaké v Komunitě → Skupiny.')}</P>}
        </>}
      </>}

      {club.data && !club.data.my_role && club.data.my_claim?.status !== 'pending' && club.data.can_claim && (
        <View style={{ marginTop: 18 }}><GymClaimRow gymId={g.id} s={club.data} onChanged={club.reload} /></View>
      )}
      {g.source === 'osm' && <OsmNote />}
    </Screen>
  );
}
