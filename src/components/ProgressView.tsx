import { useState } from 'react';
import { Text, View } from 'react-native';
import { colors, fonts } from '@/theme';
import { createMeasurement, exerciseSeries, getMeasurements, getWorkouts, personalRecords, useLoad } from '@/lib/data';
import { dayOffset, fmtNum, isValidDate, parseNum } from '@/lib/format';
import { errorText } from '@/lib/supabase';
import type { Profile } from '@/lib/types';
import { useAchievements } from './Badges';
import { LineChart } from './LineChart';
import { Button, Empty, ErrorBox, Field, Flash, H2, Kicker, ListEnd, Loading, P, Row, Tabs } from './ui';
import { tx, u } from '@/lib/i18n';

const BODY = '__vaha'; // záložka tělesné váhy (nemůže se srazit s názvem cviku)

/** Pokrok klienta (návrh C): záložky cviků + Váha, obří číslo, graf, rekordy, nové měření. */
export function ProgressView({ clientId, me }: { clientId: string; me: Profile }) {
  const { data, error, loading, reload } = useLoad(async () => {
    const [workouts, measurements] = await Promise.all([getWorkouts([clientId]), getMeasurements(clientId)]);
    return { workouts, measurements };
  }, [clientId]);
  const achievements = useAchievements();
  const [picked, setPicked] = useState<string | null>(null);
  const [date, setDate] = useState(dayOffset(0));
  const [weight, setWeight] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ text: string; kind: 'ok' | 'bad' } | null>(null);

  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return loading ? <Loading /> : null;

  const prs = personalRecords(data.workouts);
  const names = Object.keys(prs).filter(n => prs[n].weight > 0).sort((a, b) => a.localeCompare(b, 'cs'));
  const tabs = [...names.map(n => ({ value: n, label: n })), { value: BODY, label: tx('Váha') }];
  const sel = picked && tabs.some(t => t.value === picked) ? picked : tabs[0].value;
  const body = sel === BODY;

  const series = body
    ? data.measurements.map(m => ({ x: m.date, y: Number(m.weight) }))
    : exerciseSeries(data.workouts, sel);
  const current = body ? series[series.length - 1]?.y : prs[sel]?.weight;
  const diff = series.length >= 2 ? series[series.length - 1].y - series[0].y : null;
  const weekAgo = dayOffset(-7);

  async function addMeasurement() {
    const w = parseNum(weight);
    if (!w) { setMsg({ text: tx('Zadej váhu v kg.'), kind: 'bad' }); return; }
    if (!isValidDate(date)) { setMsg({ text: tx('Datum zadej ve tvaru RRRR-MM-DD.'), kind: 'bad' }); return; }
    setSaving(true);
    try {
      await createMeasurement({ client_id: clientId, created_by: me.id, date, weight: w });
      achievements.check();
      setWeight(''); setMsg({ text: tx('Měření uloženo.'), kind: 'ok' });
      setPicked(BODY);
      reload();
    } catch (e) {
      setMsg({ text: errorText(e), kind: 'bad' });
    } finally { setSaving(false); }
  }

  return (
    <View>
      <Tabs options={tabs} value={sel} onChange={setPicked} />

      {current !== undefined ? (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 6 }}>
          <View style={{ flexShrink: 1 }}>
            <Kicker>{body ? tx('Tělesná váha') : tx('Maximální váha')}</Kicker>
            <Text style={{ fontFamily: fonts.display, fontSize: 88, lineHeight: 88, color: colors.ink, letterSpacing: -1.5 }}>
              {fmtNum(current)}<Text style={{ fontSize: 30 }}> {u('kg').toUpperCase()}</Text>
            </Text>
          </View>
          {diff !== null && diff !== 0 && (
            <View style={{ backgroundColor: colors.accent, paddingHorizontal: 10, paddingVertical: 6, marginBottom: 10 }}>
              <Text style={{ fontFamily: fonts.display, fontSize: 18, color: colors.ink }}>{diff > 0 ? '+' : ''}{fmtNum(diff)}</Text>
            </View>
          )}
        </View>
      ) : (
        <Empty>{body ? tx('Zatím žádné měření. Přidej první níže.') : tx('Zatím žádné cviky se zátěží.')}</Empty>
      )}
      {series.length > 0 && <LineChart points={series} />}

      <H2>{tx('Rekordy')}</H2>
      {Object.keys(prs).length === 0 && <Empty>{tx('Zatím nic – zapiš první trénink.')}</Empty>}
      {Object.entries(prs).sort(([a], [b]) => a.localeCompare(b, 'cs')).map(([n, p]) => (
        <Row key={n} style={{ paddingVertical: 8, borderTopWidth: 1, borderColor: colors.line }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
            <P bold style={{ fontSize: 15 }}>{n}</P>
            {p.date >= weekAgo && (
              <View style={{ backgroundColor: colors.accent, paddingHorizontal: 5, paddingVertical: 1 }}>
                <Text style={{ fontFamily: fonts.displayBold, fontSize: 12, color: colors.ink }}>{tx('NOVÝ')}</Text>
              </View>
            )}
          </View>
          <Text style={{ fontFamily: fonts.display, fontSize: 26, lineHeight: 28, color: colors.ink }}>
            {p.weight ? `${fmtNum(p.weight)} ${u('kg')}` : `${p.reps}×`}
          </Text>
        </Row>
      ))}
      {Object.keys(prs).length > 0 && <ListEnd />}

      <H2>{tx('Přidat měření')}</H2>
      <Flash text={msg?.text ?? null} kind={msg?.kind} />
      <Row style={{ alignItems: 'flex-start' }}>
        <Field label={tx('Datum')} value={date} onChangeText={setDate} placeholder="RRRR-MM-DD" style={{ flex: 1 }} />
        <Field label={tx('Váha (kg)')} value={weight} onChangeText={setWeight} keyboardType="decimal-pad" placeholder={tx('např. 72,5')} style={{ flex: 1 }} />
      </Row>
      <Button kind="primary" title={tx('Uložit měření')} onPress={addMeasurement} loading={saving} block />
    </View>
  );
}
