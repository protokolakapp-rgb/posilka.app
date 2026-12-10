import { router } from 'expo-router';
import { useState } from 'react';
import { Button, Field, Flash, P, Screen } from '@/components/ui';
import { gymSuggest } from '@/lib/gyms';
import { tx } from '@/lib/i18n';
import { errorText } from '@/lib/supabase';

/** Návrh chybějící posilovny – po schválení adminem se ukáže všem */
export default function GymNewScreen() {
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [street, setStreet] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function save() {
    setBusy(true); setErr(null);
    try {
      const id = await gymSuggest({ name, city, street });
      router.replace({ pathname: '/gym/[id]', params: { id, sent: '1' } });
    } catch (e) { setErr(errorText(e)); setBusy(false); }
  }
  return (
    <Screen edges={['bottom']}>
      <P muted style={{ marginBottom: 12 }}>{tx('Posilovnu zkontrolujeme a pak ji uvidí všichni. Do té doby ji vidíš jen ty.')}</P>
      <Field label={tx('Název posilovny')} value={name} onChangeText={setName} maxLength={80} placeholder={tx('např. Garáž Gym')} />
      <Field label={tx('Město')} value={city} onChangeText={setCity} maxLength={60} placeholder={tx('např. Kolín')} />
      <Field label={tx('Ulice a číslo (nepovinné)')} value={street} onChangeText={setStreet} maxLength={80} placeholder={tx('např. Pražská 5')} />
      <Button kind="primary" block title={tx('Poslat ke schválení')} loading={busy} disabled={!name.trim() || !city.trim()} onPress={save} />
      <Flash text={err} kind="bad" />
    </Screen>
  );
}
