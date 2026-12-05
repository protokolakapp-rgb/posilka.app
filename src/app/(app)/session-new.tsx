import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Button, Chips, Empty, ErrorBox, Field, Flash, Loading, P, Screen } from '@/components/ui';
import { useMe } from '@/lib/auth';
import { allowedDurations, conflicts, getClients, getPeople, getProfile, getSessions, proposeSession, useLoad } from '@/lib/data';
import { dayName, dayOffset, fmtShort, isValidTime, toTimestamp } from '@/lib/format';
import { flashNext } from '@/lib/flash';
import { errorText } from '@/lib/supabase';
import { tx, u } from '@/lib/i18n';

const TIMES = ['06:30', '07:30', '12:00', '16:00', '17:00', '18:00', '19:00', '20:00'];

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
    if (trainer) {
      const [clients, mine] = await Promise.all([getClients(me.id), getProfile(me.id)]);
      return { clients, trainerId: me.id, trainerName: me.name, durations: mine?.session_durations ?? null };
    }
    const fresh = await getProfile(me.id);
    const people = await getPeople();
    const tId = fresh?.trainer_id ?? null;
    const t = tId ? await getProfile(tId).catch(() => null) : null;
    return { clients: [], trainerId: tId, trainerName: tId ? people[tId]?.name ?? '' : '', durations: t?.session_durations ?? null };
  }, [me.id]);
  const durations = allowedDurations(data?.durations);
  // délka mimo nabídku trenéra (např. 60, když dělá jen 45 a 90) → první nabízená
  const dur = durations.includes(duration) ? duration : durations.includes(60) ? 60 : durations[0];

  async function save() {
    if (!data?.trainerId) return;
    const cId = trainer ? clientId : me.id;
    if (!cId) { setError(tx('Vyber klienta.')); return; }
    if (!isValidTime(time)) { setError(tx('Čas zadej ve tvaru HH:MM, např. 17:30.')); return; }
    const start_at = toTimestamp(day, time.padStart(5, '0'));
    if (new Date(start_at).getTime() < Date.now()) { setError(tx('Termín musí být v budoucnosti.')); return; }
    setSaving(true); setError(null);
    try {
      const s = await proposeSession({
        trainer_id: data.trainerId, client_id: cId, start_at, duration: dur,
        place: place.trim() || null, note: note.trim() || null, proposed_by: me.id,
      });
      const clash = trainer ? conflicts(s, await getSessions(me)) : [];
      flashNext(clash.length ? tx('Návrh odeslán. Pozor: v tu dobu už máš potvrzený jiný trénink.') : tx('Návrh termínu odeslán.'),
        clash.length ? 'warn' : 'ok');
      router.back();
    } catch (e) {
      setError(errorText(e)); setSaving(false);
    }
  }

  if (loadError) return <Screen edges={['bottom']}><ErrorBox error={loadError} onRetry={reload} /></Screen>;
  if (!data) return <Screen edges={['bottom']}>{loading ? <Loading /> : null}</Screen>;
  if (trainer && data.clients.length === 0) return <Screen edges={['bottom']}><Empty>{tx('Zatím nemáš žádné klienty.')}</Empty></Screen>;
  if (!data.trainerId) return <Screen edges={['bottom']}><Empty>{tx('Nejdřív se v Nastavení připoj k trenérovi.')}</Empty></Screen>;

  return (
    <Screen edges={['bottom']}>
      <P muted small style={{ marginBottom: 12 }}>
        {trainer ? tx('Klient termín potvrdí nebo odmítne.') : tx('Trenér {trainerName} termín potvrdí nebo odmítne.', { trainerName: data.trainerName })}
      </P>
      <Flash text={error} kind="bad" />
      {trainer && <Chips label={tx('Klient')} options={data.clients.map(c => ({ value: c.id, label: c.name }))} value={clientId} onChange={setClientId} />}
      <Chips
        label={tx('Den')}
        options={Array.from({ length: 21 }, (_, i) => {
          const d = dayOffset(i);
          return { value: d, label: i === 0 ? tx('Dnes') : i === 1 ? tx('Zítra') : `${dayName(d)} ${fmtShort(d)}` };
        })}
        value={day}
        onChange={setDay}
      />
      <Chips label={tx('Čas')} options={TIMES.map(t => ({ value: t, label: t }))} value={TIMES.includes(time) ? time : null} onChange={setTime} />
      <Field label={tx('Jiný čas')} value={time} onChangeText={setTime} placeholder="HH:MM" keyboardType="numbers-and-punctuation" />
      <Chips label={tx('Délka')} options={durations.map(m => ({ value: m, label: `${m} ${u('min')}` }))} value={dur} onChange={setDuration} />
      {!trainer && data.durations?.length ? <P small muted style={{ marginTop: -8, marginBottom: 10 }}>{tx('Délky, které trenér nabízí.')}</P> : null}
      {trainer && !data.durations?.length ? <P small muted style={{ marginTop: -8, marginBottom: 10 }}>{tx('Které délky děláš, si nastavíš v Profilu → Upravit veřejný profil.')}</P> : null}
      <Field label={tx('Místo')} value={place} onChangeText={setPlace} placeholder={tx('např. Gym Centrum')} />
      <Field label={tx('Zpráva')} value={note} onChangeText={setNote} multiline placeholder={tx('např. Zaměříme se na techniku dřepu')} />
      <Button kind="primary" block title={tx('Odeslat návrh')} onPress={save} loading={saving} />
    </Screen>
  );
}
