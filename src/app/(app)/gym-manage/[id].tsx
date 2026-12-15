import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { GymNewsList, NewsComposer, TeamManager, VerifiedBadge } from '@/components/Clubs';
import { ModuleOff } from '@/components/ModuleOff';
import { Button, Empty, ErrorBox, Field, Flash, H1, H2, Loading, P, Screen, Tabs } from '@/components/ui';
import { gymNewsList, gymOfficial, gymProfileSave, gymTeam, type GymOfficial, type ProfileFields } from '@/lib/clubs';
import { useLoad } from '@/lib/data';
import { gymAddress, gymDetail } from '@/lib/gyms';
import { tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';
import { errorText } from '@/lib/supabase';

const KEYS = ['description', 'opening_hours', 'prices', 'phone', 'email', 'website', 'instagram', 'facebook'] as const;
const empty = (o: GymOfficial | null): ProfileFields =>
  Object.fromEntries(KEYS.map(k => [k, o?.[k] ?? null])) as ProfileFields;

type Tab = 'profil' | 'novinky' | 'tym';
const TABS: Tab[] = ['profil', 'novinky', 'tym'];

/** Moje posilovna (majitel a správce): oficiální profil, novinky, tým. `?tab=novinky|tym` otevře rovnou danou část. */
export default function GymManageScreen() {
  const { id, tab: tabParam } = useLocalSearchParams<{ id: string; tab?: string }>();
  const { on } = useModules();
  const [tab, setTab] = useState<Tab>(TABS.includes(tabParam as Tab) ? tabParam as Tab : 'profil');
  const { data, error, reload } = useLoad(async () => {
    const [g, s, team, news] = await Promise.all([gymDetail(id), gymOfficial(id), gymTeam(id), gymNewsList(id)]);
    return { g, s, team, news };
  }, [id]);
  if (!on.social || !on.clubs) return <ModuleOff text={tx('Účty posiloven teď nejsou zapnuté.')} />;
  if (error) return <Screen edges={['bottom']}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!data) return <Screen edges={['bottom']}><Loading /></Screen>;
  const { g, s, team, news } = data;
  if (s.my_role !== 'owner' && s.my_role !== 'manager') {
    return <Screen edges={['bottom']}><Empty>{tx('Tuhle posilovnu nespravuješ.')}</Empty></Screen>;
  }
  const label = (t: Tab) => t === 'profil' ? tx('Profil') : t === 'novinky' ? tx('Novinky') : tx('Tým');
  return (
    <Screen edges={['bottom']} onRefresh={reload}>
      <H1>{g.name}</H1>
      {gymAddress(g) ? <P muted>{gymAddress(g)}</P> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6, marginBottom: 10 }}>
        <VerifiedBadge />
        {s.official?.company ? <P small muted style={{ flexShrink: 1 }}>{s.official.company} · {tx('IČO {ico}', { ico: s.official.ico ?? '' })}</P> : null}
      </View>
      <Tabs options={TABS.map(t => ({ value: t, label: label(t) }))} value={tab} onChange={setTab} />
      {tab === 'profil' && <Editor key={id} id={id} o={s.official} osmHours={g.opening_hours} osmWeb={g.website} onSaved={reload} />}
      {tab === 'novinky' && <>
        <H2>{tx('Nová novinka')}</H2>
        <NewsComposer gymId={id} onDone={reload} />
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
      <P small muted style={{ marginTop: 14 }}>{tx('Rozvrh lekcí, členové a permanentky přibudou v dalších verzích.')}</P>
    </View>
  );
}
