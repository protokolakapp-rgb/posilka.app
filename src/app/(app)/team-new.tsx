import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { GroupRow } from '@/components/Groups';
import { TeamReward } from '@/components/Teams';
import { Button, Chips, Field, Flash, H2, P, Screen } from '@/components/ui';
import { GC_METRICS, gcMetric, type GcMetric } from '@/lib/competitions';
import { useLoad } from '@/lib/data';
import { flashNext } from '@/lib/flash';
import { dayOffset, fmtShort, parseDate, parseNum } from '@/lib/format';
import { groupsList, type Group } from '@/lib/groups';
import { tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';
import { teamCreate } from '@/lib/teams';
import { errorText } from '@/lib/supabase';

type Kind = 'goal' | 'battle';

/** Nová týmová výzva skupiny: společný cíl nebo souboj s jinou skupinou */
export default function TeamNew() {
  const { group } = useLocalSearchParams<{ group: string }>();
  const { on } = useModules();
  const [kind, setKind] = useState<Kind>('goal');
  const [title, setTitle] = useState('');
  const [metric, setMetric] = useState<GcMetric>('workouts');
  const [target, setTarget] = useState('');
  const [days, setDays] = useState(30);
  const [start, setStart] = useState<'today' | 'monday'>('today');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [other, setOther] = useState<Group | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { const t = setTimeout(() => setQuery(q.trim()), 400); return () => clearTimeout(t); }, [q]);
  const groups = useLoad(() => (kind === 'battle' ? groupsList(query) : Promise.resolve([] as Group[])), [kind, query]);
  const dow = parseDate(dayOffset(0)).getDay();
  const nextMonday = dayOffset(dow === 1 ? 7 : (8 - dow) % 7 || 7);
  const m = gcMetric(metric);
  const tonnage = metric === 'tonnage';

  async function create() {
    setErr(null);
    const tg = tonnage ? parseNum(target) * 1000 : Math.round(parseNum(target));
    if (kind === 'goal' && !(tg > 0)) { setErr(tx('Zadej cíl výzvy.')); return; }
    if (kind === 'battle' && !other) { setErr(tx('Vyber skupinu, kterou chcete vyzvat.')); return; }
    setBusy(true);
    try {
      await teamCreate({ group, kind, other: other?.id ?? null, title: title.trim() || defaultTitle(), metric, target: kind === 'goal' ? tg : null,
        starts: start === 'today' ? dayOffset(0) : nextMonday, days });
      flashNext(kind === 'goal' ? tx('Společný cíl je venku – do toho! 💪') : tx('Výzva odeslaná – čeká na přijetí druhou skupinou.'));
      router.back();
    } catch (e) { setErr(errorText(e)); setBusy(false); }
  }
  const defaultTitle = () => (kind === 'goal' ? tx('Společně: {what}', { what: m.label }) : tx('Souboj: {what}', { what: m.label }));

  return (
    <Screen edges={['bottom']} footer={<Button kind="primary" block title={kind === 'goal' ? tx('Spustit výzvu') : tx('Vyzvat skupinu')} onPress={create} loading={busy} />}>
      <Flash text={err} kind="bad" />
      <Chips label={tx('Druh výzvy')} options={[{ value: 'goal' as const, label: tx('Společný cíl') }, { value: 'battle' as const, label: tx('Proti jiné skupině') }]}
        value={kind} onChange={v => { setKind(v); setErr(null); }} />
      <P small muted style={{ marginTop: -6, marginBottom: 12 }}>
        {kind === 'goal' ? tx('Všichni členové sbírají dohromady – třeba 100 tréninků za měsíc.') : tx('Správce druhé skupiny výzvu přijme. Vyhrává vyšší průměr na člena.')}
      </P>
      <Chips label={tx('Co se počítá')} options={GC_METRICS.map(x => ({ value: x.key, label: x.label }))} value={metric} onChange={setMetric} />
      <P small muted style={{ marginTop: -6, marginBottom: 12 }}>{m.hint}</P>
      {kind === 'goal' && (
        <Field label={tonnage ? tx('Cíl pro celou skupinu (t)') : tx('Cíl pro celou skupinu')} value={target} onChangeText={setTarget} keyboardType="decimal-pad"
          placeholder={tonnage ? tx('např. 50') : tx('např. 100')} />
      )}
      <Field label={tx('Název (nepovinné)')} value={title} onChangeText={setTitle} maxLength={60} placeholder={defaultTitle()} />
      <Chips label={tx('Délka')} options={[7, 14, 30, 60].map(d => ({ value: d, label: tx('{n} dní', { n: d }) }))} value={days} onChange={setDays} />
      <Chips label={tx('Začátek')} options={[{ value: 'today' as const, label: tx('Dnes') }, { value: 'monday' as const, label: tx('Od pondělí {d}', { d: fmtShort(nextMonday) }) }]}
        value={start} onChange={setStart} />

      {kind === 'battle' && (
        <View>
          <H2>{tx('Koho vyzvete')}</H2>
          {other ? (
            <View style={{ gap: 6 }}>
              <GroupRow g={other} first />
              <Button small title={tx('Vybrat jinou')} onPress={() => setOther(null)} style={{ alignSelf: 'flex-start' }} />
            </View>
          ) : <>
            <Field value={q} onChangeText={setQ} placeholder={tx('Hledat skupinu')} autoCorrect={false} />
            {(groups.data ?? []).filter(x => x.id !== group).slice(0, 15).map((x, i) => (
              <View key={x.id}>
                <GroupRow g={x} first={i === 0} />
                <Button small kind="primary" title={tx('Vyzvat {name}', { name: x.name })} onPress={() => setOther(x)} style={{ alignSelf: 'flex-start', marginBottom: 8 }} />
              </View>
            ))}
            {groups.data && groups.data.filter(x => x.id !== group).length === 0 && <P small muted>{tx('Nic nenalezeno.')}</P>}
          </>}
        </View>
      )}
      {on.gamification && <TeamReward />}
    </Screen>
  );
}
