import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { VerifiedBadge } from '@/components/Clubs';
import { ModuleOff } from '@/components/ModuleOff';
import { Button, Empty, ErrorBox, Field, Flash, H1, H2, Loading, P, Screen } from '@/components/ui';
import { gymOfficial, gymProfileSave, type GymOfficial, type ProfileFields } from '@/lib/clubs';
import { useLoad } from '@/lib/data';
import { gymAddress, gymDetail } from '@/lib/gyms';
import { tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';
import { errorText } from '@/lib/supabase';

const KEYS = ['description', 'opening_hours', 'prices', 'phone', 'email', 'website', 'instagram', 'facebook'] as const;
const empty = (o: GymOfficial | null): ProfileFields =>
  Object.fromEntries(KEYS.map(k => [k, o?.[k] ?? null])) as ProfileFields;

/** Moje posilovna: oficiální profil, který vidí všichni v detailu posilovny (majitel a správce) */
export default function GymManageScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { on } = useModules();
  const { data, error, reload } = useLoad(async () => {
    const [g, s] = await Promise.all([gymDetail(id), gymOfficial(id)]);
    return { g, s };
  }, [id]);
  if (!on.social || !on.clubs) return <ModuleOff text={tx('Účty posiloven teď nejsou zapnuté.')} />;
  if (error) return <Screen edges={['bottom']}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!data) return <Screen edges={['bottom']}><Loading /></Screen>;
  const { g, s } = data;
  if (s.my_role !== 'owner' && s.my_role !== 'manager') {
    return <Screen edges={['bottom']}><Empty>{tx('Tuhle posilovnu nespravuješ.')}</Empty></Screen>;
  }
  return <Editor key={id} id={id} name={g.name} addr={gymAddress(g)} o={s.official} osmHours={g.opening_hours} osmWeb={g.website} onSaved={reload} />;
}

function Editor({ id, name, addr, o, osmHours, osmWeb, onSaved }: {
  id: string; name: string; addr: string; o: GymOfficial | null; osmHours: string | null; osmWeb: string | null; onSaved: () => void;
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
    <Screen edges={['bottom']}>
      <H1>{name}</H1>
      {addr ? <P muted>{addr}</P> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 }}>
        <VerifiedBadge />
        {o?.company ? <P small muted style={{ flexShrink: 1 }}>{o.company} · {tx('IČO {ico}', { ico: o.ico ?? '' })}</P> : null}
      </View>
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
      <Button block title={tx('Zobrazit, jak ji vidí ostatní')} onPress={() => router.push({ pathname: '/gym/[id]', params: { id } })} style={{ marginTop: 8 }} />
      <P small muted style={{ marginTop: 14 }}>{tx('Rozvrh lekcí, členové a permanentky, novinky a tým přibudou v dalších verzích.')}</P>
    </Screen>
  );
}
