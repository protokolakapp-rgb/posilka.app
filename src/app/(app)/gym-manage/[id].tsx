import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { GymSchedule, ClassRulesCard } from '@/components/Classes';
import { GymNewsList, NewsComposer, TeamManager, VerifiedBadge, NEWS_AUDIENCES } from '@/components/Clubs';
import { EventsManage } from '@/components/Events';
import { GymChallengesManage } from '@/components/GymChallenges';
import { GymModeRow } from '@/components/GymMode';
import { HomeRow } from '@/components/HomeRow';
import { PlansManageRow } from '@/components/GymPlans';
import { IssuesManager } from '@/components/Issues';
import { MembersManager } from '@/components/Members';
import { AtRiskCard, TrialCard } from '@/components/Trial';
import { NetworkCard } from '@/components/Network';
import { WebScheduleCard } from '@/components/WebSchedule';
import { PtManager } from '@/components/PersonalTraining';
import { ModuleOff } from '@/components/ModuleOff';
import { Button, Empty, ErrorBox, Field, Flash, H1, H2, Loading, P, Screen, Tabs } from '@/components/ui';
import { useAdmin } from '@/lib/admin';
import { adminGymTestEnd, gymClassesList, gymNewsList, gymOfficial, gymProfileSave, gymTeam, type GymClass, type GymOfficial, type ProfileFields } from '@/lib/clubs';
import { weekdayShort } from '@/lib/format';
import { useLoad } from '@/lib/data';
import { gymAddress, gymDetail } from '@/lib/gyms';
import { tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';
import { errorText } from '@/lib/supabase';

const KEYS = ['description', 'opening_hours', 'prices', 'phone', 'email', 'website', 'instagram', 'facebook'] as const;
const empty = (o: GymOfficial | null): ProfileFields =>
  Object.fromEntries(KEYS.map(k => [k, o?.[k] ?? null])) as ProfileFields;

type Tab = 'profil' | 'clenove' | 'rozvrh' | 'treninky' | 'vyzvy' | 'novinky' | 'zavady' | 'tym';
const TABS: Tab[] = ['profil', 'clenove', 'rozvrh', 'treninky', 'vyzvy', 'novinky', 'zavady', 'tym'];

/**
 * Moje posilovna: oficiální profil, členové, rozvrh, osobní tréninky, výzvy, novinky, tým (majitel a správce); trenér vidí členy (vstup), rozvrh se svými lekcemi, svoje tréninky a výzvy.
 * `?tab=clenove|rozvrh|treninky|vyzvy|novinky|zavady|tym` otevře rovnou danou část.
 */
export default function GymManageScreen() {
  const { id, tab: tabParam, audience } = useLocalSearchParams<{ id: string; tab?: string; audience?: string }>();
  const { on } = useModules();
  const [picked, setTab] = useState<Tab>(TABS.includes(tabParam as Tab) ? tabParam as Tab : 'profil');
  const { data, error, reload } = useLoad(async () => {
    const [g, s, team, news, classes] = await Promise.all([gymDetail(id), gymOfficial(id), gymTeam(id), gymNewsList(id), gymClassesList(id).catch(() => [] as GymClass[])]);
    return { g, s, team, news, classes };
  }, [id]);
  if (!on.social || !on.clubs) return <ModuleOff text={tx('Účty posiloven teď nejsou zapnuté.')} />;
  if (error) return <Screen edges={['bottom']}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!data) return <Screen edges={['bottom']}><Loading /></Screen>;
  const { g, s, team, news, classes } = data;
  if (!s.my_role) {
    return <Screen edges={['bottom']}><Empty>{tx('Tuhle posilovnu nespravuješ.')}</Empty></Screen>;
  }
  const trainerOnly = s.my_role === 'trainer';
  const tabs: Tab[] = trainerOnly ? ['clenove', 'rozvrh', 'treninky', 'vyzvy', 'zavady'] : TABS;
  const tab: Tab = trainerOnly && !tabs.includes(picked) ? 'rozvrh' : picked;
  const label = (t: Tab) => t === 'profil' ? tx('Profil') : t === 'clenove' ? tx('Členové') : t === 'rozvrh' ? tx('Rozvrh') : t === 'treninky' ? tx('Tréninky') : t === 'vyzvy' ? tx('Výzvy') : t === 'novinky' ? tx('Novinky') : t === 'zavady' ? tx('Závady') : tx('Tým');
  return (
    <Screen edges={['bottom']} onRefresh={reload}>
      <H1>{g.name}</H1>
      {gymAddress(g) ? <P muted>{gymAddress(g)}</P> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6, marginBottom: 10 }}>
        <VerifiedBadge test={s.official?.test} />
        {s.official?.company ? <P small muted style={{ flexShrink: 1 }}>{s.official.company} · {tx('IČO {ico}', { ico: s.official.ico ?? '' })}</P> : null}
      </View>
      <GymModeRow gymId={id} />
      {s.official?.verified_at ? (
        <HomeRow icon="stats-chart" testID="gm-stats-row" title={tx('Statistiky')} sub={tx('Kdy je plno, jak často členové chodí, obsazenost lekcí.')}
          onPress={() => router.push({ pathname: '/gym-stats/[id]', params: { id } })} />
      ) : null}
      {s.official?.verified_at && !trainerOnly ? (
        <HomeRow icon="document-text" testID="gm-report-row" title={tx('Měsíční souhrn a export')} sub={tx('Čísla za měsíc proti předchozímu a CSV se členy, vstupy a permanentkami.')}
          onPress={() => router.push({ pathname: '/gym-report/[id]', params: { id } })} />
      ) : null}
      {tabs.length > 1 && <Tabs options={tabs.map(t => ({ value: t, label: label(t) }))} value={tab} onChange={setTab} />}
      {tab === 'profil' && <Editor key={id} id={id} o={s.official} osmHours={g.opening_hours} osmWeb={g.website} onSaved={reload} />}
      {tab === 'profil' && s.official?.verified_at && <NetworkCard gymId={id} />}
      {tab === 'profil' && s.official?.test && <EndTest gymId={id} />}
      {tab === 'clenove' && <MembersManager gymId={id} extra={<><AtRiskCard gymId={id} /><TrialCard gymId={id} /></>} />}
      {tab === 'rozvrh' && <>
        <ClassRulesCard gymId={id} />
        <H2>{tx('Lekce v rozvrhu')}</H2>
        {classes.filter(c => !trainerOnly || c.can_manage).map(c => (
          <HomeRow key={c.id} icon="repeat" title={c.title} testID="class-template"
            sub={[`${weekdayShort(c.weekday)} ${c.start_time}`, `${c.duration_min} min`, tx('kapacita {n}', { n: c.capacity }), c.trainer?.name].filter(Boolean).join(' · ')}
            onPress={c.can_manage ? () => router.push({ pathname: '/class-edit', params: { gym: id, id: c.id } }) : undefined} />
        ))}
        {!classes.length && <P small muted>{tx('Rozvrh je zatím prázdný. Lekce se opakuje každý týden; termíny na 4 týdny dopředu vzniknou samy.')}</P>}
        <Button kind="primary" title={tx('+ Nová lekce')} onPress={() => router.push({ pathname: '/class-edit', params: { gym: id } })} style={{ alignSelf: 'flex-start', marginTop: 8 }} />
        <EventsManage gymId={id} />
        <H2>{tx('Příštích 7 dní')}</H2>
        <GymSchedule gymId={id} staff />
        <WebScheduleCard gymId={id} />
      </>}
      {tab === 'treninky' && <><PlansManageRow gymId={id} /><PtManager gymId={id} /></>}
      {tab === 'vyzvy' && <GymChallengesManage gymId={id} />}
      {tab === 'zavady' && <IssuesManager gymId={id} />}
      {tab === 'novinky' && <>
        <H2>{tx('Nová novinka')}</H2>
        <NewsComposer gymId={id} onDone={reload} audience={NEWS_AUDIENCES.find(a => a === audience)} />
        {news.length > 0 && <><H2>{tx('Zveřejněné')}</H2><GymNewsList items={news} onChanged={reload} canReport={false} /></>}
      </>}
      {tab === 'tym' && <>
        <H2>{tx('Tým posilovny')}</H2>
        <TeamManager gymId={id} team={team} onChanged={reload} />
      </>}
      <Button block title={tx('Zobrazit, jak ji vidí ostatní')} onPress={() => router.push({ pathname: '/gym/[id]', params: { id } })} style={{ marginTop: 16 }} />
    </Screen>
  );
}

function Editor({ id, o, osmHours, osmWeb, onSaved }: {
  id: string; o: GymOfficial | null; osmHours: string | null; osmWeb: string | null; onSaved: () => void;
}) {
  const [f, setF] = useState<ProfileFields>(() => empty(o));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; kind: 'ok' | 'bad' } | null>(null);
  const set = (k: keyof ProfileFields) => (t: string) => setF(x => ({ ...x, [k]: t }));
  const v = (k: keyof ProfileFields) => f[k] ?? '';

  async function save() {
    setBusy(true); setMsg(null);
    try {
      await gymProfileSave(id, f);
      setMsg({ text: tx('Uloženo ✓ Takhle ji teď vidí všichni.'), kind: 'ok' });
      onSaved();
    } catch (e) { setMsg({ text: errorText(e), kind: 'bad' }); } finally { setBusy(false); }
  }

  return (
    <View>
      <P small style={{ marginTop: 10 }}>{tx('Co tu vyplníš, uvidí všichni v detailu posilovny. Prázdná otevírací doba a web se berou z OpenStreetMap.')}</P>

      <H2>{tx('O posilovně')}</H2>
      <Field label={tx('Popis')} value={v('description')} onChangeText={set('description')} multiline maxLength={1000}
        placeholder={tx('Co nabízíte, pro koho jste, čím se lišíte')} />
      <Field label={tx('Otevírací doba')} value={v('opening_hours')} onChangeText={set('opening_hours')} multiline maxLength={300}
        placeholder={osmHours ?? tx('např. Po–Pá 6–22, So–Ne 8–20')} />
      <Field label={tx('Ceník')} value={v('prices')} onChangeText={set('prices')} multiline maxLength={1000}
        placeholder={tx('např. Jednorázový vstup 150 Kč, měsíční 990 Kč')} />

      <H2>{tx('Kontakt')}</H2>
      <Field label={tx('Telefon')} value={v('phone')} onChangeText={set('phone')} keyboardType="phone-pad" maxLength={20} />
      <Field label={tx('E-mail')} value={v('email')} onChangeText={set('email')} keyboardType="email-address" autoCapitalize="none" maxLength={120} />
      <Field label={tx('Web')} value={v('website')} onChangeText={set('website')} keyboardType="url" autoCapitalize="none" maxLength={200}
        placeholder={osmWeb ?? 'https://'} />
      <Field label={tx('Instagram')} value={v('instagram')} onChangeText={set('instagram')} autoCapitalize="none" maxLength={31} placeholder="@" />
      <Field label={tx('Facebook')} value={v('facebook')} onChangeText={set('facebook')} keyboardType="url" autoCapitalize="none" maxLength={200}
        placeholder="https://facebook.com/…" />

      <Flash text={msg?.text ?? null} kind={msg?.kind} />
      <Button kind="primary" block title={tx('Uložit')} loading={busy} onPress={save} style={{ marginTop: 8 }} />
    </View>
  );
}

/** Ukončit testovací režim (hlavní admin): smaže všechna data účtu posilovny */
function EndTest({ gymId }: { gymId: string }) {
  const { level, mode, setMode, reloadGyms } = useAdmin();
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (level !== 'owner') return null;
  return (
    <View style={{ marginTop: 20 }} testID="gym-test-end">
      <H2>{tx('Testovací režim')}</H2>
      <P small muted>{tx('Ukončením testu se smaže tým, členové, permanentky, vstupy, lekce, výzvy i novinky této posilovny a zmizí štítek TEST.')}</P>
      <Flash text={err} kind="bad" />
      <Button kind={armed ? 'bad' : 'default'} title={armed ? tx('Opravdu smazat testovací data?') : tx('Ukončit testovací režim')} loading={busy}
        style={{ alignSelf: 'flex-start', marginTop: 8 }}
        onPress={async () => {
          if (!armed) { setArmed(true); return; }
          setBusy(true); setErr(null);
          try {
            await adminGymTestEnd(gymId); reloadGyms();
            if (mode === 'gym') setMode('athlete');
            router.replace({ pathname: '/gym/[id]', params: { id: gymId } });
          } catch (e) { setErr(errorText(e)); setBusy(false); }
        }} />
    </View>
  );
}
