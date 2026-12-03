import { useState } from 'react';
import { Text, View } from 'react-native';
import { createMeasurement, exerciseSeries, getMeasurements, getWorkouts, personalRecords, useLoad } from '@/lib/data';
import { dayOffset, fmtNum, fmtShort, isValidDate, parseNum } from '@/lib/format';
import { errorText } from '@/lib/supabase';
import type { Profile } from '@/lib/types';
import { LineChart } from './LineChart';
import { Badge, Button, Card, Chips, Empty, ErrorBox, Field, Flash, H2, H3, Loading, Row, s } from './ui';

/** Pokrok klienta: graf cviku, osobní rekordy, tělesná váha + nové měření */
export function ProgressView({ clientId, me }: { clientId: string; me: Profile }) {
  const { data, error, loading, reload } = useLoad(async () => {
    const [workouts, measurements] = await Promise.all([getWorkouts([clientId]), getMeasurements(clientId)]);
    return { workouts, measurements };
  }, [clientId]);
  const [picked, setPicked] = useState<string | null>(null);
  const [date, setDate] = useState(dayOffset(0));
  const [weight, setWeight] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ text: string; kind: 'ok' | 'bad' } | null>(null);

  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return loading ? <Loading /> : null;

  const prs = personalRecords(data.workouts);
  const names = Object.keys(prs).filter(n => prs[n].weight > 0).sort((a, b) => a.localeCompare(b, 'cs'));
  const sel = picked && names.includes(picked) ? picked : names[0];

  async function addMeasurement() {
    const w = parseNum(weight);
    if (!w) { setMsg({ text: 'Zadej váhu v kg.', kind: 'bad' }); return; }
    if (!isValidDate(date)) { setMsg({ text: 'Datum zadej ve tvaru RRRR-MM-DD.', kind: 'bad' }); return; }
    setSaving(true);
    try {
      await createMeasurement({ client_id: clientId, created_by: me.id, date, weight: w });
      setWeight(''); setMsg({ text: 'Měření uloženo.', kind: 'ok' });
      reload();
    } catch (e) {
      setMsg({ text: errorText(e), kind: 'bad' });
    } finally { setSaving(false); }
  }

  return (
    <View>
      <H2>Vývoj vah ve cviku</H2>
      {names.length ? (
        <Card>
          <Chips options={names.map(n => ({ value: n, label: n }))} value={sel} onChange={setPicked} />
          <LineChart points={exerciseSeries(data.workouts, sel)} />
        </Card>
      ) : <Empty>Zatím žádné cviky se zátěží.</Empty>}

      <H2>Osobní rekordy</H2>
      <Card>
        {Object.keys(prs).length === 0 && <Text style={s.muted}>Zatím nic.</Text>}
        {Object.entries(prs).sort(([a], [b]) => a.localeCompare(b, 'cs')).map(([n, p]) => (
          <Row key={n} style={{ paddingVertical: 5 }}>
            <Text style={[s.p, { flex: 1, fontSize: 15 }]}>{n}</Text>
            <Badge kind="pr">{p.weight ? `${fmtNum(p.weight)} kg × ${p.reps}` : `${p.reps} opak.`}</Badge>
            <Text style={[s.muted, { fontSize: 12, width: 44, textAlign: 'right' }]}>{fmtShort(p.date)}</Text>
          </Row>
        ))}
      </Card>

      <H2>Tělesná váha</H2>
      <Card>
        <LineChart points={data.measurements.map(m => ({ x: m.date, y: Number(m.weight) }))} />
      </Card>
      <Card>
        <H3>Přidat měření</H3>
        <Flash text={msg?.text ?? null} kind={msg?.kind} />
        <Row style={{ alignItems: 'flex-start' }}>
          <Field label="Datum" value={date} onChangeText={setDate} placeholder="RRRR-MM-DD" style={{ flex: 1 }} />
          <Field label="Váha (kg)" value={weight} onChangeText={setWeight} keyboardType="decimal-pad" placeholder="např. 72,5" style={{ flex: 1 }} />
        </Row>
        <Button title="Uložit měření" onPress={addMeasurement} loading={saving} block />
      </Card>
    </View>
  );
}
