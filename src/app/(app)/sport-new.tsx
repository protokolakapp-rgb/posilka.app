import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { useAchievements } from '@/components/Badges';
import { RpeChips, SportPicker } from '@/components/Sport';
import { Button, Chips, Empty, ErrorBox, Field, Flash, Loading, Screen } from '@/components/ui';
import { useMe } from '@/lib/auth';
import { createWorkout, getWorkouts, useLoad } from '@/lib/data';
import { flashNext } from '@/lib/flash';
import { dayName, dayOffset, fmtNum, fmtShort, parseNum } from '@/lib/format';
import { tx } from '@/lib/i18n';
import { sportOf, workoutLoad } from '@/lib/sports';
import { errorText } from '@/lib/supabase';
import type { Workout } from '@/lib/types';
import { updateSportWorkout } from '@/lib/workouts';
import { colors, fonts } from '@/theme';

const MINUTES = [30, 45, 60, 75, 90, 120];

/** Sportovní trénink: sport, kdy, jak dlouho, jak náročně (a vzdálenost u vytrvalosti). ?edit=<id> upravit · ?repeat=<id> zopakovat · ?sport=<klíč> */
export default function SportNew() {
  const me = useMe();
  const p = useLocalSearchParams<{ edit?: string; repeat?: string; sport?: string }>();
  const { data, error, reload } = useLoad(() => getWorkouts([me.id]), [me.id]);
  if (error) return <Screen edges={['bottom']}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!data) return <Screen edges={['bottom']}><Loading /></Screen>;
  const edit = p.edit ? data.find(w => w.id === p.edit) : undefined;
  if (p.edit && (!edit || edit.created_by !== me.id || edit.kind !== 'sport')) return <Screen edges={['bottom']}><Empty>{tx('Trénink nenalezen.')}</Empty></Screen>;
  const from = edit ?? (p.repeat ? data.find(w => w.id === p.repeat) : undefined);
  // naposledy použité sporty nahoře v nabídce rychlé volby
  const recent = [...new Set(data.filter(w => w.kind === 'sport' && w.sport).map(w => w.sport!))].slice(0, 4);
  return <Form key={p.edit ?? p.repeat ?? p.sport ?? 'new'} meId={me.id} edit={edit} from={from} recent={recent} initialSport={p.sport ?? null} />;
}

function Form({ meId, edit, from, recent, initialSport }: { meId: string; edit?: Workout; from?: Workout; recent: string[]; initialSport: string | null }) {
  const achievements = useAchievements();
  const [sport, setSport] = useState<string | null>(from?.sport ?? initialSport ?? recent[0] ?? null);
  const [date, setDate] = useState(edit?.date ?? dayOffset(0));
  const [title, setTitle] = useState(edit?.title ?? '');
  const [minutes, setMinutes] = useState(from?.duration_min ? String(from.duration_min) : '60');
  const [rpe, setRpe] = useState<number | null>(from?.rpe ?? null);
  const [distance, setDistance] = useState(edit?.distance_km ? String(edit.distance_km).replace('.', ',') : '');
  const [note, setNote] = useState(edit?.note ?? '');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const s = sportOf(sport);
  const min = Math.round(parseNum(minutes));
  const km = parseNum(distance);

  async function save() {
    if (!s || !sport) { setErr(tx('Vyber sport.')); return; }
    if (!(min >= 1 && min <= 600)) { setErr(tx('Zadej, jak dlouho trénink trval (1–600 minut).')); return; }
    if (!rpe) { setErr(tx('Vyber, jak náročné to bylo.')); return; }
    setSaving(true); setErr(null);
    const t = title.trim() || s.label;
    const dist = s.distance && km > 0 && km <= 1000 ? Math.round(km * 100) / 100 : null;
    try {
      if (edit) await updateSportWorkout(edit.id, { date, title: t, note: note.trim(), sport, duration: min, rpe, distance: dist });
      else await createWorkout({ client_id: meId, created_by: meId, date, title: t, note: note.trim(), exercises: [], kind: 'sport', sport, duration_min: min, rpe, ...(dist ? { distance_km: dist } : {}) });
      achievements.check();
      flashNext(edit ? tx('Trénink upraven ✓') : tx('{s} uloženo ✓', { s: t }));
      router.back();
    } catch (e) {
      setErr(tx('Neuloženo: {p0}', { p0: errorText(e) }));
      setSaving(false);
    }
  }

  return (
    <Screen edges={['bottom']} footer={<>
      {err ? <Flash text={err} kind="bad" /> : null}
      <Button kind="primary" block loading={saving} onPress={save} title={saving ? tx('Ukládám…') : edit ? tx('Uložit změny') : tx('Uložit trénink')} />
    </>}>
      <Stack.Screen options={{ title: edit ? tx('UPRAVIT TRÉNINK') : tx('SPORT') }} />
      <SportPicker value={sport} recent={recent} onChange={k => { setSport(k); setErr(null); }} />
      <Chips label={tx('Kdy')}
        options={[...new Set([...[0, -1, -2, -3, -4, -5, -6].map(n => dayOffset(n)), date])].map(iso => ({
          value: iso, label: iso === dayOffset(0) ? tx('Dnes') : iso === dayOffset(-1) ? tx('Včera') : `${dayName(iso)} ${fmtShort(iso)}`,
        }))}
        value={date} onChange={setDate} />
      <Chips label={tx('Jak dlouho')} options={MINUTES.map(m => ({ value: String(m), label: m < 60 || m % 60 ? `${m} min` : `${m / 60} h` }))}
        value={MINUTES.includes(min) ? String(min) : null} onChange={setMinutes} />
      <Field label={tx('Minuty')} value={minutes} onChangeText={setMinutes} keyboardType="number-pad" placeholder="60" />
      {s?.distance && <Field label={tx('Vzdálenost (km, nepovinné)')} value={distance} onChangeText={setDistance} keyboardType="decimal-pad" placeholder="5" />}
      <RpeChips value={rpe} onChange={setRpe} />
      {min > 0 && rpe ? (
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, marginBottom: 14 }}>
          <Text style={{ fontFamily: fonts.display, fontSize: 34, color: colors.ink }}>{fmtNum(workoutLoad({ duration_min: min, rpe }))}</Text>
          <Text style={{ fontFamily: fonts.bodySemi, fontSize: 13, color: colors.muted }}>{tx('tréninková zátěž ({m} min × {r})', { m: min, r: rpe })}</Text>
        </View>
      ) : null}
      <Field label={tx('Název (nepovinné)')} value={title} onChangeText={setTitle} placeholder={s?.label ?? tx('např. Sparing')} maxLength={80} />
      <Field label={tx('Poznámka')} value={note} onChangeText={setNote} multiline placeholder={tx('Co jste trénovali, jak ses cítil(a)…')} />
    </Screen>
  );
}
