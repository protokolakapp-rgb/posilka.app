import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { Bar } from '@/components/AdminAnalytics';
import { HomeRow } from '@/components/HomeRow';
import { ModuleOff } from '@/components/ModuleOff';
import { NetworkScope } from '@/components/Network';
import { Card, Chips, ErrorBox, H1, H2, Kicker, Loading, P, Row, Screen, Stats } from '@/components/ui';
import { gymAttendanceStats, gymStats, type GymStats, type GymStatsDays } from '@/lib/clubs';
import { useLoad } from '@/lib/data';
import { fmtNum, fmtShort, weekdayShort } from '@/lib/format';
import { tn, tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';
import { colors, fonts } from '@/theme';

const manage = (id: string, tab: string, audience?: string): Href => ({ pathname: '/gym-manage/[id]', params: audience ? { id, tab, audience } : { id, tab } });
const pct = (n: number, of: number) => (of > 0 ? `${Math.round((100 * n) / of)} %` : '–');
/** hodiny v tabulce „Kdy je plno“ (dřív a později se ukáže jen, když tam někdo přišel) */
const H_FROM = 6, H_TO = 22;

/**
 * Statistiky posilovny pro tým ověřené posilovny: návštěvnost (kdy je plno), členové, permanentky, lekce, výzvy.
 * Jen souhrnná čísla, žádná jména členů. Trenér posilovny vidí jen svoje lekce a nevidí permanentky.
 */
export default function GymStatsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { on } = useModules();
  const [days, setDays] = useState<GymStatsDays>(30);
  const [network, setNetwork] = useState(false);
  const { data, error, loading, reload } = useLoad(() => gymStats(id, days, network), [id, days, network]);
  if (!on.social || !on.clubs) return <ModuleOff text={tx('Účty posiloven teď nejsou zapnuté.')} />;
  return (
    <Screen edges={['bottom']} onRefresh={reload} refreshing={loading}>
      <Kicker>{tx('Statistiky')}</Kicker>
      <H1>{data?.gym ?? ' '}</H1>
      <NetworkScope gymId={id} value={network} onChange={setNetwork} />
      <Chips options={[{ value: '7', label: tx('7 dní') }, { value: '30', label: tx('30 dní') }, { value: '90', label: tx('90 dní') }]}
        value={String(days)} onChange={v => setDays(Number(v) as GymStatsDays)} />
      {error ? <ErrorBox error={error} onRetry={reload} /> : !data ? <Loading /> : (
        <View testID="gym-stats">
          <P small muted style={{ marginTop: 6 }}>
            {tx('Od {d} · jen souhrnná čísla ze vstupů, členství a rezervací, bez jmen.', { d: fmtShort(data.since) })}
            {data.network ? ` ${tx('Celá síť: {b}, každý člověk se počítá jednou.', { b: tn(data.branches ?? 0, '{n} pobočka|{n} pobočky|{n} poboček') })}` : ''}
          </P>
          <Visits s={data} />
          <Members s={data} id={id} />
          {data.passes && <Passes s={data} id={id} />}
          <Classes s={data} id={id} />
          <Attendance id={id} days={days} network={network} />
          <Challenges s={data} id={id} />
          {data.role !== 'trainer' && (
            <HomeRow icon="document-text" title={tx('Měsíční souhrn a export do CSV')} sub={tx('Celý měsíc proti předchozímu, sdílení a soubor pro Excel.')}
              onPress={() => router.push({ pathname: '/gym-report/[id]', params: { id } })} />
          )}
        </View>
      )}
    </Screen>
  );
}

function Visits({ s }: { s: GymStats }) {
  const v = s.visits;
  const max = Math.max(1, ...v.daily.map(d => d.n));
  const change = v.prev > 0 ? Math.round((100 * (v.total - v.prev)) / v.prev) : null;
  return (
    <>
      <H2>{tx('Návštěvnost')}</H2>
      <Stats items={[
        { value: fmtNum(v.total), label: tx('Vstupů') },
        { value: fmtNum(v.people), label: tx('Různých lidí') },
        { value: change == null ? '–' : `${change > 0 ? '+' : ''}${change} %`, label: tx('Proti předchozím') },
      ]} />
      <Card style={{ marginTop: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: 64, gap: s.days > 30 ? 1 : 2 }}
          accessibilityLabel={tx('Vstupy po dnech')}>
          {v.daily.map(d => (
            <View key={d.day} style={{ flex: 1, height: Math.max(2, (d.n / max) * 64), borderTopLeftRadius: 2, borderTopRightRadius: 2,
              backgroundColor: d.n ? colors.accent : colors.surface2 }} />
          ))}
        </View>
        <Row style={{ justifyContent: 'space-between', marginTop: 4 }}>
          <P small muted>{fmtShort(v.daily[0].day)}</P>
          <P small muted>{tx('nejvíc {n} za den', { n: max })}</P>
          <P small muted>{fmtShort(v.daily[v.daily.length - 1].day)}</P>
        </Row>
      </Card>
      <Heat s={s} />
    </>
  );
}

/** Kdy je plno: dny v týdnu × hodiny, sytější = víc vstupů */
function Heat({ s }: { s: GymStats }) {
  const heat = s.visits.heat;
  if (heat.length === 0) return null;
  const from = Math.min(H_FROM, ...heat.map(c => c.h)), to = Math.max(H_TO, ...heat.map(c => c.h));
  const hours = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const max = Math.max(1, ...heat.map(c => c.n));
  const cell = (wd: number, h: number) => heat.find(c => c.wd === wd && c.h === h)?.n ?? 0;
  const top = heat.reduce((a, c) => (c.n > a.n ? c : a), heat[0]);
  const quiet = [1, 2, 3, 4, 5, 6, 7].reduce((a, w) => (s.visits.by_weekday[w - 1] < s.visits.by_weekday[a - 1] ? w : a), 1);
  return (
    <Card style={{ marginTop: 8 }}>
      <View testID="gym-heat">
        <P small bold style={{ marginBottom: 6 }}>{tx('Kdy je plno')}</P>
        {[1, 2, 3, 4, 5, 6, 7].map(wd => (
          <View key={wd} style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 2 }}>
            <Text style={{ width: 24, fontFamily: fonts.bodySemi, fontSize: 11, color: colors.muted }}>{weekdayShort(wd)}</Text>
            {hours.map(h => {
              const n = cell(wd, h);
              return <View key={h} style={{ flex: 1, height: 16, marginHorizontal: 1, borderRadius: 3,
                backgroundColor: n ? colors.accent : colors.surface2, opacity: n ? 0.25 + 0.75 * (n / max) : 1 }} />;
            })}
          </View>
        ))}
        <View style={{ flexDirection: 'row', marginLeft: 24 }}>
          {hours.map(h => (
            <Text key={h} style={{ flex: 1, textAlign: 'center', fontSize: 9, color: colors.muted, fontFamily: fonts.body }}>
              {h % 3 === 0 ? h : ''}
            </Text>
          ))}
        </View>
        <P small muted style={{ marginTop: 6 }}>
          {tx('Nejvíc plno: {d} kolem {h}:00 · nejklidnější den: {q}', { d: weekdayShort(top.wd), h: top.h, q: weekdayShort(quiet) })}
        </P>
      </View>
    </Card>
  );
}

function Members({ s, id }: { s: GymStats; id: string }) {
  const m = s.members;
  const maxW = Math.max(1, ...m.weeks.map(w => Math.max(w.joined, w.ended)));
  return (
    <>
      <H2>{tx('Členové')}</H2>
      <Stats items={[
        { value: fmtNum(m.active), label: tx('Aktivních') },
        { value: `+${fmtNum(m.joined)}`, label: tx('Nových') },
        { value: `−${fmtNum(m.ended)}`, label: tx('Odešlo') },
      ]} />
      {m.pending > 0 && (
        <HomeRow icon="person-add" accent title={tn(m.pending, '{n} žádost o členství|{n} žádosti o členství|{n} žádostí o členství')}
          sub={tx('Čekají na schválení.')} onPress={() => router.push(manage(id, 'clenove'))} />
      )}
      <Card style={{ marginTop: 8 }}>
        <View testID="gym-freq">
          <P small bold style={{ marginBottom: 8 }}>{tx('Jak často chodí (vstupy za 30 dní)')}</P>
          <Bar label={tx('8 a víc')} n={m.freq.high} of={m.active} />
          <Bar label={tx('4–7')} n={m.freq.mid} of={m.active} />
          <Bar label={tx('1–3')} n={m.freq.low} of={m.active} />
          <Bar label={tx('Nepřišli')} n={m.freq.none} of={m.active}
            hint={m.freq.none > 0 && s.role !== 'trainer' ? tx('Pošli novinku jen jim, nebo zapni připomínku „Chybíš nám“ v Členové.') : undefined} />
        </View>
      </Card>
      {m.freq.none > 0 && s.role !== 'trainer' && (
        <HomeRow icon="megaphone" title={tx('Napiš novinku')} sub={tn(m.freq.none, '{n} člen 30 dní nepřišel|{n} členové 30 dní nepřišli|{n} členů 30 dní nepřišlo')}
          onPress={() => router.push(manage(id, 'novinky', 'inactive'))} />
      )}
      <Card style={{ marginTop: 8 }}>
        <P small bold style={{ marginBottom: 6 }}>{tx('Příchody a odchody po týdnech')}</P>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: 48, gap: 4 }} accessibilityLabel={tx('Noví a odešlí členové za 12 týdnů')}>
          {m.weeks.map(w => (
            <View key={w.week} style={{ flex: 1, flexDirection: 'row', alignItems: 'flex-end', gap: 1, height: 48 }}>
              <View style={{ flex: 1, height: Math.max(2, (w.joined / maxW) * 48), backgroundColor: w.joined ? colors.accent : colors.surface2, borderRadius: 2 }} />
              <View style={{ flex: 1, height: Math.max(2, (w.ended / maxW) * 48), backgroundColor: w.ended ? colors.muted : colors.surface2, borderRadius: 2 }} />
            </View>
          ))}
        </View>
        <P small muted style={{ marginTop: 6 }}>{tx('12 týdnů. Oranžově noví, šedě odešlí.')}</P>
      </Card>
    </>
  );
}

function Passes({ s, id }: { s: GymStats; id: string }) {
  const p = s.passes!;
  return (
    <>
      <H2>{tx('Permanentky')}</H2>
      <Stats items={[
        { value: fmtNum(p.active_time), label: tx('Časových') },
        { value: fmtNum(p.active_entries), label: tx('Vstupových') },
        { value: fmtNum(p.expiring), label: tx('Končí do 14 dní') },
      ]} />
      <P small muted style={{ marginTop: 6 }}>
        {tx('Zapsáno za období: {n} · vstupů na permanentku: {v} z {t}', { n: p.sold, v: p.visits_with_pass, t: s.visits.total })}
      </P>
      {p.no_pass > 0 && (
        <HomeRow icon="card" title={tn(p.no_pass, '{n} člen bez permanentky|{n} členové bez permanentky|{n} členů bez permanentky')}
          sub={tx('Aktivní členství, ale žádná platná permanentka.')} onPress={() => router.push(manage(id, 'clenove'))} />
      )}
    </>
  );
}

function Classes({ s, id }: { s: GymStats; id: string }) {
  const c = s.classes;
  return (
    <>
      <H2>{s.role === 'trainer' ? tx('Moje lekce') : tx('Lekce')}</H2>
      {c.held === 0 && c.cancelled === 0 ? (
        <HomeRow icon="calendar" title={tx('Za tohle období žádná lekce neproběhla')} sub={tx('Rozvrh nastavíš v Moje posilovna.')}
          onPress={() => router.push(manage(id, 'rozvrh'))} />
      ) : <>
        <Stats items={[
          { value: fmtNum(c.held), label: tx('Proběhlo') },
          { value: c.occupancy == null ? '–' : `${c.occupancy} %`, label: tx('Obsazenost') },
          { value: fmtNum(c.full), label: tx('Plných') },
        ]} />
        <P small muted style={{ marginTop: 6 }}>
          {tx('Přihlášek: {b} · náhradníků: {w} · zrušených termínů: {x}', { b: c.booked, w: c.waitlist, x: c.cancelled })}
        </P>
        {c.list.length > 0 && (
          <Card style={{ marginTop: 8 }}>
            <View testID="gym-class-stats">
              {c.list.map(l => (
                <View key={l.class_id} style={{ marginBottom: 10 }}>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <P small bold numberOfLines={1} style={{ flex: 1 }}>{l.title}{l.trainer ? ` · ${l.trainer}` : ''}</P>
                    <P small bold>{l.occupancy == null ? '–' : `${l.occupancy} %`}</P>
                  </Row>
                  <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.surface2, marginTop: 3, overflow: 'hidden' }}>
                    <View style={{ width: `${Math.min(100, l.occupancy ?? 0)}%`, height: 8, borderRadius: 4, backgroundColor: colors.accent }} />
                  </View>
                  <P small muted style={{ marginTop: 2 }}>
                    {[tn(l.held, '{n} termín|{n} termíny|{n} termínů'), l.full ? tn(l.full, '{n} plný|{n} plné|{n} plných') : null,
                      l.waitlist ? tn(l.waitlist, '{n} náhradník|{n} náhradníci|{n} náhradníků') : null].filter(Boolean).join(' · ')}
                  </P>
                </View>
              ))}
              {c.list.some(l => (l.waitlist ?? 0) > 0) && (
                <P small muted>{tx('Lekce s náhradníky by unesly víc míst nebo další termín.')}</P>
              )}
            </View>
          </Card>
        )}
      </>}
    </>
  );
}

/** Docházka na proběhlých lekcích: přišli, absence, nezapsáno; po lekcích; rada zapnout pravidlo nebo dopsat docházku */
function Attendance({ id, days, network }: { id: string; days: GymStatsDays; network: boolean }) {
  const { data: a } = useLoad(() => gymAttendanceStats(id, days, network), [id, days, network]);
  if (!a || a.came + a.noshow + a.unmarked === 0) return null;
  const marked = a.came + a.noshow;
  return (
    <Card style={{ marginTop: 8 }}>
      <View testID="gym-attendance">
        <P small bold style={{ marginBottom: 6 }}>{tx('Docházka')}</P>
        <Stats items={[
          { value: a.rate == null ? '–' : `${a.rate} %`, label: tx('Přišlo') },
          { value: fmtNum(a.noshow), label: tx('Absencí') },
          { value: fmtNum(a.unmarked), label: tx('Nezapsáno') },
        ]} />
        {a.list.filter(l => l.came + l.noshow > 0).map(l => (
          <Bar key={l.class_id} label={l.title} n={l.noshow} of={l.came + l.noshow}
            hint={l.unmarked ? tn(l.unmarked, '{n} přihláška bez docházky|{n} přihlášky bez docházky|{n} přihlášek bez docházky') : undefined} />
        ))}
        {marked > 0 && <P small muted>{tx('Pruh = podíl absencí ze zapsané docházky.')}</P>}
        {a.unmarked > 0 && <P small muted style={{ marginTop: 4 }}>{tx('Docházku doplníš v detailu lekce, kdo načte kartu u vstupu, má ji zapsanou sám.')}</P>}
      </View>
      {a.can_edit && a.rule == null && a.noshow >= 3 && (
        <HomeRow icon="alert-circle" title={tx('Zapni pravidlo proti absencím')} sub={tx('Kdo se často přihlásí a nepřijde, na chvíli se nebude moct přihlašovat.')}
          onPress={() => router.push(manage(id, 'rozvrh'))} />
      )}
    </Card>
  );
}

function Challenges({ s, id }: { s: GymStats; id: string }) {
  const c = s.challenges;
  return (
    <>
      <H2>{tx('Výzvy')}</H2>
      {c.count === 0 ? (
        <HomeRow icon="trophy" title={tx('Za tohle období žádná výzva')} sub={tx('Výzva přivede lidi zpátky do posilovny.')}
          onPress={() => router.push(manage(id, 'vyzvy'))} />
      ) : (
        <View testID="gym-challenge-stats">
          <P small>
            {tx('{c} · zapojilo se {p} lidí, splnilo {d} ({r}).', {
              c: tn(c.count, '{n} výzva|{n} výzvy|{n} výzev'), p: c.people, d: c.completed, r: pct(c.completed, c.people),
            })}
          </P>
        </View>
      )}
    </>
  );
}
