import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { RankRows } from '@/components/Competitions';
import { Bar } from '@/components/Gamification';
import { HomeRow } from '@/components/HomeRow';
import { Button, Card, Chips, Empty, ErrorBox, Flash, Loading, P } from '@/components/ui';
import { daysLeft, leftText } from '@/lib/challenges';
import { RANK_CATEGORIES, gcProgress, type RankCategory } from '@/lib/competitions';
import { useLoad } from '@/lib/data';
import { getLocal, setLocal } from '@/lib/local';
import { dayOffset, fmtShort } from '@/lib/format';
import { gymChallenges, gymRanking, gymRankingSet, myGymChallenge, type GymChallenge } from '@/lib/gymChallenges';
import { setHomeGym } from '@/lib/gyms';
import { tn, tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';
import { errorText } from '@/lib/supabase';
import { card, colors, fonts } from '@/theme';

export const gchKindLabel = (k: GymChallenge['kind']) => (k === 'personal' ? tx('Každý sám') : tx('Společný cíl'));

/** Stav výzvy posilovny jedním řádkem */
export function gchStatus(c: GymChallenge) {
  if (c.status === 'cancelled') return tx('zrušená');
  if (c.status === 'upcoming') return tx('začíná {d}', { d: fmtShort(c.starts_on) });
  if (c.status === 'running') return leftText(daysLeft(c.ends_on, dayOffset(0)));
  if (c.kind === 'together') return c.completed ? tx('skončila · cíl splněn 🎉') : tx('skončila · cíl nesplněn');
  return tn(c.done, 'skončila · splnil/a {n} člověk|skončila · splnili {n} lidé|skončila · splnilo {n} lidí');
}

/** Karta výzvy posilovny */
export function GchCard({ c }: { c: GymChallenge }) {
  const together = c.kind === 'together';
  const value = together ? c.total : c.mine ?? 0;
  const showBar = c.status !== 'cancelled' && (together || c.joined);
  return (
    <Pressable onPress={() => router.push({ pathname: '/gym-challenge/[id]', params: { id: c.id } })} accessibilityRole="button" accessibilityLabel={c.title}
      testID="gch-card"
      style={({ pressed }) => [{ ...card, padding: 12, marginBottom: 10, gap: 4, opacity: c.status === 'cancelled' ? 0.6 : 1 }, pressed && { opacity: 0.85 }]}>
      <Text style={{ fontFamily: fonts.bodySemi, fontSize: 11, letterSpacing: 0.9, textTransform: 'uppercase', color: colors.muted }}>
        {gchKindLabel(c.kind)} · {fmtShort(c.starts_on)} – {fmtShort(c.ends_on)}
      </Text>
      <Text style={{ fontFamily: fonts.displayBold, fontSize: 22, lineHeight: 24, color: colors.ink }}>{c.title}</Text>
      {showBar && <>
        <P small>{together ? tx('Dohromady {p}', { p: gcProgress(c.metric, value, c.target) }) : tx('Ty: {p}', { p: gcProgress(c.metric, value, c.target) })}</P>
        <Bar ratio={value / c.target} />
      </>}
      <P small muted>
        {[gchStatus(c), tn(c.participants, '{n} účastník|{n} účastníci|{n} účastníků'), c.joined ? tx('jsi v ní ✓') : null].filter(Boolean).join(' · ')}
      </P>
    </Pressable>
  );
}

/** Detail posilovny: řádek „Výzvy a žebříček“ (jen u ověřené posilovny) */
export function GymCompeteRow({ gymId }: { gymId: string }) {
  const { on } = useModules();
  const { data } = useLoad(() => gymChallenges(gymId).catch(() => null), [gymId]);
  if (!data || !data.verified) return null;
  const running = data.challenges.filter(c => c.status === 'running' || c.status === 'upcoming');
  if (!running.length && !data.can_create && !data.eligible) return null;
  const title = on.gamification ? tx('Výzvy a žebříček') : tx('Výzvy posilovny');
  const fresh = running.find(c => !c.joined && data.eligible);
  const sub = running.length
    ? [tn(running.length, '{n} výzva|{n} výzvy|{n} výzev'), fresh ? tx('nová: {t}', { t: fresh.title }) : null].filter(Boolean).join(' · ')
    : data.can_create ? tx('Vyhlas první výzvu pro lidi z posilovny.') : tx('Zatím žádná výzva.');
  return <HomeRow icon="trophy" accent={!!fresh} title={title} sub={sub} testID="gym-compete-row"
    onPress={() => router.push({ pathname: '/gym-compete/[id]', params: { id: gymId } })} />;
}

/** Přehled: nová výzva v mé posilovně, ke které jsem se nepřidal/a (✕ = teď ne, pamatuje se v telefonu) */
export function GymChallengeHomeRow() {
  const { on } = useModules();
  const { data } = useLoad(async () => {
    if (!on.clubs || !on.social) return null;
    const [c, seen] = await Promise.all([myGymChallenge().catch(() => null), getLocal(SEEN_KEY)]);
    return c && c.id !== seen ? c : null;
  }, [on.clubs, on.social]);
  const [gone, setGone] = useState<string | null>(null);
  if (!data || data.id === gone) return null;
  const hide = () => { setGone(data.id); setLocal(SEEN_KEY, data.id); };
  return <HomeRow icon="trophy" accent title={tx('Nová výzva: {t}', { t: data.title })} sub={`${data.gym.name} · ${gchStatus(data)}`} testID="home-gym-challenge"
    onPress={() => { hide(); router.push({ pathname: '/gym-challenge/[id]', params: { id: data.id } }); }} onDismiss={hide} />;
}
const SEEN_KEY = 'gymChallengeSeen';

/** Kdo do okruhu posilovny nepatří: co chybí a tlačítko rovnou tam */
export function CircleNote({ gymId, social, onChanged }: { gymId: string; social: boolean; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!social) {
    return (
      <Card panel style={{ gap: 8, marginBottom: 12 }}>
        <P small>{tx('Výzvy a žebříček jsou v Komunitě. Nejdřív si založ profil (přezdívku).')}</P>
        <Button small title={tx('Založit profil v Komunitě')} onPress={() => router.push('/friends')} style={{ alignSelf: 'flex-start' }} />
      </Card>
    );
  }
  return (
    <View testID="circle-note"><Card panel style={{ gap: 8, marginBottom: 12 }}>
      <P small>{tx('Přidat se můžou členové posilovny a lidé, kteří ji mají jako svou.')}</P>
      <Flash text={err} kind="bad" />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Button small kind="primary" title={tx('Tohle je moje posilovna')} loading={busy}
          onPress={async () => { setBusy(true); setErr(null); try { await setHomeGym(gymId); onChanged(); } catch (e) { setErr(errorText(e)); } finally { setBusy(false); } }} />
        <Button small title={tx('Stát se členem')} onPress={() => router.push({ pathname: '/membership/[id]', params: { id: gymId } })} />
      </View>
    </Card></View>
  );
}

/** Žebříček posilovny: dobrovolný (přepínač nahoře), týden / měsíc a kategorie */
export function GymRankingView({ gymId, joined, eligible, onChanged }: { gymId: string; joined: boolean; eligible: boolean; onChanged: () => void }) {
  const [period, setPeriod] = useState<'week' | 'month'>('week');
  const [category, setCategory] = useState<RankCategory>('workouts');
  const [err, setErr] = useState<string | null>(null);
  const { data, error, reload } = useLoad(() => gymRanking(gymId, period, category), [gymId, period, category, joined]);
  const cat = RANK_CATEGORIES.find(c => c.value === category)!;
  async function toggle(v: 'yes' | 'no') {
    setErr(null);
    try { await gymRankingSet(gymId, v === 'yes'); onChanged(); } catch (e) { setErr(errorText(e)); }
  }
  return (
    <View testID="gym-ranking">
      {eligible && <>
        <Chips label={tx('Ukázat mě v žebříčku posilovny')} options={[{ value: 'yes' as const, label: tx('Ano') }, { value: 'no' as const, label: tx('Ne') }]}
          value={joined ? 'yes' : 'no'} onChange={toggle} />
        {!joined && <P small muted style={{ marginTop: -6, marginBottom: 10 }}>{tx('Lidé z posilovny pak uvidí tvoje jméno, přezdívku a číslo v pořadí.')}</P>}
        <Flash text={err} kind="bad" />
      </>}
      <Chips options={[{ value: 'week' as const, label: tx('Tento týden') }, { value: 'month' as const, label: tx('Tento měsíc') }]} value={period} onChange={setPeriod} />
      <Chips options={RANK_CATEGORIES.map(c => ({ value: c.value, label: c.label }))} value={category} onChange={setCategory} />
      <P small muted style={{ marginTop: -4, marginBottom: 8 }}>{cat.hint}</P>
      {error ? <ErrorBox error={error} onRetry={reload} /> : !data ? <Loading /> : data.length === 0
        ? <Empty>{tx('Zatím tu nikdo není.')}</Empty> : <RankRows rows={data} category={category} />}
    </View>
  );
}

/** Odměna za výzvu posilovny (stejná pravidla jako týmové výzvy) */
export function GchReward() {
  return (
    <View style={{ flexDirection: 'row', gap: 6, alignItems: 'flex-start', marginTop: 8 }}>
      <Ionicons name="ribbon-outline" size={16} color={colors.muted} />
      <P small muted style={{ flex: 1 }}>{tx('Splněná výzva dá +50 XP. Platí pro výzvy aspoň na 7 dní, kde jsou aspoň 2 lidé.')}</P>
    </View>
  );
}

/** Moje posilovna → Výzvy: vyhlásit novou, přehled všech (i zrušených), odkaz na žebříček */
export function GymChallengesManage({ gymId }: { gymId: string }) {
  const { on } = useModules();
  const { data, error, reload } = useLoad(() => gymChallenges(gymId), [gymId]);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const running = data.challenges.filter(c => c.status === 'running' || c.status === 'upcoming').length;
  return (
    <View style={{ marginTop: 10 }} testID="gch-manage">
      <P small style={{ marginBottom: 10 }}>{tx('Výzva pro lidi z posilovny: každý sám, nebo společný cíl. Dostanou upozornění a přidají se, kdo chce.')}</P>
      {running >= 3
        ? <P small muted style={{ marginBottom: 10 }}>{tx('Běží 3 výzvy – víc najednou nejde. Další vyhlásíš, až některá skončí.')}</P>
        : <Button kind="primary" title={tx('+ Nová výzva')} onPress={() => router.push({ pathname: '/gym-challenge-new', params: { gym: gymId } })}
            style={{ alignSelf: 'flex-start', marginBottom: 12 }} />}
      {data.challenges.length === 0 ? <Empty>{tx('Zatím žádná výzva.')}</Empty> : data.challenges.map(c => <GchCard key={c.id} c={c} />)}
      {on.gamification && (
        <HomeRow icon="podium" title={tx('Žebříček posilovny')} sub={tx('Kdo se do něj přidal – týden, měsíc, XP, tréninky…')}
          onPress={() => router.push({ pathname: '/gym-compete/[id]', params: { id: gymId, tab: 'zebricek' } })} />
      )}
    </View>
  );
}
