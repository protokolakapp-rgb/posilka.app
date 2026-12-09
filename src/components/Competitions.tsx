import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Bar } from '@/components/Gamification';
import { PersonAvatar } from '@/components/Media';
import { SeasonsSection } from '@/components/Seasons';
import { TitleTag } from '@/components/Titles';
import { useModules } from '@/lib/modules';
import { Button, Card, Chips, Empty, ErrorBox, Flash, H2, Loading, P, Row } from '@/components/ui';
import { daysLeft, leftText } from '@/lib/challenges';
import {
  gcMetric, gcProgress, getRanking, joinGroupChallenge, listGroupChallenges, RANK_CATEGORIES, rankValue, setRanking,
  type GroupChallenge, type RankCategory, type RankPeriod, type RankRow, type RankScope,
} from '@/lib/competitions';
import { useAuth, useMe } from '@/lib/auth';
import { useLoad } from '@/lib/data';
import { dayOffset, fmtShort } from '@/lib/format';
import { tn, tx } from '@/lib/i18n';
import { errorText } from '@/lib/supabase';
import { colors, fonts } from '@/theme';

/** Karta výzvy mezi přáteli */
export function GcCard({ c, onChanged }: { c: GroupChallenge; onChanged?: (msg: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const m = gcMetric(c.metric);
  const today = dayOffset(0);
  const left = daysLeft(c.ends_on, today);
  const notStarted = c.starts_on > today;
  const joined = c.my_status === 'joined';
  const invited = c.my_status === 'invited';
  async function join() {
    setBusy(true); setErr(null);
    try { await joinGroupChallenge(c.id); onChanged?.(tx('Jsi ve výzvě 💪')); } catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
  }
  return (
    <Card panel={invited} onPress={() => router.push({ pathname: '/challenge/[id]', params: { id: c.id } })} style={{ marginBottom: 10 }}>
      <Text style={{ fontFamily: fonts.bodySemi, fontSize: 11, letterSpacing: 0.9, textTransform: 'uppercase', color: invited ? colors.ink : colors.muted }}>
        {invited ? tx('Pozvánka od @{nick}', { nick: c.creator_nick }) : c.mine ? tx('Tvoje výzva') : `@${c.creator_nick}`} · {fmtShort(c.starts_on)} – {fmtShort(c.ends_on)}
      </Text>
      <Text style={{ fontFamily: fonts.displayBold, fontSize: 22, lineHeight: 24, color: colors.ink, marginTop: 2 }}>{c.title}</Text>
      <P small style={{ marginTop: 2 }}>
        {tx('Cíl: {v}', { v: m.amount(c.target) })} · {tn(c.joined, '{n} účastník|{n} účastníci|{n} účastníků')}
        {c.visibility === 'public' ? ` · ${tx('veřejná')}` : ''}
      </P>
      {joined && c.my_value != null && <>
        <View style={{ marginTop: 8 }}><Bar ratio={c.my_value / c.target} /></View>
        <P small style={{ marginTop: 4 }}>
          {gcProgress(c.metric, c.my_value, c.target)} · {c.my_done ? tx('splněno ✓') : notStarted ? tx('začíná {p0}', { p0: fmtShort(c.starts_on) }) : leftText(left)}
        </P>
      </>}
      {!joined && left > 0 && (
        <Button small kind="primary" title={invited ? tx('Přijmout výzvu') : tx('Přidat se')} onPress={join} loading={busy} style={{ marginTop: 10, alignSelf: 'flex-start' }} />
      )}
      {!joined && left <= 0 && <P small muted style={{ marginTop: 6 }}>{tx('Výzva skončila.')}</P>}
      <Flash text={err} kind="bad" />
    </Card>
  );
}

/** Komunita → Výzvy: moje + pozvánky, výzvy přátel, veřejné */
export function ChallengesSection({ onMsg }: { onMsg: (m: string) => void }) {
  const { on } = useModules();
  const { data, error, loading, reload } = useLoad(async () => {
    const [mine, friends, pub] = await Promise.all([listGroupChallenges('mine'), listGroupChallenges('friends'), listGroupChallenges('public')]);
    return { mine, friends, pub };
  }, []);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return loading ? <Loading /> : null;
  const changed = (m: string) => { onMsg(m); reload(); };
  const invites = data.mine.filter(c => c.my_status === 'invited');
  const mine = data.mine.filter(c => c.my_status === 'joined');
  return (
    <View>
      {on.gamification && <SeasonsSection />}
      <Button kind="primary" title={tx('+ Nová výzva')} onPress={() => router.push('/group-challenge-new')} style={{ alignSelf: 'flex-start', marginBottom: 12 }} />
      {invites.length > 0 && <><H2>{tx('Pozvánky · {n}', { n: invites.length })}</H2>{invites.map(c => <GcCard key={c.id} c={c} onChanged={changed} />)}</>}
      <H2>{tx('Moje výzvy')}</H2>
      {mine.length === 0
        ? <P muted small>{tx('Zatím žádná. Založ výzvu a pozvi přátele, nebo se přidej k některé níž.')}</P>
        : mine.map(c => <GcCard key={c.id} c={c} onChanged={changed} />)}
      {data.friends.length > 0 && <><H2>{tx('Výzvy přátel')}</H2>{data.friends.map(c => <GcCard key={c.id} c={c} onChanged={changed} />)}</>}
      {data.pub.length > 0 && <><H2>{tx('Veřejné výzvy')}</H2>{data.pub.map(c => <GcCard key={c.id} c={c} onChanged={changed} />)}</>}
      <P small muted style={{ marginTop: 12 }}>
        {tx('Za splněnou výzvu dostaneš +50 XP, když trvala aspoň 7 dní a byli jste v ní aspoň dva.')}
      </P>
    </View>
  );
}

/** Komunita → Žebříček: dobrovolná účast (Nikde / Přátelé / Celá Posilka), období a kategorie */
/** Řádky žebříčku (pořadí, postava, jméno, hodnota); můj řádek oranžově */
export function RankRows({ rows, category }: { rows: RankRow[]; category: RankCategory }) {
  return <>{rows.map(r => (
    <Pressable key={r.user_id} onPress={() => router.push({ pathname: '/person/[id]', params: { id: r.user_id } })} accessibilityRole="button">
      <Row style={{ borderTopWidth: 1, borderColor: colors.line, paddingVertical: 8, gap: 10,
        backgroundColor: r.me ? colors.accentSoft : 'transparent', paddingHorizontal: r.me ? 10 : 0, borderRadius: r.me ? 10 : 0 }}>
        <Text style={{ fontFamily: fonts.display, fontSize: 28, width: 40, color: colors.ink }}>{r.rank}</Text>
        <PersonAvatar name={r.name} path={r.avatar} size={36} id={r.user_id} />
        <View style={{ flex: 1 }}>
          <P bold numberOfLines={1}>{r.name}{r.me ? tx(' (ty)') : ''}</P>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <P small muted={!r.me}>@{r.nick}</P>
            <TitleTag titleKey={r.title} />
          </View>
        </View>
        <Text style={{ fontFamily: fonts.display, fontSize: 20, color: colors.ink }}>{rankValue(category, r.value)}</Text>
      </Row>
    </Pressable>
  ))}</>;
}

export function RankingSection() {
  const me = useMe();
  const { refreshProfile } = useAuth();
  const [where, setWhere] = useState<'off' | RankScope>(me.ranking ?? 'off');
  const [scope, setScope] = useState<RankScope>('friends');
  const [period, setPeriod] = useState<RankPeriod>('week');
  const [category, setCategory] = useState<RankCategory>('xp');
  const [err, setErr] = useState<string | null>(null);
  const { data, error, loading, reload } = useLoad(
    () => (where === 'off' ? Promise.resolve([]) : getRanking(scope, period, category)), [where, scope, period, category]);

  async function changeWhere(v: 'off' | RankScope) {
    setErr(null);
    try { await setRanking(v); setWhere(v); if (v !== 'public') setScope('friends'); await refreshProfile(); }
    catch (e) { setErr(errorText(e)); }
  }
  const cat = RANK_CATEGORIES.find(c => c.value === category)!;

  return (
    <View>
      <Chips label={tx('Kde chci být v žebříčku')} value={where} onChange={changeWhere}
        options={[{ value: 'off', label: tx('Nikde') }, { value: 'friends', label: tx('Přátelé') }, { value: 'public', label: tx('Celá Posilka') }]} />
      <P small muted style={{ marginTop: -4, marginBottom: 10 }}>
        {where === 'off' ? tx('Žebříček uvidíš, až se do něj přidáš. Ostatní uvidí jen tvé jméno, přezdívku a číslo v žebříčku – váhu ani jídlo ne.')
          : where === 'friends' ? tx('Vidí tě jen přátelé, kteří jsou taky v žebříčku.')
          : tx('Vidí tě všichni v komunitě, kteří jsou v žebříčku celé Posilky.')}
      </P>
      <Flash text={err} kind="bad" />
      {where !== 'off' && <>
        {where === 'public' && <Chips options={[{ value: 'friends', label: tx('Přátelé') }, { value: 'public', label: tx('Celá Posilka') }]} value={scope} onChange={setScope} />}
        <Chips options={[{ value: 'week', label: tx('Tento týden') }, { value: 'month', label: tx('Tento měsíc') }, { value: 'season', label: tx('Sezóna') }]} value={period} onChange={setPeriod} />
        <Chips options={RANK_CATEGORIES.map(c => ({ value: c.value, label: c.label }))} value={category} onChange={setCategory} />
        <P small muted style={{ marginTop: -4, marginBottom: 8 }}>{cat.hint}</P>
        {error ? <ErrorBox error={error} onRetry={reload} /> : !data ? (loading ? <Loading /> : null) : data.length === 0 ? (
          <Empty>{period === 'season' ? tx('Sezónní žebříček je pro účastníky běžící sezóny – přidej se v Komunitě → Výzvy.')
            : category === 'progress' ? tx('Zlepšení se počítá, když máš tréninky v tomto i minulém období.') : tx('Zatím tu nikdo není.')}</Empty>
        ) : <RankRows rows={data} category={category} />}
        {where === 'friends' && <P small muted style={{ marginTop: 10 }}>{tx('Celou Posilku uvidíš, když se do ní přidáš.')}</P>}
      </>}
    </View>
  );
}
