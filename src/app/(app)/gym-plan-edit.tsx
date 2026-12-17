import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { levelLabel, PLAN_LEVELS } from '@/components/GymPlans';
import { ModuleOff } from '@/components/ModuleOff';
import { Button, Card, Chips, ErrorBox, Field, Flash, H2, Loading, P, Screen } from '@/components/ui';
import { gymPlanDelete, gymPlanSave, gymPlansList, type GymPlan, type PlanInput, type PlanLevel } from '@/lib/clubs';
import { useLoad } from '@/lib/data';
import { tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';
import { errorText } from '@/lib/supabase';
import { colors } from '@/theme';

type ExRow = { name: string; sets: string; reps: string; weight: string };
type DayRow = { name: string; exercises: ExRow[] };
const emptyEx = (): ExRow => ({ name: '', sets: '3', reps: '10', weight: '' });
const dayName = (i: number) => tx('Den {x}', { x: 'ABCDEFG'[i] });

/** Nový tréninkový plán posilovny nebo úprava (`gym`, volitelně `id`) */
export default function GymPlanEditScreen() {
  const { gym, id } = useLocalSearchParams<{ gym: string; id?: string }>();
  const { on } = useModules();
  const { data, error, reload } = useLoad(async () => (id ? (await gymPlansList(gym)).list.find(p => p.id === id) ?? null : null), [gym, id]);
  if (!on.clubs || !on.social) return <ModuleOff text={tx('Účty posiloven teď nejsou zapnuté.')} />;
  if (error) return <Screen edges={['bottom']}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (id && data === null) return <Screen edges={['bottom']}><Loading /></Screen>;
  return <Form key={id ?? 'new'} gym={gym} id={id ?? null} plan={data} />;
}

function Form({ gym, id, plan }: { gym: string; id: string | null; plan: GymPlan | null }) {
  const [title, setTitle] = useState(plan?.title ?? '');
  const [description, setDescription] = useState(plan?.description ?? '');
  const [level, setLevel] = useState<PlanLevel>(plan?.level ?? 'beginner');
  const [perWeek, setPerWeek] = useState(plan?.per_week ?? 3);
  const [days, setDays] = useState<DayRow[]>(() => plan
    ? plan.days.map(d => ({ name: d.name, exercises: d.exercises.map(e => ({ name: e.name, sets: String(e.sets), reps: String(e.reps), weight: e.weight ? String(e.weight) : '' })) }))
    : [{ name: dayName(0), exercises: [emptyEx()] }]);
  const [busy, setBusy] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const back = () => router.canGoBack() ? router.back() : router.replace({ pathname: '/gym-plans/[id]', params: { id: gym } });

  const setDay = (i: number, f: (d: DayRow) => DayRow) => setDays(ds => ds.map((d, k) => (k === i ? f(d) : d)));
  const setEx = (i: number, j: number, k: keyof ExRow, v: string) =>
    setDay(i, d => ({ ...d, exercises: d.exercises.map((e, m) => (m === j ? { ...e, [k]: k === 'name' ? v : v.replace(/[^0-9,.]/g, '') } : e)) }));

  function input(): PlanInput {
    const num = (s: string) => Number(s.replace(',', '.')) || 0;
    return {
      title, description, level, per_week: perWeek,
      days: days.map(d => ({ name: d.name.trim(), exercises: d.exercises.filter(e => e.name.trim())
        .map(e => ({ name: e.name.trim(), sets: num(e.sets), reps: num(e.reps), weight: num(e.weight) })) })),
    };
  }
  async function save() {
    setBusy('save'); setErr(null);
    try { await gymPlanSave(gym, id, input()); back(); } catch (e) { setErr(errorText(e)); } finally { setBusy(null); }
  }
  async function remove() {
    if (!sure) { setSure(true); return; }
    setBusy('del'); setErr(null);
    try { await gymPlanDelete(id!); back(); } catch (e) { setErr(errorText(e)); } finally { setBusy(null); }
  }

  return (
    <Screen edges={['bottom']}>
      <Field label={tx('Název plánu')} value={title} onChangeText={setTitle} maxLength={50} placeholder={tx('např. Začátečník 3× týdně')} />
      <Field label={tx('Popis (nepovinné)')} value={description} onChangeText={setDescription} maxLength={500} multiline
        placeholder={tx('Pro koho je, jak dlouho ho cvičit, na co si dát pozor')} />
      <Chips<PlanLevel> label={tx('Úroveň')} value={level} onChange={setLevel} options={PLAN_LEVELS.map(l => ({ value: l, label: levelLabel(l) }))} />
      <Chips<number> label={tx('Kolikrát týdně')} value={perWeek} onChange={setPerWeek} options={[1, 2, 3, 4, 5, 6].map(n => ({ value: n, label: `${n}×` }))} />

      {days.map((d, i) => (
        <Card key={i} style={{ marginTop: 12 }}>
          <View testID="plan-edit-day">
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
              <Field label={tx('Název tréninku')} value={d.name} onChangeText={v => setDay(i, x => ({ ...x, name: v }))} maxLength={30} style={{ flex: 1 }} />
              {days.length > 1 && (
                <Pressable onPress={() => setDays(ds => ds.filter((_, k) => k !== i))} accessibilityRole="button" hitSlop={6}
                  accessibilityLabel={tx('Odebrat trénink {name}', { name: d.name })}
                  style={{ width: 40, height: 48, marginBottom: 14, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name="trash-outline" size={20} color={colors.bad} />
                </Pressable>
              )}
            </View>
            {d.exercises.map((e, j) => (
              <View key={j} testID="plan-edit-ex" style={{ marginBottom: 4 }}>
                <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6 }}>
                  <Field label={tx('Cvik {n}', { n: j + 1 })} value={e.name} onChangeText={v => setEx(i, j, 'name', v)} maxLength={80}
                    placeholder={j === 0 ? tx('např. Dřep') : undefined} style={{ flex: 1 }} />
                  {d.exercises.length > 1 && (
                    <Pressable onPress={() => setDay(i, x => ({ ...x, exercises: x.exercises.filter((_, m) => m !== j) }))} accessibilityRole="button" hitSlop={6}
                      accessibilityLabel={tx('Odebrat cvik {name}', { name: e.name || String(j + 1) })}
                      style={{ width: 36, height: 48, marginBottom: 14, alignItems: 'center', justifyContent: 'center' }}>
                      <Ionicons name="close" size={20} color={colors.muted} />
                    </Pressable>
                  )}
                </View>
                <View style={{ flexDirection: 'row', gap: 6, marginTop: -6 }}>
                  <Field label={tx('Série')} value={e.sets} onChangeText={v => setEx(i, j, 'sets', v)} keyboardType="number-pad" maxLength={2} style={{ flex: 1 }} />
                  <Field label={tx('Opakování')} value={e.reps} onChangeText={v => setEx(i, j, 'reps', v)} keyboardType="number-pad" maxLength={4} style={{ flex: 1 }} />
                  <Field label={tx('kg (nepovinné)')} value={e.weight} onChangeText={v => setEx(i, j, 'weight', v)} keyboardType="decimal-pad" maxLength={6} style={{ flex: 1 }} />
                </View>
              </View>
            ))}
            {d.exercises.length < 20 && (
              <Button small title={tx('+ Cvik')} style={{ alignSelf: 'flex-start' }} onPress={() => setDay(i, x => ({ ...x, exercises: [...x.exercises, emptyEx()] }))} />
            )}
          </View>
        </Card>
      ))}
      {days.length < 7 && (
        <Button title={tx('+ Další trénink')} style={{ alignSelf: 'flex-start', marginTop: 10 }}
          onPress={() => setDays(ds => [...ds, { name: dayName(ds.length), exercises: [emptyEx()] }])} />
      )}

      <H2>{tx('Zveřejnění')}</H2>
      <P small muted>{tx('Plán uvidí každý v detailu posilovny. Kdo si ho uloží, dostane kopii – pozdější úpravy ji nezmění.')}</P>
      <Flash text={err} kind="bad" />
      <Button kind="primary" block title={id ? tx('Uložit plán') : tx('Zveřejnit plán')} loading={busy === 'save'} disabled={title.trim().length < 2}
        onPress={save} style={{ marginTop: 12 }} />
      {id && <Button kind="bad" block title={sure ? tx('Opravdu smazat? Uložené kopie lidem zůstanou.') : tx('Smazat plán')}
        loading={busy === 'del'} onPress={remove} style={{ marginTop: 8 }} />}
    </Screen>
  );
}
