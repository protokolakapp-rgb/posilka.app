import { useState } from 'react';
import { Text, View } from 'react-native';
import { colors, fonts } from '@/theme';
import { getBodyMeasures, MEASURE_KEYS, measureName, measureUnit, saveBodyMeasures, type MeasureKey } from '@/lib/body';
import { bestE1rm } from '@/lib/workouts';
import { createMeasurement, exerciseSeries, getMeasurements, getWorkouts, personalRecords, useLoad } from '@/lib/data';
import { dayOffset, fmtNum, fmtShort, isValidDate, parseNum } from '@/lib/format';
import { errorText } from '@/lib/supabase';
import { useAchievements } from './Badges';
import { DayChips } from './DayChips';
import { LineChart } from './LineChart';
import { WeekBars } from './WeekBars';
import { weeklyTonnage } from '@/lib/volume';
import type { Profile, Workout } from '@/lib/types';
import { Button, Chips, Empty, ErrorBox, Field, Flash, H2, Kicker, ListCard, Loading, P, Row, Tabs } from './ui';
import { tx, u } from '@/lib/i18n';

const BODY = '__vaha'; // záložka tělesné váhy (nemůže se srazit s názvem cviku)
const MEASURES = '__miry'; // záložka měr těla
const VOLUME = '__objem'; // záložka objemu po týdnech

/** Pokrok klienta (návrh C): záložky cviků + Váha + Míry, obří číslo, graf, rekordy, nové měření. */
export function ProgressView({ clientId, me }: { clientId: string; me: Profile }) {
  const own = clientId === me.id;
  const { data, error, loading, reload } = useLoad(async () => {
    const [workouts, measurements, measures] = await Promise.all([
      getWorkouts([clientId]), getMeasurements(clientId), getBodyMeasures(clientId).catch(() => []),
    ]);
    return { workouts, measurements, measures };
  }, [clientId]);
  const achievements = useAchievements();
  const [picked, setPicked] = useState<string | null>(null);
  const [kind, setKind] = useState<MeasureKey | null>(null);
  const [form, setForm] = useState<'weight' | 'measures' | null>(null);
  const [date, setDate] = useState(dayOffset(0));
  const [weight, setWeight] = useState('');
  const [vals, setVals] = useState<Partial<Record<MeasureKey, string>>>({});
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ text: string; kind: 'ok' | 'bad' } | null>(null);

  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return loading ? <Loading /> : null;

  const prs = personalRecords(data.workouts);
  const e1 = bestE1rm(data.workouts);
  const names = Object.keys(prs).filter(n => prs[n].weight > 0).sort((a, b) => a.localeCompare(b, 'cs'));
  const tabs = [...names.map(n => ({ value: n, label: n })), ...(names.length ? [{ value: VOLUME, label: tx('Objem') }] : []),
    { value: BODY, label: tx('Váha') }, { value: MEASURES, label: tx('Míry') }];
  const sel = picked && tabs.some(t => t.value === picked) ? picked : tabs[0].value;
  const body = sel === BODY;
  const measures = sel === MEASURES;

  // Míry: druhy, které už mají aspoň jednu hodnotu
  const kinds = MEASURE_KEYS.filter(k => data.measures.some(m => m[k] != null));
  const mk = kind && kinds.includes(kind) ? kind : kinds[0] ?? null;

  const series = measures
    ? (mk ? data.measures.filter(m => m[mk] != null).map(m => ({ x: m.date, y: m[mk] as number })) : [])
    : body
      ? data.measurements.map(m => ({ x: m.date, y: Number(m.weight) }))
      : exerciseSeries(data.workouts, sel);
  const current = measures || body ? series[series.length - 1]?.y : prs[sel]?.weight;
  const unit = measures && mk ? measureUnit(mk) : u('kg');
  const diff = series.length >= 2 ? series[series.length - 1].y - series[0].y : null;
  const weekAgo = dayOffset(-7);
  const formKind = form ?? (measures ? 'measures' : 'weight');

  async function addMeasurement() {
    if (!isValidDate(date)) { setMsg({ text: tx('Datum zadej ve tvaru RRRR-MM-DD.'), kind: 'bad' }); return; }
    setSaving(true);
    try {
      if (formKind === 'weight') {
        const w = parseNum(weight);
        if (!w) { setMsg({ text: tx('Zadej váhu v kg.'), kind: 'bad' }); setSaving(false); return; }
        await createMeasurement({ client_id: clientId, created_by: me.id, date, weight: w });
        achievements.check();
        setWeight(''); setPicked(BODY);
      } else {
        const out: Partial<Record<MeasureKey, number>> = {};
        for (const k of MEASURE_KEYS) {
          const v = vals[k]?.trim();
          if (!v) continue;
          const n = parseNum(v);
          if (!n) { setMsg({ text: tx('{name}: zadej číslo.', { name: measureName(k) }), kind: 'bad' }); setSaving(false); return; }
          out[k] = n;
        }
        if (!Object.keys(out).length) { setMsg({ text: tx('Vyplň aspoň jednu míru.'), kind: 'bad' }); setSaving(false); return; }
        await saveBodyMeasures(date, out);
        setVals({}); setPicked(MEASURES);
        setKind(Object.keys(out)[0] as MeasureKey);
      }
      setMsg({ text: tx('Měření uloženo.'), kind: 'ok' });
      reload();
    } catch (e) {
      setMsg({ text: errorText(e), kind: 'bad' });
    } finally { setSaving(false); }
  }

  const kicker = measures ? (mk ? measureName(mk) : tx('Míry')) : body ? tx('Tělesná váha') : tx('Maximální váha');
  return (
    <View>
      <Tabs options={tabs} value={sel} onChange={setPicked} />

      {sel === VOLUME ? <VolumeView workouts={data.workouts} /> : <>
      {measures && kinds.length > 1 && (
        <Chips options={kinds.map(k => ({ value: k, label: measureName(k) }))} value={mk} onChange={setKind} />
      )}
      {current !== undefined ? (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 6 }}>
          <View style={{ flexShrink: 1 }}>
            <Kicker>{kicker}</Kicker>
            <Text style={{ fontFamily: fonts.display, fontSize: 88, lineHeight: 88, color: colors.ink, letterSpacing: -1.5 }}>
              {fmtNum(current)}<Text style={{ fontSize: 30 }}> {unit.toUpperCase()}</Text>
            </Text>
          </View>
          {diff !== null && diff !== 0 && (
            <View style={{ backgroundColor: colors.accent, paddingHorizontal: 10, paddingVertical: 6, marginBottom: 10 }}>
              <Text style={{ fontFamily: fonts.display, fontSize: 18, color: colors.ink }}>{diff > 0 ? '+' : ''}{fmtNum(Math.round(diff * 10) / 10)} {unit}</Text>
              <Text style={{ fontFamily: fonts.bodySemi, fontSize: 11, color: colors.ink }}>{tx('od {date}', { date: fmtShort(series[0].x) })}</Text>
            </View>
          )}
        </View>
      ) : (
        <Empty>{measures ? tx('Zatím žádné míry. Změř si pas, hrudník nebo paže a zapiš je níže – uvidíš, jak se tělo mění, i když váha stojí.')
          : body ? tx('Zatím žádné měření. Přidej první níže.') : tx('Zatím žádné cviky se zátěží.')}</Empty>
      )}
      {series.length > 0 && <LineChart points={series} unit={unit} />}
      </>}

      {measures && data.measures.length > 0 && (
        <View style={{ marginTop: 8 }}>
          <P small muted style={{ marginBottom: 8 }}>{tx('Poslední měření · rozdíl od prvního')}</P>
          <ListCard>{kinds.map(k => {
            const rows = data.measures.filter(m => m[k] != null);
            const last = rows[rows.length - 1][k] as number;
            const d = rows.length > 1 ? last - (rows[0][k] as number) : null;
            return (
              <Row key={k} style={{ paddingVertical: 10, borderTopWidth: 1, borderColor: colors.line }}>
                <P bold style={{ fontSize: 15, flex: 1 }}>{measureName(k)}</P>
                <P style={{ fontSize: 15 }}>
                  {fmtNum(last)} {measureUnit(k)}{d ? `  (${d > 0 ? '+' : ''}${fmtNum(Math.round(d * 10) / 10)})` : ''}
                </P>
              </Row>
            );
          })}</ListCard>
        </View>
      )}

      {!measures && <>
        <H2>{tx('Rekordy')}</H2>
        {Object.keys(prs).length === 0 && <Empty>{tx('Zatím nic – zapiš první trénink.')}</Empty>}
        {Object.keys(prs).length > 0 && <ListCard>{Object.entries(prs).sort(([a], [b]) => a.localeCompare(b, 'cs')).map(([n, p]) => (
          <Row key={n} style={{ paddingVertical: 11, borderTopWidth: 1, borderColor: colors.line }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
              <P bold style={{ fontSize: 15 }}>{n}</P>
              {p.date >= weekAgo && (
                <View style={{ backgroundColor: colors.accent, paddingHorizontal: 7, paddingVertical: 1, borderRadius: 999 }}>
                  <Text style={{ fontFamily: fonts.bodySemi, fontSize: 10.5, letterSpacing: 0.5, color: colors.ink }}>{tx('NOVÝ')}</Text>
                </View>
              )}
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={{ fontFamily: fonts.display, fontSize: 24, lineHeight: 26, color: colors.ink }}>
                {p.weight ? `${fmtNum(p.weight)} ${u('kg')}` : `${p.reps}×`}
              </Text>
              {p.weight && e1[n] && e1[n] > p.weight ? <P small muted>{tx('max ≈ {n} kg', { n: fmtNum(e1[n]) })}</P> : null}
            </View>
          </Row>
        ))}</ListCard>}
      </>}

      <H2>{tx('Přidat měření')}</H2>
      <Flash text={msg?.text ?? null} kind={msg?.kind} />
      {own && (
        <Chips options={[{ value: 'weight' as const, label: tx('Váha') }, { value: 'measures' as const, label: tx('Míry (obvody, tuk)') }]}
          value={formKind} onChange={v => { setForm(v); setMsg(null); }} />
      )}
      {formKind === 'weight' || !own ? <>
        <DayChips value={date} onChange={setDate} other />
        <Field label={tx('Váha (kg)')} value={weight} onChangeText={setWeight} keyboardType="decimal-pad" placeholder={tx('např. 72,5')} />
      </> : <>
        <DayChips value={date} onChange={setDate} other />
        {[['waist', 'chest'], ['hips', 'arm'], ['thigh', 'neck'], ['body_fat']].map(pair => (
          <Row key={pair[0]} style={{ alignItems: 'flex-start' }}>
            {(pair as MeasureKey[]).map(k => (
              <Field key={k} label={`${measureName(k)} (${measureUnit(k)})`} value={vals[k] ?? ''} keyboardType="decimal-pad"
                onChangeText={t => setVals(v => ({ ...v, [k]: t }))} style={{ flex: 1 }} />
            ))}
            {pair.length === 1 && <View style={{ flex: 1 }} />}
          </Row>
        ))}
        <P small muted style={{ marginBottom: 10 }}>
          {tx('Vyplň jen to, co měříš. Měř ráno, páskou na holé kůži, vždy na stejném místě (pas v úrovni pupku, paže v nejširším místě). Stejný den se přepíše.')}
        </P>
      </>}
      <Button kind="primary" title={tx('Uložit měření')} onPress={addMeasurement} loading={saving} block />
    </View>
  );
}

/** Pokrok → Objem: kg × opakování po týdnech (12 týdnů), tento týden proti průměru předchozích týdnů s tréninkem */
function VolumeView({ workouts }: { workouts: Workout[] }) {
  const weeks = weeklyTonnage(workouts, dayOffset(0), 12);
  const now = weeks[weeks.length - 1].kg;
  const prev = weeks.slice(0, -1).filter(w => w.kg > 0);
  const avg = prev.length ? prev.reduce((a, w) => a + w.kg, 0) / prev.length : 0;
  const t = (kg: number) => fmtNum(Math.round(kg / 100) / 10);
  const label = (iso: string) => `${Number(iso.slice(8, 10))}.${Number(iso.slice(5, 7))}.`;
  return (
    <View testID="volume-view">
      <Kicker>{tx('Objem tento týden')}</Kicker>
      <Text style={{ fontFamily: fonts.display, fontSize: 88, lineHeight: 88, color: colors.ink, letterSpacing: -1.5 }}>
        {t(now)}<Text style={{ fontSize: 30 }}> T</Text>
      </Text>
      <P small muted style={{ marginBottom: 10 }}>
        {avg > 0 ? tx('Průměr týdne s tréninkem za 11 týdnů: {avg} t. Objem = kg × opakování ze všech sérií.', { avg: t(avg) })
          : tx('Objem = kg × opakování ze všech sérií. Po pár týdnech tu uvidíš, jestli roste.')}
      </P>
      <WeekBars bars={weeks.map(w => ({ label: label(w.week), value: w.kg }))}
        label={tx('Objem po týdnech: {list}', { list: weeks.map(w => `${label(w.week)} ${t(w.kg)} t`).join(', ') })} />
    </View>
  );
}
