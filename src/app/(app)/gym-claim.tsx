import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { AresBox, GymTestRow } from '@/components/Clubs';
import { GymRow } from '@/components/Gyms';
import { ModuleOff } from '@/components/ModuleOff';
import { Button, Chips, ErrorBox, Field, Flash, H2, Loading, P, Screen } from '@/components/ui';
import { useAdmin } from '@/lib/admin';
import { aresLookup, gymClaimCreate, icoValid, type AresResult } from '@/lib/clubs';
import { useLoad } from '@/lib/data';
import { gymAddress, gymDetail, gymsSearch } from '@/lib/gyms';
import { tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';
import { errorText } from '@/lib/supabase';

/**
 * Převzetí posilovny (modul clubs): vyber posilovnu → vztah, IČO (dohledá se v ARES), kontakt → žádost schválí admin.
 * Parametr `gym` = rovnou formulář pro tuhle posilovnu.
 */
export default function GymClaimScreen() {
  const { gym } = useLocalSearchParams<{ gym?: string }>();
  const { on } = useModules();
  if (!on.social || !on.clubs) return <ModuleOff text={tx('Účty posiloven teď nejsou zapnuté.')} />;
  return gym ? <ClaimForm gymId={gym} /> : <PickGym />;
}

function PickGym() {
  const [q, setQ] = useState('');
  const [term, setTerm] = useState('');
  useEffect(() => { const t = setTimeout(() => setTerm(q), 350); return () => clearTimeout(t); }, [q]);
  const { data, error, reload } = useLoad(() => gymsSearch(term), [term]);
  return (
    <Screen edges={['bottom']}>
      <P>{tx('Najdi svou posilovnu nebo dojo. Po ověření budeš spravovat její oficiální profil.')}</P>
      <Field label={tx('Název, město nebo ulice')} value={q} onChangeText={setQ} autoFocus style={{ marginTop: 12 }} />
      {error ? <ErrorBox error={error} onRetry={reload} /> : !data ? <Loading /> : (
        <View testID="claim-pick">
          {data.filter(g => g.status === 'active' || g.status === 'pending').map(g => (
            <View key={g.id}>
              <GymRow g={g} onPress={() => router.setParams({ gym: g.id })} />
            </View>
          ))}
          {term.length > 1 && !data.length && <P small muted>{tx('Nic jsme nenašli.')}</P>}
        </View>
      )}
      <Button title={tx('Posilovna tu chybí? Přidej ji')} onPress={() => router.push('/gym-new')} style={{ marginTop: 8, alignSelf: 'flex-start' }} />
    </Screen>
  );
}

function ClaimForm({ gymId }: { gymId: string }) {
  const { data: g, error, reload } = useLoad(() => gymDetail(gymId), [gymId]);
  const { level } = useAdmin();
  const [relation, setRelation] = useState<'owner' | 'operator' | ''>('');
  const [ico, setIco] = useState('');
  const [ares, setAres] = useState<{ ico: string; r: AresResult | null; err: string | null } | null>(null);
  const [contact, setContact] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const clean = ico.replace(/\s/g, '');
  const valid = icoValid(clean);
  // ARES jen jednou pro každé platné IČO (výsledek si pamatujeme podle IČO)
  useEffect(() => {
    if (!valid || ares?.ico === clean) return;
    let live = true;
    aresLookup(clean).then(r => { if (live) setAres({ ico: clean, r, err: null }); }, e => { if (live) setAres({ ico: clean, r: null, err: errorText(e) }); });
    return () => { live = false; };
  }, [clean, valid, ares?.ico]);
  const found = ares?.ico === clean ? ares : null;

  if (error) return <Screen edges={['bottom']}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!g) return <Screen edges={['bottom']}><Loading /></Screen>;

  async function send() {
    setErr(null);
    if (!relation) { setErr(tx('Vyber, jestli posilovnu vlastníš, nebo provozuješ.')); return; }
    if (!valid) { setErr(tx('IČO nesedí – má 8 číslic a poslední je kontrolní.')); return; }
    setBusy(true);
    try {
      await gymClaimCreate({ gym: gymId, relation, ico: clean, company: found?.r?.found ? found.r.name : null, contact, note });
      router.replace({ pathname: '/gym/[id]', params: { id: gymId, claimed: '1' } });
    } catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
  }

  return (
    <Screen edges={['bottom']}>
      <H2>{g.name}</H2>
      {gymAddress(g) ? <P muted>{gymAddress(g)}</P> : null}
      {level === 'owner' && <View style={{ marginTop: 10 }}><GymTestRow gymId={gymId} /></View>}
      <P small style={{ marginTop: 8 }}>{tx('Po schválení dostane posilovna štítek Ověřeno a ty budeš spravovat její profil: popis, otevírací dobu, ceník a kontakty. Zdarma.')}</P>
      <View style={{ marginTop: 14 }}>
        <Chips<'owner' | 'operator'> label={tx('Tvůj vztah k posilovně')} value={relation || null} onChange={v => setRelation(v)}
          options={[{ value: 'owner', label: tx('Majitel/ka') }, { value: 'operator', label: tx('Provozovatel/ka') }]} />
      </View>
      <Field label={tx('IČO firmy nebo živnosti, která posilovnu provozuje')} value={ico} onChangeText={t => setIco(t.replace(/[^0-9 ]/g, ''))}
        keyboardType="number-pad" maxLength={10} style={{ marginTop: 12, marginBottom: 0 }} />
      {clean.length === 8 && !valid && <P small style={{ marginTop: 4 }}>{tx('IČO nesedí – má 8 číslic a poslední je kontrolní.')}</P>}
      {valid && !found && <P small muted style={{ marginTop: 4 }}>{tx('Hledám v ARES…')}</P>}
      {found?.r && <AresBox r={found.r} />}
      {found?.err && <P small muted style={{ marginTop: 4 }}>{found.err}</P>}
      <Field label={tx('Telefon nebo e-mail pro ověření')} value={contact} onChangeText={setContact} autoCapitalize="none" maxLength={120} style={{ marginTop: 12 }} />
      <Field label={tx('Poznámka (nepovinné)')} value={note} onChangeText={setNote} multiline maxLength={500}
        placeholder={tx('Cokoli, co pomůže ověření – třeba web, kde jsi uveden/a.')} />
      <P small muted>{tx('Žádost schvaluje tým Posilky. Kdyby bylo potřeba něco doložit, ozveme se na kontakt.')}</P>
      <Flash text={err} kind="bad" />
      <Button kind="primary" block title={tx('Poslat žádost')} loading={busy} onPress={send} style={{ marginTop: 12 }} />
    </Screen>
  );
}
