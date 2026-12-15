import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Button, Chips, Field, Flash, P, Screen } from '@/components/ui';
import { GchReward } from '@/components/GymChallenges';
import { GC_METRICS, gcMetric, type GcMetric } from '@/lib/competitions';
import { flashNext } from '@/lib/flash';
import { dayOffset, fmtShort, parseDate, parseNum } from '@/lib/format';
import { gymChallengeCreate, type GchKind } from '@/lib/gymChallenges';
import { tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';
import { errorText } from '@/lib/supabase';

/** Nová výzva posilovny: každý sám (cíl na člověka) nebo společný cíl (součet) */
export default function GymChallengeNew() {
  const { gym } = useLocalSearchParams<{ gym: string }>();
  const { on } = useModules();
  const [kind, setKind] = useState<GchKind>('personal');
  const [metric, setMetric] = useState<GcMetric>('workouts');
  const [target, setTarget] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [days, setDays] = useState(30);
  const [start, setStart] = useState<'today' | 'monday'>('today');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const dow = parseDate(dayOffset(0)).getDay();
  const nextMonday = dayOffset(dow === 1 ? 7 : (8 - dow) % 7 || 7);
  const m = gcMetric(metric);
  const tonnage = metric === 'tonnage';
  const defaultTitle = () => (kind === 'personal' ? tx('Výzva: {what}', { what: m.label }) : tx('Společně: {what}', { what: m.label }));

  async function create() {
    setErr(null);
    const tg = tonnage ? parseNum(target) * 1000 : Math.round(parseNum(target));
    if (!(tg > 0)) { setErr(tx('Zadej cíl výzvy.')); return; }
    setBusy(true);
    try {
      const id = await gymChallengeCreate(gym, { kind, metric, target: tg, title: title.trim() || defaultTitle(), description: description.trim(),
        starts_on: start === 'today' ? dayOffset(0) : nextMonday, days });
      flashNext(tx('Výzva je venku. Lidé z posilovny dostali upozornění.'));
      router.replace({ pathname: '/gym-challenge/[id]', params: { id } });
    } catch (e) { setErr(errorText(e)); setBusy(false); }
  }

  return (
    <Screen edges={['bottom']} footer={<Button kind="primary" block title={tx('Vyhlásit výzvu')} onPress={create} loading={busy} />}>
      <Flash text={err} kind="bad" />
      <Chips label={tx('Druh výzvy')} options={[{ value: 'personal' as const, label: tx('Každý sám') }, { value: 'together' as const, label: tx('Společný cíl') }]}
        value={kind} onChange={v => { setKind(v); setErr(null); }} />
      <P small muted style={{ marginTop: -6, marginBottom: 12 }}>
        {kind === 'personal' ? tx('Každý, kdo se přidá, se snaží o stejný cíl – třeba 12 tréninků za měsíc. Pořadí podle výsledku.')
          : tx('Všichni, kdo se přidají, sbírají dohromady – třeba 500 tréninků za měsíc.')}
      </P>
      <Chips label={tx('Co se počítá')} options={GC_METRICS.map(x => ({ value: x.key, label: x.label }))} value={metric} onChange={setMetric} />
      <P small muted style={{ marginTop: -6, marginBottom: 12 }}>{m.hint}</P>
      <Field label={kind === 'personal' ? (tonnage ? tx('Cíl na člověka (t)') : tx('Cíl na člověka')) : (tonnage ? tx('Cíl pro všechny dohromady (t)') : tx('Cíl pro všechny dohromady'))}
        value={target} onChangeText={setTarget} keyboardType="decimal-pad" placeholder={kind === 'personal' ? tx('např. 12') : tx('např. 500')} />
      <Field label={tx('Název (nepovinné)')} value={title} onChangeText={setTitle} maxLength={60} placeholder={defaultTitle()} />
      <Field label={tx('Popis (nepovinné)')} value={description} onChangeText={setDescription} maxLength={300} multiline
        placeholder={tx('např. Nejlepší tři dostanou proteinový šejk na baru.')} />
      <Chips label={tx('Délka')} options={[7, 14, 30, 60].map(d => ({ value: d, label: tx('{n} dní', { n: d }) }))} value={days} onChange={setDays} />
      <Chips label={tx('Začátek')} options={[{ value: 'today' as const, label: tx('Dnes') }, { value: 'monday' as const, label: tx('Od pondělí {d}', { d: fmtShort(nextMonday) }) }]}
        value={start} onChange={setStart} />
      <P small muted>{tx('Členové posilovny a lidé, kteří ji mají jako svou, dostanou upozornění. Posilovna může mít najednou nejvýš 3 výzvy.')}</P>
      {on.gamification && <GchReward />}
    </Screen>
  );
}
