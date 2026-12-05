import { router } from 'expo-router';
import { useState } from 'react';
import { Button, ErrorBox, Field, Flash, H2, ListEnd, Loading, MultiChips, P, Row, Screen, Toggle } from '@/components/ui';
import { useAuth, useMe } from '@/lib/auth';
import { DURATION_OPTIONS, getClients, getProfile, SPECIALIZATIONS, updateMyProfile, useLoad, type ProfilePatch } from '@/lib/data';
import { flashNext } from '@/lib/flash';
import { parseNum } from '@/lib/format';
import { errorText } from '@/lib/supabase';
import type { Profile } from '@/lib/types';

/** Veřejný profil trenéra – podle něj ho klienti najdou v seznamu trenérů. */
export default function ProfileEdit() {
  const me = useMe();
  const { data, error, loading, reload } = useLoad(async () => {
    const [p, clients] = await Promise.all([getProfile(me.id), getClients(me.id)]);
    return p ? { p, count: clients.length } : null;
  }, [me.id]);
  if (error) return <Screen edges={['bottom']}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!data) return <Screen edges={['bottom']}>{loading ? <Loading /> : null}</Screen>;
  return <Form p={data.p} count={data.count} />;
}

function Form({ p, count }: { p: Profile; count: number }) {
  const { refreshProfile } = useAuth();
  const [bio, setBio] = useState(p.bio ?? '');
  const [city, setCity] = useState(p.city ?? '');
  const [gym, setGym] = useState(p.gym ?? '');
  const [specs, setSpecs] = useState<string[]>(p.specializations ?? []);
  const [price, setPrice] = useState(p.price_per_session != null ? String(p.price_per_session) : '');
  const [years, setYears] = useState(p.experience_years != null ? String(p.experience_years) : '');
  const [inPerson, setInPerson] = useState(p.offers_in_person ?? true);
  const [online, setOnline] = useState(p.offers_online ?? false);
  const [accepting, setAccepting] = useState(p.accepting_clients ?? true);
  const [freeTrial, setFreeTrial] = useState(p.free_trial ?? false);
  const [listed, setListed] = useState(p.listed ?? false);
  const [capacity, setCapacity] = useState(p.max_clients != null ? String(p.max_clients) : '');
  const [durations, setDurations] = useState<string[]>((p.session_durations ?? []).map(String));
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const missing = [!city.trim() && 'město', !specs.length && 'zaměření', !bio.trim() && 'pár slov o sobě'].filter(Boolean);

  async function save() {
    if (listed && missing.length) { setMsg(`Do seznamu trenérů ještě doplň: ${missing.join(', ')}.`); return; }
    if (!inPerson && !online) { setMsg('Vyber aspoň jedno: osobně, nebo online.'); return; }
    const cap = capacity.trim() ? Math.round(parseNum(capacity)) : null;
    if (cap !== null && !(cap >= 1 && cap <= 500)) { setMsg('Kapacita musí být 1–500 klientů, nebo nech pole prázdné.'); return; }
    const patch: ProfilePatch = {
      bio: bio.trim() || null, city: city.trim() || null, gym: gym.trim() || null, specializations: specs,
      price_per_session: price.trim() ? Math.round(parseNum(price)) : null,
      experience_years: years.trim() ? Math.round(parseNum(years)) : null,
      offers_in_person: inPerson, offers_online: online, accepting_clients: accepting, free_trial: freeTrial, listed,
      session_durations: durations.map(Number).sort((a, b) => a - b),
      max_clients: cap,
    };
    setSaving(true); setMsg(null);
    try {
      await updateMyProfile(p.id, patch);
      await refreshProfile();
      flashNext(listed ? 'Profil uložen ✓ Klienti tě najdou v seznamu trenérů.' : 'Profil uložen ✓');
      router.back();
    } catch (e) { setMsg(`Neuloženo: ${errorText(e)}`); setSaving(false); }
  }

  return (
    <Screen edges={['bottom']} footer={<>
      {msg ? <Flash text={msg} kind="bad" /> : null}
      <Button kind="primary" block title={saving ? 'Ukládám…' : 'Uložit profil'} onPress={save} loading={saving} />
    </>}>
      <Toggle label="Zobrazit v seznamu trenérů" hint="klienti tě najdou a pošlou žádost o trénink" value={listed} onChange={setListed} />
      <Toggle label="Přijímám nové klienty" value={accepting} onChange={setAccepting} />
      <Field label="Kapacita (max. klientů)" value={capacity} onChangeText={setCapacity} keyboardType="number-pad"
        placeholder="bez omezení" style={{ marginTop: 10 }} />
      <P small muted style={{ marginTop: -6 }}>
        Teď máš {count} {count === 1 ? 'klienta' : count >= 2 && count <= 4 ? 'klienty' : 'klientů'}.
        {capacityHint(capacity, count)}
      </P>
      <ListEnd />

      <H2>Kde a jak</H2>
      <Row style={{ alignItems: 'flex-start' }}>
        <Field label="Město" value={city} onChangeText={setCity} placeholder="např. Brno" style={{ flex: 1 }} />
        <Field label="Posilovna / místo" value={gym} onChangeText={setGym} placeholder="např. Gym Centrum" style={{ flex: 1 }} />
      </Row>
      <Toggle label="Osobně" value={inPerson} onChange={setInPerson} />
      <Toggle label="Online" value={online} onChange={setOnline} />
      <ListEnd />

      <H2>Cena a praxe</H2>
      <Row style={{ alignItems: 'flex-start' }}>
        <Field label="Cena za trénink (Kč)" value={price} onChangeText={setPrice} keyboardType="number-pad" placeholder="např. 600" style={{ flex: 1 }} />
        <Field label="Praxe (roky)" value={years} onChangeText={setYears} keyboardType="number-pad" placeholder="např. 5" style={{ flex: 1 }} />
      </Row>
      <Toggle label="Zkušební trénink zdarma" value={freeTrial} onChange={setFreeTrial} />
      <ListEnd />

      <H2>Délka tréninku</H2>
      <P small muted style={{ marginBottom: 8 }}>
        Jaké délky tréninků děláš. Klienti uvidí jen tyhle délky, když ti navrhují termín.{durations.length ? '' : ' Nic nevybráno = jakákoli délka.'}
      </P>
      <MultiChips options={DURATION_OPTIONS.map(String)} labels={DURATION_OPTIONS.map(m => `${m} min`)} value={durations} onChange={setDurations} />
      <ListEnd />

      <H2>Zaměření</H2>
      <MultiChips options={SPECIALIZATIONS} value={specs} onChange={setSpecs} />

      <H2>O mně</H2>
      <Field value={bio} onChangeText={setBio} multiline maxLength={2000}
        placeholder="Co klientům nabízíš, jak trénuješ, s čím máš zkušenosti…" />
      {listed && missing.length > 0 && <P small muted>Do seznamu ještě chybí: {missing.join(', ')}.</P>}
    </Screen>
  );
}

/** Vysvětlení pod polem Kapacita podle zadaného čísla */
function capacityHint(capacity: string, count: number) {
  const cap = Number(capacity.trim());
  if (!capacity.trim() || !Number.isFinite(cap) || cap < 1) return ' Prázdné = bez omezení.';
  if (count > cap) return ` Máš víc klientů, než je kapacita – nikoho neodpojíme, jen nové nepřijmeš, dokud jich neubude.`;
  if (count === cap) return ' Kapacita bude plná: v seznamu trenérů budeš jako „Plno“ a nové žádosti nepřijdou.';
  return ` Volná místa: ${cap - count}.`;
}
