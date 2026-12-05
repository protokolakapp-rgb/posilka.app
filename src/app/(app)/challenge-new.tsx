import { router } from 'expo-router';
import { useState } from 'react';
import { Button, Chips, ErrorBox, Field, Flash, H2, Loading, MultiChips, P, Screen, Toggle } from '@/components/ui';
import { useMe } from '@/lib/auth';
import { createChallenge, METRICS, metricInfo, type Metric } from '@/lib/challenges';
import { getClients, useLoad } from '@/lib/data';
import { flashNext } from '@/lib/flash';
import { dayOffset, fmtDate, isoDate, parseDate, parseNum } from '@/lib/format';
import { errorText } from '@/lib/supabase';
import { tx } from '@/lib/i18n';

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
  { get label() { return tx('12 tréninků'); }, get title() { return tx('12 tréninků do konce měsíce'); }, metric: 'workouts', target: '12', length: 'month_end' },
  { get label() { return tx('Jídlo 14 dní'); }, get title() { return tx('Zapisuj jídlo 14 dní'); }, metric: 'food_days', target: '14', length: 'w2' },
  { get label() { return tx('Voda týden'); }, get title() { return tx('Týden s pitným režimem'); }, metric: 'water_days', target: '7', length: 'w1' },
  { get label() { return tx('10 tun'); }, get title() { return tx('10 tun za měsíc'); }, metric: 'tonnage', target: '10', length: 'm1' },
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
    if (!title.trim()) { setErr(tx('Napiš název výzvy.')); return; }
    if (!(n > 0)) { setErr(tons ? tx('Zadej cíl v tunách.') : tx('Zadej cíl (počet).')); return; }
    const ids = everyone ? null : (clients ?? []).filter(c => picked.includes(c.name)).map(c => c.id);
    if (ids && !ids.length) { setErr(tx('Vyber aspoň jednoho klienta, nebo zapni „Pro všechny klienty“.')); return; }
    setSaving(true); setErr(null);
    try {
      await createChallenge({ title: title.trim(), metric, target: tons ? Math.round(n * 1000) : Math.round(n), starts, ends, clients: ids });
      flashNext(tx('Výzva vytvořena ✓ Klienti ji uvidí na přehledu.'));
      router.back();
    } catch (e) { setErr(errorText(e)); setSaving(false); }
  }

  if (error) return <Screen edges={['bottom']}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!clients) return <Screen edges={['bottom']}>{loading ? <Loading /> : null}</Screen>;

  return (
    <Screen edges={['bottom']} footer={<>
      <Flash text={err} kind="bad" />
      <Button kind="primary" title={tx('Vytvořit výzvu')} onPress={save} loading={saving} block />
    </>}>
      <Chips label={tx('Rychle ze šablony')} options={TEMPLATES.map(t => ({ value: t.label, label: t.label }))} value={null} onChange={applyTemplate} />
      <Field label={tx('Název')} value={title} onChangeText={setTitle} maxLength={80} placeholder={tx('např. Prosincová výzva – 12 tréninků')} />
      <Chips label={tx('Co se počítá')} options={METRICS.map(x => ({ value: x.key, label: x.label }))} value={metric} onChange={setMetric} />
      <P small muted style={{ marginTop: -8, marginBottom: 10 }}>
        {m.hint}{m.needsGoal ? tx(' – počítá se jen klientům, kteří mají nastavený denní cíl') : ''}
      </P>
      <Field label={tons ? tx('Cíl (tuny)') : tx('Cíl (počet)')} value={target} onChangeText={setTarget} keyboardType="decimal-pad" placeholder={tons ? tx('např. 10') : tx('např. 12')} />

      <H2>{tx('Termín')}</H2>
      <Chips label={tx('Začátek')} options={[{ value: 'today', label: tx('Dnes') }, { value: 'tomorrow', label: tx('Zítra') }, { value: 'monday', label: tx('Od pondělí') }]}
        value={start} onChange={setStart} />
      <Chips label={tx('Délka')} options={[{ value: 'w1', label: tx('1 týden') }, { value: 'w2', label: tx('2 týdny') }, { value: 'month_end', label: tx('Do konce měsíce') }, { value: 'm1', label: tx('1 měsíc') }]}
        value={length} onChange={setLength} />
      <P bold>{fmtDate(starts)} – {fmtDate(ends)}</P>

      <H2>{tx('Pro koho')}</H2>
      <Toggle label={tx('Pro všechny klienty')} value={everyone} onChange={setEveryone}
        hint={everyone ? tx('Uvidí ji všech {length} klientů i ti, kteří přibudou.', { length: clients.length }) : tx('Vyber klienty níže.')} />
      {!everyone && (
        clients.length ? <MultiChips options={clients.map(c => c.name)} value={picked} onChange={setPicked} />
          : <P small muted>{tx('Zatím nemáš klienty.')}</P>
      )}
    </Screen>
  );
}
