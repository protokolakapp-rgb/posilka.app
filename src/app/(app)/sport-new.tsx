import Ionicons from '@expo/vector-icons/Ionicons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useAchievements } from '@/components/Badges';
import { RpeChips, SportPicker } from '@/components/Sport';
import { Button, Chips, Empty, ErrorBox, Field, Flash, Loading, Row, Screen } from '@/components/ui';
import { useMe } from '@/lib/auth';
import { createWorkout, getWorkouts, useLoad } from '@/lib/data';
import { flashNext } from '@/lib/flash';
import { dayName, dayOffset, fmtNum, fmtShort, parseNum } from '@/lib/format';
import { tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';
import { isCombat, sportOf, workoutLoad } from '@/lib/sports';
import { errorText } from '@/lib/supabase';
import type { Combat, Workout } from '@/lib/types';
import { updateSportWorkout } from '@/lib/workouts';
import { colors, fonts, radius } from '@/theme';
import { play } from '@/lib/sound';

const MINUTES = [30, 45, 60, 75, 90, 120];

/** Sportovní trénink: sport, kdy, jak dlouho, jak náročně (a vzdálenost u vytrvalosti). ?edit=<id> upravit · ?repeat=<id> zopakovat · ?sport=<klíč> */
export default function SportNew() {
  const me = useMe();
  const p = useLocalSearchParams<{ edit?: string; repeat?: string; sport?: string; minutes?: string; rounds?: string; round_min?: string }>();
  const { data, error, reload } = useLoad(() => getWorkouts([me.id]), [me.id]);
  if (error) return <Screen edges={['bottom']}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!data) return <Screen edges={['bottom']}><Loading /></Screen>;
  const edit = p.edit ? data.find(w => w.id === p.edit) : undefined;
  if (p.edit && (!edit || edit.created_by !== me.id || edit.kind !== 'sport')) return <Screen edges={['bottom']}><Empty>{tx('Trénink nenalezen.')}</Empty></Screen>;
  const from = edit ?? (p.repeat ? data.find(w => w.id === p.repeat) : undefined);
  // naposledy použité sporty nahoře v nabídce rychlé volby
  const recent = [...new Set(data.filter(w => w.kind === 'sport' && w.sport).map(w => w.sport!))].slice(0, 4);
  // techniky z minulých tréninků (nejčastější nahoře) – rychlá volba v deníku techniky
  const count = new Map<string, number>();
  data.forEach(w => w.combat?.techniques?.forEach(t => count.set(t, (count.get(t) ?? 0) + 1)));
  const techniques = [...count.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t).slice(0, 12);
  // z kolového časovače: sport, minuty, kola
  const timer = p.rounds ? { minutes: Number(p.minutes) || 0, rounds: Number(p.rounds) || 0, round_min: Number(p.round_min) || 0 } : null;
  return <Form key={p.edit ?? p.repeat ?? p.sport ?? 'new'} meId={me.id} edit={edit} from={from} recent={recent} initialSport={p.sport ?? null}
    timer={timer} techniques={techniques} />;
}

function Form({ meId, edit, from, recent, initialSport, timer, techniques }: {
  meId: string; edit?: Workout; from?: Workout; recent: string[]; initialSport: string | null;
  timer: { minutes: number; rounds: number; round_min: number } | null; techniques: string[];
}) {
  const achievements = useAchievements();
  const { on } = useModules();
  const [sport, setSport] = useState<string | null>(from?.sport ?? initialSport ?? recent[0] ?? null);
  const [date, setDate] = useState(edit?.date ?? dayOffset(0));
  const [title, setTitle] = useState(edit?.title ?? '');
  const [minutes, setMinutes] = useState(timer?.minutes ? String(timer.minutes) : from?.duration_min ? String(from.duration_min) : '60');
  // modul Sporty: kola, kola sparingu, techniky (u bojových sportů)
  const fc = edit?.combat ?? (from?.combat ? { rounds: from.combat.rounds, round_min: from.combat.round_min } : null);
  const [rounds, setRounds] = useState(timer?.rounds ? String(timer.rounds) : fc?.rounds ? String(fc.rounds) : '');
  const [roundMin, setRoundMin] = useState(timer?.round_min ? String(timer.round_min).replace('.', ',') : fc?.round_min ? String(fc.round_min).replace('.', ',') : '');
  const [sparring, setSparring] = useState(edit?.combat?.sparring ? String(edit.combat.sparring) : '');
  const [techs, setTechs] = useState<string[]>(edit?.combat?.techniques ?? []);
  const [tech, setTech] = useState('');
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
    // kola a techniky jen u bojových sportů se zapnutým modulem; s vypnutým modulem se uložené hodnoty nemění
    let combat: Combat | null | undefined = undefined;
    if (on.sports && isCombat(sport)) {
      const r = Math.round(parseNum(rounds)), rm = parseNum(roundMin), sp = Math.round(parseNum(sparring));
      const c: Combat = {
        ...(r >= 1 && r <= 50 ? { rounds: r } : {}), ...(rm >= 0.25 && rm <= 15 ? { round_min: Math.round(rm * 100) / 100 } : {}),
        ...(sp >= 1 && sp <= 50 ? { sparring: sp } : {}), ...(techs.length ? { techniques: techs.slice(0, 20) } : {}),
      };
      combat = Object.keys(c).length ? c : null;
    } else if (on.sports) combat = null;
    else combat = edit?.combat ?? null;
    try {
      if (edit) await updateSportWorkout(edit.id, { date, title: t, note: note.trim(), sport, duration: min, rpe, distance: dist, combat });
      else await createWorkout({ client_id: meId, created_by: meId, date, title: t, note: note.trim(), exercises: [], kind: 'sport', sport, duration_min: min, rpe,
        ...(dist ? { distance_km: dist } : {}), ...(combat ? { combat } : {}) });
      achievements.check();
      play('pop');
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
      {on.sports && isCombat(sport) && (
        <View style={{ marginBottom: 6 }}>
          <Row style={{ alignItems: 'flex-end', marginBottom: 6 }}>
            <Text style={{ fontFamily: fonts.displayBold, fontSize: 20, color: colors.ink }}>{tx('Kola a sparing')}</Text>
            {!edit && (
              <Button small title={tx('Kolový časovač')} onPress={() => router.push({ pathname: '/round-timer', params: { sport: sport! } })} />
            )}
          </Row>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}><Field label={tx('Kola')} value={rounds} onChangeText={setRounds} keyboardType="number-pad" placeholder="5" /></View>
            <View style={{ flex: 1 }}><Field label={tx('Minut na kolo')} value={roundMin} onChangeText={setRoundMin} keyboardType="decimal-pad" placeholder="3" /></View>
            <View style={{ flex: 1 }}><Field label={tx('Z toho sparing')} value={sparring} onChangeText={setSparring} keyboardType="number-pad" placeholder="0" /></View>
          </View>
          <Text style={{ fontFamily: fonts.bodySemi, fontSize: 13, color: colors.muted, marginBottom: 6 }}>{tx('Technika')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
            {techs.map(t => (
              <Pressable key={t} onPress={() => setTechs(x => x.filter(y => y !== t))} accessibilityRole="button" accessibilityLabel={tx('Odebrat techniku {t}', { t })}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, height: 32, borderRadius: radius.pill, backgroundColor: colors.ink }}>
                <Text style={{ fontFamily: fonts.bodySemi, fontSize: 13, color: colors.inverse }}>{t}</Text>
                <Ionicons name="close" size={14} color={colors.inverse} />
              </Pressable>
            ))}
            {techniques.filter(t => !techs.includes(t)).slice(0, 8).map(t => (
              <Pressable key={t} onPress={() => setTechs(x => (x.length < 20 ? [...x, t] : x))} accessibilityRole="button" accessibilityLabel={tx('Přidat techniku {t}', { t })}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, height: 32, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.lineStrong }}>
                <Ionicons name="add" size={14} color={colors.ink} />
                <Text style={{ fontFamily: fonts.bodySemi, fontSize: 13, color: colors.ink }}>{t}</Text>
              </Pressable>
            ))}
          </View>
          <Row style={{ alignItems: 'center' }}>
            <View style={{ flex: 1 }}>
              <Field value={tech} onChangeText={setTech} placeholder={tx('např. jab-cross, armbar, low kick')} maxLength={60} style={{ marginBottom: 0 }}
                returnKeyType="done" onSubmitEditing={() => { const t = tech.trim(); if (t && !techs.includes(t) && techs.length < 20) setTechs(x => [...x, t]); setTech(''); }} />
            </View>
            <Pressable onPress={() => { const t = tech.trim(); if (t && !techs.includes(t) && techs.length < 20) setTechs(x => [...x, t]); setTech(''); }}
              disabled={!tech.trim()} accessibilityRole="button" accessibilityLabel={tx('Přidat techniku')}
              style={{ width: 48, height: 48, borderRadius: radius.md, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center', opacity: tech.trim() ? 1 : 0.4 }}>
              <Ionicons name="add" size={26} color={colors.inverse} />
            </Pressable>
          </Row>
          <View style={{ height: 14 }} />
        </View>
      )}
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
