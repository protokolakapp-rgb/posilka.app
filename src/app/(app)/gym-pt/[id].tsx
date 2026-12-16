import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { scheduleDay } from '@/components/Classes';
import { HomeRow } from '@/components/HomeRow';
import { ModuleOff } from '@/components/ModuleOff';
import { PtBookingRow, PtTrainerCard } from '@/components/PersonalTraining';
import { Button, Chips, Empty, ErrorBox, Field, Flash, H1, H2, Loading, P, Screen } from '@/components/ui';
import { useLoad } from '@/lib/data';
import { fmtTime } from '@/lib/format';
import { gymDetail } from '@/lib/gyms';
import { tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';
import { gymPtBook, gymPtFree, gymPtTrainers, myPt } from '@/lib/pt';
import { errorText } from '@/lib/supabase';
import { colors, fonts, radius } from '@/theme';

/** Osobní trénink v posilovně: trenér → délka → den → volný čas → žádost. `?trainer=` vybere trenéra rovnou. */
export default function GymPtScreen() {
  const { id, trainer: trainerParam } = useLocalSearchParams<{ id: string; trainer?: string }>();
  const { on } = useModules();
  const { data, error, reload } = useLoad(async () => {
    const [g, trainers] = await Promise.all([gymDetail(id), gymPtTrainers(id)]);
    return { g, trainers };
  }, [id]);
  const mine = useLoad(() => myPt(), [id]);
  const [picked, setPicked] = useState<string | null>(trainerParam ?? null);
  const [dur, setDur] = useState<number | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [time, setTime] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; kind: 'ok' | 'bad' } | null>(null);

  const others = data?.trainers.filter(t => !t.me) ?? [];
  const t = others.find(x => x.trainer.id === picked) ?? (others.length === 1 ? others[0] : null);
  const duration = t ? (dur && t.durations.includes(dur) ? dur : t.durations.includes(60) ? 60 : t.durations[0]) : null;
  const free = useLoad(() => (t && duration ? gymPtFree(id, t.trainer.id, duration) : Promise.resolve(null)), [id, t?.trainer.id, duration]);

  if (!on.clubs || !on.social) return <ModuleOff text={tx('Účty posiloven teď nejsou zapnuté.')} />;
  if (error) return <Screen edges={['bottom']}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!data) return <Screen edges={['bottom']}><Loading /></Screen>;

  const days = free.data ?? [];
  const dayPick = days.find(d => d.day === day) ?? days[0] ?? null;
  const here = (mine.data?.bookings ?? []).filter(b => b.gym.id === id && (b.status === 'pending' || b.status === 'confirmed'));
  const meTrainer = data.trainers.some(x => x.me);

  function choose(tid: string) { setPicked(tid); setDay(null); setTime(null); setMsg(null); }
  async function send() {
    if (!t || !duration || !time) return;
    setBusy(true); setMsg(null);
    try {
      await gymPtBook(id, t.trainer.id, time, duration, note);
      setMsg({ text: tx('Žádost odeslaná ✓ Jak trenér odpoví, dáme ti vědět upozorněním.'), kind: 'ok' });
      setTime(null); setNote('');
      free.reload(); mine.reload();
    } catch (e) {
      setMsg({ text: errorText(e), kind: 'bad' });
      free.reload();
    } finally { setBusy(false); }
  }

  return (
    <Screen edges={['bottom']} onRefresh={() => { reload(); free.reload(); mine.reload(); }}>
      <H1>{data.g.name}</H1>
      {meTrainer && (
        <HomeRow icon="create" title={tx('Moje nabídka osobních tréninků')} sub={tx('Délky, cena a volné časy.')}
          onPress={() => router.push({ pathname: '/gym-manage/[id]', params: { id, tab: 'treninky' } })} />
      )}
      {here.length > 0 && <>
        <H2>{tx('Moje tréninky tady')}</H2>
        {here.map(b => <PtBookingRow key={b.id} b={b} onChanged={() => { mine.reload(); free.reload(); }} />)}
      </>}

      <H2>{tx('Trenér')}</H2>
      {!others.length && <Empty>{tx('Tady teď žádný trenér osobní tréninky nenabízí.')}</Empty>}
      {others.map(x => <PtTrainerCard key={x.trainer.id} t={x} on={t?.trainer.id === x.trainer.id} onPress={() => choose(x.trainer.id)} />)}

      {t && duration && <>
        {t.durations.length > 1 && (
          <Chips label={tx('Jak dlouho')} options={t.durations.map(d => ({ value: d, label: `${d} min` }))} value={duration}
            onChange={d => { setDur(d); setTime(null); }} />
        )}
        <H2>{tx('Kdy')}</H2>
        {free.error ? <Flash text={errorText(free.error)} kind="bad" />
          : !free.data ? <Loading />
          : !days.length ? <P small muted>{tx('Na 14 dní dopředu nemá {name} volný čas. Zkus jinou délku nebo jiného trenéra.', { name: t.trainer.name })}</P>
          : <>
            <Chips options={days.map(d => ({ value: d.day, label: scheduleDay(d.day) }))} value={dayPick?.day ?? null}
              onChange={d => { setDay(d); setTime(null); }} />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }} testID="pt-times">
              {dayPick?.times.map(ts => {
                const sel = ts === time;
                return (
                  <Pressable key={ts} onPress={() => setTime(ts)} accessibilityRole="radio" accessibilityState={{ checked: sel }}
                    style={{ minWidth: 70, alignItems: 'center', paddingVertical: 9, paddingHorizontal: 12, borderRadius: radius.pill, borderWidth: 1,
                      borderColor: sel ? colors.ink : colors.line, backgroundColor: sel ? colors.ink : colors.surface }}>
                    <Text style={{ fontFamily: fonts.bodySemi, fontSize: 15, color: sel ? colors.inverse : colors.ink }}>{fmtTime(ts)}</Text>
                  </Pressable>
                );
              })}
            </View>
          </>}
        {time && <>
          <Field label={tx('Co chceš trénovat? (nepovinné)')} value={note} onChangeText={setNote} maxLength={300} multiline
            placeholder={tx('např. technika dřepu, začínám po pauze')} />
          <P small muted style={{ marginBottom: 8 }}>
            {tx('{name} a tým posilovny uvidí tvoje jméno, přezdívku a termín. Platí se na místě.', { name: t.trainer.name })}
            {t.cancel_hours ? ` ${tx('Potvrzený trénink jde zrušit nejpozději {n} h předem.', { n: t.cancel_hours })}` : ''}
          </P>
        </>}
        <Flash text={msg?.text ?? null} kind={msg?.kind} />
        <Button kind="primary" block disabled={!time} loading={busy}
          title={time ? tx('Požádat o trénink {d} {t}', { d: scheduleDay(dayPick?.day ?? ''), t: fmtTime(time) }) : tx('Vyber čas')} onPress={send} />
      </>}
      {!t && others.length > 1 && <P small muted style={{ marginTop: 8 }}>{tx('Vyber trenéra a ukážou se jeho volné časy.')}</P>}
    </Screen>
  );
}
