import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Button, Chips, Empty, ErrorBox, Field, Flash, Loading, P, Screen } from '@/components/ui';
import { useMe } from '@/lib/auth';
import { conflicts, getClients, getPeople, getProfile, getSessions, proposeSession, useLoad } from '@/lib/data';
import { dayName, dayOffset, fmtShort, isValidTime, toTimestamp } from '@/lib/format';
import { flashNext } from '@/lib/flash';
import { errorText } from '@/lib/supabase';

const TIMES = ['06:30', '07:30', '12:00', '16:00', '17:00', '18:00', '19:00', '20:00'];
const DURATIONS = [30, 45, 60, 90, 120];

export default function SessionNew() {
  const me = useMe();
  const params = useLocalSearchParams<{ client?: string }>();
  const trainer = me.role === 'trainer';
  const [clientId, setClientId] = useState<string | null>(params.client ?? null);
  const [day, setDay] = useState(dayOffset(1));
  const [time, setTime] = useState('17:00');
  const [duration, setDuration] = useState(60);
  const [place, setPlace] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { data, error: loadError, loading, reload } = useLoad(async () => {
    if (trainer) return { clients: await getClients(me.id), trainerId: me.id, trainerName: me.name };
    const fresh = await getProfile(me.id);
    const people = await getPeople();
    const tId = fresh?.trainer_id ?? null;
    return { clients: [], trainerId: tId, trainerName: tId ? people[tId]?.name ?? '' : '' };
  }, [me.id]);

  async function save() {
    if (!data?.trainerId) return;
    const cId = trainer ? clientId : me.id;
    if (!cId) { setError('Vyber klienta.'); return; }
    if (!isValidTime(time)) { setError('Čas zadej ve tvaru HH:MM, např. 17:30.'); return; }
    const start_at = toTimestamp(day, time.padStart(5, '0'));
    if (new Date(start_at).getTime() < Date.now()) { setError('Termín musí být v budoucnosti.'); return; }
    setSaving(true); setError(null);
    try {
      const s = await proposeSession({
        trainer_id: data.trainerId, client_id: cId, start_at, duration,
        place: place.trim() || null, note: note.trim() || null, proposed_by: me.id,
      });
      const clash = trainer ? conflicts(s, await getSessions(me)) : [];
      flashNext(clash.length ? 'Návrh odeslán. Pozor: v tu dobu už máš potvrzený jiný trénink.' : 'Návrh termínu odeslán.',
        clash.length ? 'warn' : 'ok');
      router.back();
    } catch (e) {
      setError(errorText(e)); setSaving(false);
    }
  }

  if (loadError) return <Screen edges={['bottom']}><ErrorBox error={loadError} onRetry={reload} /></Screen>;
  if (!data) return <Screen edges={['bottom']}>{loading ? <Loading /> : null}</Screen>;
  if (trainer && data.clients.length === 0) return <Screen edges={['bottom']}><Empty>Zatím nemáš žádné klienty.</Empty></Screen>;
  if (!data.trainerId) return <Screen edges={['bottom']}><Empty>Nejdřív se v Nastavení připoj k trenérovi.</Empty></Screen>;

  return (
    <Screen edges={['bottom']}>
      <P muted small style={{ marginBottom: 12 }}>
        {trainer ? 'Klient termín potvrdí nebo odmítne.' : `Trenér ${data.trainerName} termín potvrdí nebo odmítne.`}
      </P>
      <Flash text={error} kind="bad" />
      {trainer && <Chips label="Klient" options={data.clients.map(c => ({ value: c.id, label: c.name }))} value={clientId} onChange={setClientId} />}
      <Chips
        label="Den"
        options={Array.from({ length: 21 }, (_, i) => {
          const d = dayOffset(i);
          return { value: d, label: i === 0 ? 'Dnes' : i === 1 ? 'Zítra' : `${dayName(d)} ${fmtShort(d)}` };
        })}
        value={day}
        onChange={setDay}
      />
      <Chips label="Čas" options={TIMES.map(t => ({ value: t, label: t }))} value={TIMES.includes(time) ? time : null} onChange={setTime} />
      <Field label="Jiný čas" value={time} onChangeText={setTime} placeholder="HH:MM" keyboardType="numbers-and-punctuation" />
      <Chips label="Délka" options={DURATIONS.map(m => ({ value: m, label: `${m} min` }))} value={duration} onChange={setDuration} />
      <Field label="Místo" value={place} onChangeText={setPlace} placeholder="např. Gym Centrum" />
      <Field label="Zpráva" value={note} onChangeText={setNote} multiline placeholder="např. Zaměříme se na techniku dřepu" />
      <Button kind="primary" block title="Odeslat návrh" onPress={save} loading={saving} />
    </Screen>
  );
}
