import Ionicons from '@expo/vector-icons/Ionicons';
import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { HomeRow } from '@/components/HomeRow';
import { PersonAvatar } from '@/components/Media';
import { ReportHomeRow } from '@/components/GymReport';
import { IssuesWaitingRow } from '@/components/Issues';
import { PtWaitingRow } from '@/components/PersonalTraining';
import { TrialRiskWaitingRows } from '@/components/Trial';
import { roleLabel, VerifiedBadge } from '@/components/Clubs';
import { Button, Chips, ErrorBox, H1, H2, Kicker, Loading, P, Screen, Stats } from '@/components/ui';
import { useAdmin } from '@/lib/admin';
import { gymDashboard, type GymDashboard } from '@/lib/clubs';
import { useLoad } from '@/lib/data';
import { dayOffset, fmtDate, fmtNum, fmtShort, fmtTime } from '@/lib/format';
import { tn, tx } from '@/lib/i18n';
import { box, colors, fonts, radius } from '@/theme';

type IconName = keyof typeof Ionicons.glyphMap;
const manage = (id: string, tab: string): Href => ({ pathname: '/gym-manage/[id]', params: { id, tab } });

/** Výběr posilovny v Režimu Posilovna (jen když jich spravuješ víc) */
export function GymPicker() {
  const { gyms, gym, setGym } = useAdmin();
  if (gyms.length < 2 || !gym) return null;
  return <Chips options={gyms.map(g => ({ value: g.id, label: g.name }))} value={gym.id} onChange={setGym} />;
}

/**
 * Přehled v Režimu Posilovna: dnešní vstupy, členové, co čeká (žádosti, končící permanentky, pozvánky, novinky),
 * dnešní lekce, běžící výzvy a rozcestník správy. Trenér posilovny vidí vstupy, lekce a výzvy.
 */
export function GymHome() {
  const { gym } = useAdmin();
  const { data, error, loading, reload } = useLoad(() => (gym ? gymDashboard(gym.id) : Promise.resolve(null)), [gym?.id]);
  if (!gym) return null;
  if (error) return <Screen><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!data) return <Screen><Loading /></Screen>;
  return (
    <Screen onRefresh={reload} refreshing={loading}>
      <Kicker>{tx('Režim Posilovna')} · {roleLabel(data.role)}</Kicker>
      <H1>{data.gym.name}</H1>
      <View style={{ marginBottom: 10 }}><VerifiedBadge test={gym.test} /></View>
      <GymPicker />
      <Stats items={[
        { value: fmtNum(data.visits_today), label: tx('Dnes přišlo') },
        { value: fmtNum(data.visits_week), label: tx('Za 7 dní') },
        { value: fmtNum(data.members), label: tx('Členů') },
      ]} />
      <Button kind="primary" block title={tx('Načíst kartu u vstupu')} style={{ marginTop: 12, marginBottom: 12 }}
        onPress={() => router.push({ pathname: '/gym-checkin/[id]', params: { id: data.gym.id } })} />
      <Waiting d={data} />
      <Today d={data} />
      <ManageTiles d={data} />
    </Screen>
  );
}

/** Co čeká na tým: jeden řádek na věc, klepnutí vede rovnou tam */
function Waiting({ d }: { d: GymDashboard }) {
  const [open, setOpen] = useState(false);
  const id = d.gym.id;
  const staleNews = !d.last_news || d.last_news < dayOffset(-14);
  return <>
    {d.pending && d.pending.length > 0 && (
      <HomeRow icon="person-add" accent testID="gm-pending" title={tn(d.pending.length, '{n} žádost o členství|{n} žádosti o členství|{n} žádostí o členství')}
        sub={d.pending.slice(0, 3).map(p => p.name).join(', ')} onPress={() => router.push(manage(id, 'clenove'))} />
    )}
    {d.expiring && d.expiring.length > 0 && (
      <HomeRow icon="card" testID="gm-expiring" title={tn(d.expiring.length, 'Končí {n} permanentka|Končí {n} permanentky|Končí {n} permanentek')}
        sub={d.expiring.slice(0, 3).map(x => x.name).join(', ')} expanded={open} onPress={() => setOpen(o => !o)}>
        {d.expiring.map(x => (
          <Pressable key={`${x.id}-${x.title}`} onPress={() => router.push({ pathname: '/gym-member', params: { gym: id, user: x.id } })} accessibilityRole="button"
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 8, borderTopWidth: 1, borderColor: colors.lineSoft }}>
            <PersonAvatar name={x.name} path={x.avatar} id={x.id} size={30} />
            <View style={{ flex: 1 }}>
              <P bold numberOfLines={1}>{x.name}</P>
              <P small muted>{x.title} · {x.kind === 'time' && x.valid_until ? tx('platí do {d}', { d: fmtShort(x.valid_until) }) : tx('poslední vstup')}</P>
            </View>
          </Pressable>
        ))}
      </HomeRow>
    )}
    {d.invites != null && d.invites > 0 && (
      <HomeRow icon="mail" title={tn(d.invites, '{n} pozvánka do týmu čeká|{n} pozvánky do týmu čekají|{n} pozvánek do týmu čeká')}
        sub={tx('Pozvaný ji přijme v aplikaci.')} onPress={() => router.push(manage(id, 'tym'))} />
    )}
    {d.join_code === null && d.role !== 'trainer' && (
      <HomeRow icon="qr-code" title={tx('QR posilovny pro nové členy')} sub={tx('Vytvoř kód a vytiskni ho na recepci.')} onPress={() => router.push(manage(id, 'clenove'))} />
    )}
    {d.role !== 'trainer' && staleNews && (
      <HomeRow icon="megaphone" title={tx('Napiš novinku')}
        sub={d.last_news ? tx('Poslední novinka {d}.', { d: fmtDate(d.last_news) }) : tx('Lidé z posilovny dostanou upozornění.')}
        onPress={() => router.push(manage(id, 'novinky'))} />
    )}
    <TrialRiskWaitingRows gymId={id} />
    <PtWaitingRow gymId={id} />
    <IssuesWaitingRow gymId={id} />
    <ReportHomeRow gymId={id} />
  </>;
}

/** Dnešní lekce, běžící výzvy a poslední vstupy */
function Today({ d }: { d: GymDashboard }) {
  const id = d.gym.id;
  return <>
    <H2>{tx('Dnes v rozvrhu')}</H2>
    {d.sessions_today.length === 0
      ? <P small muted>{tx('Dnes žádná lekce.')}</P>
      : d.sessions_today.map(s => (
        <HomeRow key={s.id} icon={s.cancelled ? 'close-circle' : 'calendar'} testID="gm-session"
          title={`${fmtTime(s.starts_at)} · ${s.title}`}
          sub={s.cancelled ? tx('zrušeno') : [`${s.booked}/${s.capacity}`, s.waitlist ? tn(s.waitlist, '{n} náhradník|{n} náhradníci|{n} náhradníků') : null,
            s.trainer?.name, s.room].filter(Boolean).join(' · ')}
          onPress={() => router.push({ pathname: '/class/[id]', params: { id: s.id } })} />
      ))}
    {d.challenges.length > 0 && <>
      <H2>{tx('Běžící výzvy')}</H2>
      {d.challenges.map(c => (
        <HomeRow key={c.id} icon="trophy" title={c.title}
          sub={[tn(c.participants, '{n} účastník|{n} účastníci|{n} účastníků'), tx('do {d}', { d: fmtShort(c.ends_on) })].join(' · ')}
          onPress={() => router.push({ pathname: '/gym-challenge/[id]', params: { id: c.id } })} />
      ))}
    </>}
    <H2>{tx('Dnes přišli')}</H2>
    {d.last_visits.length === 0 ? <P small muted>{tx('Dnes zatím nikdo.')}</P> : d.last_visits.map((v, i) => (
      <View key={`${v.id}-${i}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 }} testID="gm-visit">
        <PersonAvatar name={v.name} path={v.avatar} id={v.id} size={30} />
        <P bold style={{ flex: 1 }} numberOfLines={1}>{v.name}</P>
        <P small muted>{[fmtTime(v.at), v.pass].filter(Boolean).join(' · ')}</P>
      </View>
    ))}
    {d.visits_today > d.last_visits.length && (
      <Button small title={tx('Všechny dnešní vstupy')} onPress={() => router.push({ pathname: '/gym-checkin/[id]', params: { id } })} style={{ alignSelf: 'flex-start', marginTop: 4 }} />
    )}
  </>;
}

/** Rozcestník správy posilovny (trenér jen svoje části) */
function ManageTiles({ d }: { d: GymDashboard }) {
  const id = d.gym.id;
  const trainer = d.role === 'trainer';
  const tiles: { key: string; icon: IconName; label: string; href: Href }[] = [
    ...(trainer ? [] : [{ key: 'profil', icon: 'business' as IconName, label: tx('Profil'), href: manage(id, 'profil') }]),
    { key: 'clenove', icon: 'people', label: tx('Členové'), href: manage(id, 'clenove') },
    { key: 'rozvrh', icon: 'calendar', label: tx('Rozvrh'), href: manage(id, 'rozvrh') },
    { key: 'treninky', icon: 'person', label: tx('Tréninky'), href: manage(id, 'treninky') },
    { key: 'vyzvy', icon: 'trophy', label: tx('Výzvy'), href: manage(id, 'vyzvy') },
    ...(trainer ? [] : [
      { key: 'novinky', icon: 'megaphone' as IconName, label: tx('Novinky'), href: manage(id, 'novinky') },
      { key: 'tym', icon: 'id-card' as IconName, label: tx('Tým'), href: manage(id, 'tym') },
    ]),
    { key: 'statistiky', icon: 'stats-chart', label: tx('Statistiky'), href: { pathname: '/gym-stats/[id]', params: { id } } },
    ...(trainer ? [] : [{ key: 'souhrn', icon: 'document-text' as IconName, label: tx('Souhrn'), href: { pathname: '/gym-report/[id]', params: { id } } as Href }]),
    { key: 'verejne', icon: 'eye', label: tx('Jak nás vidí'), href: { pathname: '/gym/[id]', params: { id } } },
  ];
  return <>
    <H2>{tx('Správa posilovny')}</H2>
    <View style={{ ...box, flexDirection: 'row', flexWrap: 'wrap', paddingVertical: 6, marginBottom: 10 }} testID="gm-tiles">
      {tiles.map(it => (
        <Pressable key={it.key} onPress={() => router.push(it.href)} accessibilityRole="button" accessibilityLabel={it.label} testID={`gm-${it.key}`}
          style={({ pressed }) => [{ width: '25%', alignItems: 'center', paddingVertical: 8, paddingHorizontal: 2, borderRadius: radius.md }, pressed && { backgroundColor: colors.surface2 }]}>
          <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={it.icon} size={22} color={colors.ink} />
          </View>
          <Text numberOfLines={1} style={{ fontFamily: fonts.bodySemi, fontSize: 12, color: colors.ink, marginTop: 4 }}>{it.label}</Text>
        </Pressable>
      ))}
    </View>
  </>;
}

/** Řádek „Přepnout na Režim Posilovna“ (Moje posilovna, Nastavení) – jen ověřená posilovna se zapnutým modulem */
export function GymModeRow({ gymId }: { gymId?: string }) {
  const { gyms, mode, setMode, setGym } = useAdmin();
  const g = gymId ? gyms.find(x => x.id === gymId) : gyms[0];
  if (!g) return null;
  if (mode === 'gym') {
    return <HomeRow icon="barbell" title={tx('Přepnout na Režim Sportovec')} sub={tx('Tvoje tréninky, jídlo, odznaky a komunita.')} testID="gym-mode-row"
      onPress={() => setMode('athlete')} />;
  }
  return <HomeRow icon="business" accent title={tx('Přepnout na Režim Posilovna')} testID="gym-mode-row"
    sub={tx('Přehled pro recepci: vstupy, členové, lekce a výzvy na jednom místě.')}
    onPress={() => { setGym(g.id); setMode('gym'); router.navigate('/'); }} />;
}
