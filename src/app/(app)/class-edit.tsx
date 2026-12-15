import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { ModuleOff } from '@/components/ModuleOff';
import { Button, Chips, ErrorBox, Field, Flash, H2, Loading, P, Screen } from '@/components/ui';
import { gymClassDelete, gymClassesList, gymClassSave, gymTeam, type ClassInput, type GymClass, type GymTeam } from '@/lib/clubs';
import { useLoad } from '@/lib/data';
import { weekdayShort } from '@/lib/format';
import { tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';
import { errorText } from '@/lib/supabase';

/** Nová lekce v rozvrhu nebo úprava (`gym`, volitelně `id`). Termíny na 4 týdny dopředu vzniknou samy. */
export default function ClassEditScreen() {
  const { gym, id } = useLocalSearchParams<{ gym: string; id?: string }>();
  const { on } = useModules();
  const { data, error, reload } = useLoad(async () => {
    const [team, list] = await Promise.all([gymTeam(gym), gymClassesList(gym)]);
    return { team, cls: id ? list.find(c => c.id === id) ?? null : null };
  }, [gym, id]);
  if (!on.social || !on.clubs) return <ModuleOff text={tx('Účty posiloven teď nejsou zapnuté.')} />;
  if (error) return <Screen edges={['bottom']}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!data) return <Screen edges={['bottom']}><Loading /></Screen>;
  return <Form key={id ?? 'new'} gym={gym} cls={data.cls} team={data.team} />;
}

function Form({ gym, cls, team }: { gym: string; cls: GymClass | null; team: GymTeam }) {
  const manager = team.my_role === 'owner' || team.my_role === 'manager';
  const [f, setF] = useState<ClassInput>(() => ({
    title: cls?.title ?? '', description: cls?.description ?? '', trainer_id: cls?.trainer?.id ?? null,
    weekday: cls?.weekday ?? 1, start_time: cls?.start_time ?? '18:00', duration_min: cls?.duration_min ?? 60,
    capacity: cls?.capacity ?? 12, room: cls?.room ?? '', book_days: cls?.book_days ?? 7, cancel_hours: cls?.cancel_hours ?? 2,
  }));
  const [cap, setCap] = useState(String(f.capacity));
  const [busy, setBusy] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = <K extends keyof ClassInput>(k: K) => (v: ClassInput[K]) => setF(x => ({ ...x, [k]: v }));

  async function save() {
    setBusy('save'); setErr(null);
    try {
      await gymClassSave(gym, cls?.id ?? null, { ...f, capacity: Number(cap) || 0 });
      router.replace({ pathname: '/gym-manage/[id]', params: { id: gym, tab: 'rozvrh' } });
    } catch (e) { setErr(errorText(e)); } finally { setBusy(null); }
  }
  async function remove() {
    if (!sure) { setSure(true); return; }
    setBusy('del'); setErr(null);
    try { await gymClassDelete(cls!.id); router.replace({ pathname: '/gym-manage/[id]', params: { id: gym, tab: 'rozvrh' } }); }
    catch (e) { setErr(errorText(e)); } finally { setBusy(null); }
  }
  const trainers = team.staff.map(p => ({ value: p.id, label: p.name }));

  return (
    <Screen edges={['bottom']}>
      <Field label={tx('Název lekce')} value={f.title} onChangeText={set('title')} maxLength={60} placeholder={tx('např. BJJ začátečníci')} />
      <Field label={tx('Popis (nepovinné)')} value={f.description} onChangeText={set('description')} multiline maxLength={500}
        placeholder={tx('Pro koho je, co si vzít s sebou')} />
      <Chips<number> label={tx('Den v týdnu')} value={f.weekday} onChange={set('weekday')}
        options={[1, 2, 3, 4, 5, 6, 7].map(d => ({ value: d, label: weekdayShort(d) }))} />
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
        <Field label={tx('Začátek')} value={f.start_time} onChangeText={set('start_time')} placeholder="18:00" maxLength={5}
          keyboardType="numbers-and-punctuation" style={{ flex: 1 }} />
        <Field label={tx('Kapacita')} value={cap} onChangeText={t => setCap(t.replace(/[^0-9]/g, ''))} keyboardType="number-pad" maxLength={3} style={{ flex: 1 }} />
      </View>
      <Chips<number> label={tx('Délka')} value={f.duration_min} onChange={set('duration_min')}
        options={[30, 45, 60, 75, 90, 120].map(m => ({ value: m, label: `${m} min` }))} />
      <Field label={tx('Sál (nepovinné)')} value={f.room} onChangeText={set('room')} maxLength={40} placeholder={tx('např. Tatami')} style={{ marginTop: 8 }} />
      {manager
        ? <Chips<string> label={tx('Vede')} value={f.trainer_id ?? ''} onChange={v => set('trainer_id')(v || null)}
            options={[{ value: '', label: tx('Bez trenéra') }, ...trainers]} />
        : <P small muted>{tx('Lekci povedeš ty.')}</P>}

      <H2>{tx('Přihlašování')}</H2>
      <Chips<number> label={tx('Přihlásit se jde nejdřív')} value={f.book_days} onChange={set('book_days')}
        options={[1, 2, 7, 14].map(d => ({ value: d, label: d === 1 ? tx('den předem') : tx('{n} dní předem', { n: d }) }))} />
      <Chips<number> label={tx('Odhlásit se jde nejpozději')} value={f.cancel_hours} onChange={set('cancel_hours')}
        options={[0, 2, 6, 12, 24].map(h => ({ value: h, label: h === 0 ? tx('do začátku') : tx('{n} h předem', { n: h }) }))} />
      <P small muted style={{ marginTop: 6 }}>{tx('Když je plno, další se přihlásí jako náhradník a posune se sám, jakmile se někdo odhlásí.')}</P>

      <Flash text={err} kind="bad" />
      <Button kind="primary" block title={cls ? tx('Uložit lekci') : tx('Přidat do rozvrhu')} loading={busy === 'save'} onPress={save} style={{ marginTop: 12 }} />
      {cls && <Button kind="bad" block title={sure ? tx('Opravdu odebrat? Přihlášení dostanou upozornění.') : tx('Odebrat z rozvrhu')}
        loading={busy === 'del'} onPress={remove} style={{ marginTop: 8 }} />}
    </Screen>
  );
}
