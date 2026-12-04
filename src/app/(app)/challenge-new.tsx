import { router } from 'expo-router';
import { useState } from 'react';
import { Button, Chips, ErrorBox, Field, Flash, H2, Loading, MultiChips, P, Screen, Toggle } from '@/components/ui';
import { useMe } from '@/lib/auth';
import { createChallenge, METRICS, metricInfo, type Metric } from '@/lib/challenges';
import { getClients, useLoad } from '@/lib/data';
import { flashNext } from '@/lib/flash';
import { dayOffset, fmtDate, isoDate, parseDate, parseNum } from '@/lib/format';
import { errorText } from '@/lib/supabase';

type Start = 'today' | 'tomorrow' | 'monday';
type Length = 'w1' | 'w2' | 'month_end' | 'm1';

function startDate(s: Start) {
  if (s === 'today') return dayOffset(0);
  if (s === 'tomorrow') return dayOffset(1);
  const d = new Date();
  d.setDate(d.getDate() + (((8 - d.getDay()) % 7) || 7));
  return isoDate(d);
}

function endDate(start: string, l: Length) {
  const d = parseDate(start);
  if (l === 'w1') d.setDate(d.getDate() + 6);
  else if (l === 'w2') d.setDate(d.getDate() + 13);
  else if (l === 'm1') { d.setMonth(d.getMonth() + 1); d.setDate(d.getDate() - 1); }
  else { d.setMonth(d.getMonth() + 1, 0); }
  return isoDate(d);
}

const TEMPLATES: { label: string; title: string; metric: Metric; target: string; length: Length }[] = [
  { label: '12 tréninků', title: '12 tréninků do konce měsíce', metric: 'workouts', target: '12', length: 'month_end' },
  { label: 'Jídlo 14 dní', title: 'Zapisuj jídlo 14 dní', metric: 'food_days', target: '14', length: 'w2' },
  { label: 'Voda týden', title: 'Týden s pitným režimem', metric: 'water_days', target: '7', length: 'w1' },
  { label: '10 tun', title: '10 tun za měsíc', metric: 'tonnage', target: '10', length: 'm1' },
];

/** Trenér zakládá výzvu: šablona nebo vlastní název, co se počítá, cíl, termín, pro koho. */
export default function ChallengeNew() {
  const me = useMe();
  const [title, setTitle] = useState('');
  const [metric, setMetric] = useState<Metric>('workouts');
  const [target, setTarget] = useState('');
  const [start, setStart] = useState<Start>('today');
  const [length, setLength] = useState<Length>('month_end');
  const [everyone, setEveryone] = useState(true);
  const [picked, setPicked] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { data: clients, error, loading, reload } = useLoad(() => getClients(me.id), [me.id]);

  const starts = startDate(start);
  const ends = endDate(starts, length);
  const m = metricInfo(metric);
  const tons = metric === 'tonnage';

  function applyTemplate(label: string) {
    const t = TEMPLATES.find(x => x.label === label);
    if (!t) return;
    setTitle(t.title); setMetric(t.metric); setTarget(t.target); setLength(t.length);
  }

  async function save() {
    const n = parseNum(target);
    if (!title.trim()) { setErr('Napiš název výzvy.'); return; }
    if (!(n > 0)) { setErr(tons ? 'Zadej cíl v tunách.' : 'Zadej cíl (počet).'); return; }
    const ids = everyone ? null : (clients ?? []).filter(c => picked.includes(c.name)).map(c => c.id);
    if (ids && !ids.length) { setErr('Vyber aspoň jednoho klienta, nebo zapni „Pro všechny klienty“.'); return; }
    setSaving(true); setErr(null);
    try {
      await createChallenge({ title: title.trim(), metric, target: tons ? Math.round(n * 1000) : Math.round(n), starts, ends, clients: ids });
      flashNext('Výzva vytvořena ✓ Klienti ji uvidí na přehledu.');
      router.back();
    } catch (e) { setErr(errorText(e)); setSaving(false); }
  }

  if (error) return <Screen edges={['bottom']}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!clients) return <Screen edges={['bottom']}>{loading ? <Loading /> : null}</Screen>;

  return (
    <Screen edges={['bottom']} footer={<>
      <Flash text={err} kind="bad" />
      <Button kind="primary" title="Vytvořit výzvu" onPress={save} loading={saving} block />
    </>}>
      <Chips label="Rychle ze šablony" options={TEMPLATES.map(t => ({ value: t.label, label: t.label }))} value={null} onChange={applyTemplate} />
      <Field label="Název" value={title} onChangeText={setTitle} maxLength={80} placeholder="např. Prosincová výzva – 12 tréninků" />
      <Chips label="Co se počítá" options={METRICS.map(x => ({ value: x.key, label: x.label }))} value={metric} onChange={setMetric} />
      <P small muted style={{ marginTop: -8, marginBottom: 10 }}>
        {m.hint}{m.needsGoal ? ' – počítá se jen klientům, kteří mají nastavený denní cíl' : ''}
      </P>
      <Field label={tons ? 'Cíl (tuny)' : 'Cíl (počet)'} value={target} onChangeText={setTarget} keyboardType="decimal-pad" placeholder={tons ? 'např. 10' : 'např. 12'} />

      <H2>Termín</H2>
      <Chips label="Začátek" options={[{ value: 'today', label: 'Dnes' }, { value: 'tomorrow', label: 'Zítra' }, { value: 'monday', label: 'Od pondělí' }]}
        value={start} onChange={setStart} />
      <Chips label="Délka" options={[{ value: 'w1', label: '1 týden' }, { value: 'w2', label: '2 týdny' }, { value: 'month_end', label: 'Do konce měsíce' }, { value: 'm1', label: '1 měsíc' }]}
        value={length} onChange={setLength} />
      <P bold>{fmtDate(starts)} – {fmtDate(ends)}</P>

      <H2>Pro koho</H2>
      <Toggle label="Pro všechny klienty" value={everyone} onChange={setEveryone}
        hint={everyone ? `Uvidí ji všech ${clients.length} klientů i ti, kteří přibudou.` : 'Vyber klienty níže.'} />
      {!everyone && (
        clients.length ? <MultiChips options={clients.map(c => c.name)} value={picked} onChange={setPicked} />
          : <P small muted>Zatím nemáš klienty.</P>
      )}
    </Screen>
  );
}
