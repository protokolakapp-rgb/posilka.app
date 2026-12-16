import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { scheduleDay } from '@/components/Classes';
import { ModuleOff } from '@/components/ModuleOff';
import { Button, Chips, ErrorBox, Field, Flash, H2, Loading, P, Screen } from '@/components/ui';
import { gymClassDelete, gymEvents, gymEventSave, gymTeam, type EventInput, type GymEvent, type GymTeam } from '@/lib/clubs';
import { useLoad } from '@/lib/data';
import { dayOffset, fmtTime, isValidDate, localDay } from '@/lib/format';
import { tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';
import { errorText } from '@/lib/supabase';

/** Nová jednorázová akce nebo úprava (`gym`, volitelně `id` = id akce). Jeden termín, přihlašování jako u lekcí. */
export default function EventEditScreen() {
  const { gym, id } = useLocalSearchParams<{ gym: string; id?: string }>();
  const { on } = useModules();
  const { data, error, reload } = useLoad(async () => {
    const [team, list] = await Promise.all([gymTeam(gym), id ? gymEvents(gym) : Promise.resolve([] as GymEvent[])]);
    return { team, ev: id ? list.find(e => e.class_id === id) ?? null : null };
  }, [gym, id]);
  if (!on.social || !on.clubs) return <ModuleOff text={tx('Účty posiloven teď nejsou zapnuté.')} />;
  if (error) return <Screen edges={['bottom']}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!data) return <Screen edges={['bottom']}><Loading /></Screen>;
  return <Form key={id ?? 'new'} gym={gym} id={id ?? null} ev={data.ev} team={data.team} />;
}

const DAYS = 14;

function Form({ gym, id, ev, team }: { gym: string; id: string | null; ev: GymEvent | null; team: GymTeam }) {
  const manager = team.my_role === 'owner' || team.my_role === 'manager';
  const [f, setF] = useState<EventInput>(() => ({
    title: ev?.title ?? '', description: ev?.description ?? '', trainer_id: ev?.trainer?.id ?? null,
    day: ev ? localDay(ev.starts_at) : dayOffset(7), time: ev ? fmtTime(ev.starts_at) : '10:00', duration_min: ev?.duration_min ?? 120,
    capacity: ev?.capacity ?? 20, room: ev?.room ?? '', price: ev?.price ?? '', cancel_hours: ev?.cancel_hours ?? 24,
  }));
  const days = Array.from({ length: DAYS }, (_, i) => dayOffset(i + 1));
  const [typing, setTyping] = useState(!days.includes(f.day));
  const [cap, setCap] = useState(String(f.capacity));
  const [busy, setBusy] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = <K extends keyof EventInput>(k: K) => (v: EventInput[K]) => setF(x => ({ ...x, [k]: v }));
  // zpět na správu (ta se po změně sama načte znovu); bez historie (odkaz zvenku) rovnou na rozvrh
  const back = () => router.canGoBack() ? router.back() : router.replace({ pathname: '/gym-manage/[id]', params: { id: gym, tab: 'rozvrh' } });

  async function save() {
    if (!isValidDate(f.day)) { setErr(tx('Datum napiš jako 2026-12-31.')); return; }
    setBusy('save'); setErr(null);
    try { await gymEventSave(gym, id, { ...f, capacity: Number(cap) || 0, time: f.time.trim().padStart(5, '0') }); back(); }
    catch (e) { setErr(errorText(e)); } finally { setBusy(null); }
  }
  async function remove() {
    if (!sure) { setSure(true); return; }
    setBusy('del'); setErr(null);
    try { await gymClassDelete(id!); back(); } catch (e) { setErr(errorText(e)); } finally { setBusy(null); }
  }
  const trainers = team.staff.map(p => ({ value: p.id, label: p.name }));

  return (
    <Screen edges={['bottom']}>
      <Field label={tx('Název akce')} value={f.title} onChangeText={set('title')} maxLength={60} placeholder={tx('např. Seminář BJJ s hostem')} />
      <Field label={tx('Popis (nepovinné)')} value={f.description} onChangeText={set('description')} multiline maxLength={500}
        placeholder={tx('Program, pro koho je, co si vzít s sebou')} />
      <Chips<string> label={tx('Kdy')} value={typing ? '__other' : f.day}
        options={[...days.map(d => ({ value: d, label: scheduleDay(d) })), { value: '__other', label: tx('Jiné datum') }]}
        onChange={v => { if (v === '__other') { setTyping(true); return; } setTyping(false); set('day')(v); }} />
      {typing && <Field label={tx('Datum')} value={f.day} onChangeText={set('day')} placeholder="RRRR-MM-DD" maxLength={10} keyboardType="numbers-and-punctuation" />}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Field label={tx('Začátek')} value={f.time} onChangeText={set('time')} placeholder="10:00" maxLength={5} keyboardType="numbers-and-punctuation" style={{ flex: 1 }} />
        <Field label={tx('Kapacita')} value={cap} onChangeText={t => setCap(t.replace(/[^0-9]/g, ''))} keyboardType="number-pad" maxLength={3} style={{ flex: 1 }} />
      </View>
      <Chips<number> label={tx('Délka')} value={f.duration_min} onChange={set('duration_min')}
        options={[60, 90, 120, 180, 240].map(m => ({ value: m, label: m < 120 ? `${m} min` : tx('{n} h', { n: m / 60 }) }))} />
      <Field label={tx('Místo (nepovinné)')} value={f.room} onChangeText={set('room')} maxLength={40} placeholder={tx('např. Tatami, venku u vchodu')} />
      <Field label={tx('Cena (nepovinné)')} value={f.price} onChangeText={set('price')} maxLength={120} placeholder={tx('např. 300 Kč, členové zdarma')} />
      {manager
        ? <Chips<string> label={tx('Vede')} value={f.trainer_id ?? ''} onChange={v => set('trainer_id')(v || null)}
            options={[{ value: '', label: tx('Bez trenéra') }, ...trainers]} />
        : <P small muted>{tx('Akci povedeš ty.')}</P>}

      <H2>{tx('Přihlašování')}</H2>
      <P small muted style={{ marginBottom: 8 }}>{tx('Přihlásit se jde hned po zveřejnění. Když je plno, další se přihlásí jako náhradník.')}</P>
      <Chips<number> label={tx('Odhlásit se jde nejpozději')} value={f.cancel_hours} onChange={set('cancel_hours')}
        options={[0, 2, 12, 24, 48].map(h => ({ value: h, label: h === 0 ? tx('do začátku') : tx('{n} h předem', { n: h }) }))} />
      {!id && <P small muted style={{ marginTop: 6 }}>{tx('Po zveřejnění dostanou lidé z posilovny upozornění.')}</P>}
      {id && <P small muted style={{ marginTop: 6 }}>{tx('Když změníš čas, přihlášení dostanou upozornění a přihlášky zůstanou.')}</P>}

      <Flash text={err} kind="bad" />
      <Button kind="primary" block title={id ? tx('Uložit akci') : tx('Zveřejnit akci')} loading={busy === 'save'} onPress={save} style={{ marginTop: 12 }} />
      {id && <Button kind="bad" block title={sure ? tx('Opravdu zrušit? Přihlášení dostanou upozornění.') : tx('Zrušit akci')}
        loading={busy === 'del'} onPress={remove} style={{ marginTop: 8 }} />}
    </Screen>
  );
}
