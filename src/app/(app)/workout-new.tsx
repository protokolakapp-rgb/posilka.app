import Ionicons from '@expo/vector-icons/Ionicons';
import { Redirect, router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, Text, TextInput, Vibration, View } from 'react-native';
import { useAchievements } from '@/components/Badges';
import { DayChips } from '@/components/DayChips';
import { Button, Chips, Empty, ErrorBox, Field, Flash, H2, Loading, P, Screen, s as ui } from '@/components/ui';
import { useMe } from '@/lib/auth';
import { createWorkout, defaultExercises, getClients, getWorkouts, personalRecords, useLoad } from '@/lib/data';
import { flashNext } from '@/lib/flash';
import { advance, exKey, plannedSession } from '@/lib/program';
import { getProgram, updateProgram } from '@/lib/programs';
import { dayOffset, fmtNum, parseNum } from '@/lib/format';
import { getLang, tn, tx, u } from '@/lib/i18n';
import { errorText } from '@/lib/supabase';
import { RpeChips } from '@/components/Sport';
import type { Workout } from '@/lib/types';
import {
  bestE1rm, clearDraft, getTemplate, groupRows, lastSets, loadDraft, saveDraft, saveTemplate, setsText, toRows, touchTemplate, updateWorkout,
  type Draft, type DraftGroup, type ExGroup,
} from '@/lib/workouts';
import { card, colors, fonts, radius } from '@/theme';
import { play } from '@/lib/sound';

type Mode = 'workout' | 'edit' | 'template';
const REST = [60, 90, 120, 180];
/** čas mimo render (pravidlo čistých komponent) */
const nowMs = () => Date.now();
const numStr = (v: number) => (v ? String(v).replace('.', ',') : '');
const toDraft = (g: ExGroup[], done = false): DraftGroup[] => g.map(x => ({ name: x.name, sets: x.sets.map(s => ({ reps: s.reps ? String(s.reps) : '', weight: numStr(s.weight), done })) }));

/**
 * Trénink: živě (série odškrtáváš, běží pauza), zpětný zápis, úprava uloženého tréninku i šablona.
 * Parametry: ?template=<id> spustit šablonu · ?program=<id> další den programu · ?repeat=<id> zopakovat trénink · ?edit=<id> upravit · ?tpl=new|<id> upravit šablonu
 */
export default function WorkoutEditor() {
  const me = useMe();
  const achievements = useAchievements();
  const p = useLocalSearchParams<{ client?: string; template?: string; repeat?: string; edit?: string; tpl?: string; program?: string }>();
  const mode: Mode = p.tpl ? 'template' : p.edit ? 'edit' : 'workout';
  const trainer = me.role === 'trainer';

  const { data, error, loading, reload } = useLoad(async () => {
    const clients = trainer ? await getClients(me.id) : [];
    const ids = trainer ? clients.map(c => c.id) : [me.id];
    const workouts = ids.length ? await getWorkouts(ids) : [];
    const template = p.template ? await getTemplate(p.template) : p.tpl && p.tpl !== 'new' ? await getTemplate(p.tpl) : null;
    const program = mode === 'workout' && !trainer && p.program ? await getProgram(p.program) : null;
    // rozdělaný trénink má přednost i před programem (nic se nepřepíše)
    const draft = mode === 'workout' && !p.template && !p.repeat ? await loadDraft(me.id) : null;
    return { clients, workouts, template, draft, program };
  }, [me.id, p.template, p.repeat, p.edit, p.tpl, p.program]);

  if (error) return <Screen edges={['bottom']}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!data) return <Screen edges={['bottom']}>{loading ? <Loading /> : null}</Screen>;
  if (trainer && mode !== 'template' && data.clients.length === 0) return <Screen edges={['bottom']}><Empty>{tx('Zatím nemáš žádné klienty.')}</Empty></Screen>;
  const editing = p.edit ? data.workouts.find(w => w.id === p.edit) : undefined;
  if (editing?.kind === 'sport') return <Redirect href={{ pathname: '/sport-new', params: { edit: editing.id } }} />;
  if (mode === 'edit' && (!editing || editing.created_by !== me.id)) return <Screen edges={['bottom']}><Empty>{tx('Trénink nenalezen.')}</Empty></Screen>;
  if (mode === 'template' && p.tpl !== 'new' && !data.template) return <Screen edges={['bottom']}><Empty>{tx('Šablona nenalezena.')}</Empty></Screen>;

  // výchozí stav: rozdělaný trénink, šablona, opakování, úprava, nebo prázdný
  const repeat = p.repeat ? data.workouts.find(w => w.id === p.repeat) : undefined;
  const prog = data.program ? plannedSession(data.program) : null;
  const initial: Draft = data.draft ?? (data.program && prog ? {
    // další den programu s dnešními vahami (v lehkém týdnu snížené)
    v: 1, clientId: me.id, date: dayOffset(0), title: `${data.program.name} – ${prog.day.name}`, note: '',
    groups: toDraft(prog.plan.map(e => ({ name: e.name, sets: Array.from({ length: e.sets }, () => ({ reps: e.reps, weight: e.weight })) }))),
    startedAt: 0, restSec: 120, templateId: null, rpe: null,
    program: { id: data.program.id, plan: prog.plan, deload: prog.deload },
  } : {
    v: 1,
    clientId: editing?.client_id ?? repeat?.client_id ?? (trainer ? p.client ?? data.clients[0]?.id ?? '' : me.id),
    date: editing?.date ?? dayOffset(0),
    title: editing?.title ?? data.template?.name ?? repeat?.title ?? '',
    note: editing?.note ?? '',
    groups: editing ? toDraft(groupRows(editing.exercises), true)
      : data.template ? toDraft(groupRows(data.template.exercises).map(g => {
        // šablona bez vah → doplní váhy z minula
        const last = lastSets(data.workouts, g.name);
        return { ...g, sets: g.sets.map((s, i) => ({ reps: s.reps, weight: s.weight || last?.[Math.min(i, last.length - 1)]?.weight || 0 })) };
      }))
      : repeat ? toDraft(groupRows(repeat.exercises)) : [],
    startedAt: 0,
    restSec: data.template?.rest_sec ?? 90,
    templateId: data.template && mode === 'workout' ? data.template.id : null,
    rpe: editing?.rpe ?? null,
  });
  return <Editor key={`${mode}:${p.edit ?? p.tpl ?? p.template ?? p.repeat ?? p.program ?? ''}`} mode={mode} initial={initial} resumed={!!data.draft}
    workouts={data.workouts} clients={data.clients} editId={editing?.id} templateId={mode === 'template' && p.tpl !== 'new' ? p.tpl! : null}
    meId={me.id} trainer={trainer} onSaved={() => achievements.check()} />;
}

function Editor({ mode, initial, resumed, workouts, clients, editId, templateId, meId, trainer, onSaved }: {
  mode: Mode; initial: Draft; resumed: boolean; workouts: Workout[]; clients: { id: string; name: string }[];
  editId?: string; templateId: string | null; meId: string; trainer: boolean; onSaved: () => void;
}) {
  const [d, setD] = useState<Draft>(() => (initial.startedAt ? initial : { ...initial, startedAt: Date.now() }));
  const [adding, setAdding] = useState(initial.groups.length === 0);
  const [newName, setNewName] = useState('');
  const [restEnd, setRestEnd] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(resumed ? tx('Pokračuješ v rozdělaném tréninku.') : null);
  const [armDiscard, setArmDiscard] = useState(false);
  const live = mode === 'workout';

  // rozdělaný trénink se průběžně ukládá v telefonu (přežije zavření aplikace)
  const first = useRef(true);
  useEffect(() => {
    if (!live) return;
    if (first.current && !resumed) { first.current = false; if (!d.groups.length) return; }
    first.current = false;
    saveDraft(meId, d);
  }, [d, live, meId, resumed]);

  const mine = useMemo(() => workouts.filter(w => w.client_id === d.clientId), [workouts, d.clientId]);
  const e1 = useMemo(() => bestE1rm(mine), [mine]);
  const suggestions = useMemo(() => {
    const count = new Map<string, number>();
    mine.forEach(w => groupRows(w.exercises).forEach(g => count.set(g.name, (count.get(g.name) ?? 0) + 1)));
    defaultExercises().forEach(n => { if (!count.has(n)) count.set(n, 0); });
    return [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], getLang())).map(([n]) => n);
  }, [mine]);

  const patch = (f: (x: Draft) => Draft) => { setD(f); setErr(null); };
  const setGroup = (gi: number, g: DraftGroup | null) => patch(x => ({ ...x, groups: g ? x.groups.map((o, i) => (i === gi ? g : o)) : x.groups.filter((_, i) => i !== gi) }));

  function addExercise(name: string) {
    const n = name.trim();
    if (!n) { setErr(tx('Napiš název cviku, nebo ho vyber z nabídky.')); return; }
    const last = lastSets(mine, n, editId);
    const sets = last ? last.map(s => ({ reps: s.reps ? String(s.reps) : '', weight: numStr(s.weight), done: false }))
      : [0, 1, 2].map(() => ({ reps: '', weight: '', done: false }));
    patch(x => ({ ...x, groups: [...x.groups, { name: n, sets }] }));
    setNewName(''); setAdding(false);
  }

  function toggleDone(gi: number, si: number) {
    const g = d.groups[gi]; const s = g.sets[si];
    if (!s.done && !(Number(s.reps) > 0)) { setErr(tx('Doplň počet opakování.')); return; }
    setGroup(gi, { ...g, sets: g.sets.map((o, i) => (i === si ? { ...o, done: !o.done } : o)) });
    if (!s.done && live) setRestEnd(nowMs() + d.restSec * 1000);
    if (!s.done) play('tick');
  }

  /** Série k uložení: když něco odškrtáš, jen odškrtnuté; jinak všechny vyplněné */
  function collect(forTemplate: boolean): ExGroup[] | string {
    const anyDone = d.groups.some(g => g.sets.some(s => s.done));
    const out: ExGroup[] = [];
    for (const g of d.groups) {
      const sets = [];
      for (const s of g.sets) {
        if (!forTemplate && anyDone && !s.done) continue;
        const reps = Math.round(parseNum(s.reps)); const weight = Math.max(0, parseNum(s.weight));
        if (!reps && !weight) continue;
        if (!reps) return tx('{name}: doplň počet opakování.', { name: g.name });
        sets.push({ reps, weight });
      }
      if (sets.length) out.push({ name: g.name, sets });
    }
    return out.length ? out : tx('Přidej aspoň jeden cvik se sérií.');
  }

  async function finish() {
    const groups = collect(mode === 'template');
    if (typeof groups === 'string') { setErr(groups); return; }
    const exercises = toRows(groups);
    setSaving(true); setErr(null);
    try {
      if (mode === 'template') {
        if (!d.title.trim()) { setErr(tx('Pojmenuj šablonu.')); setSaving(false); return; }
        await saveTemplate({ id: templateId ?? undefined, name: d.title, exercises, rest_sec: d.restSec });
        flashNext(tx('Šablona uložená ✓'));
        router.back(); return;
      }
      const minutes = Math.round((nowMs() - d.startedAt) / 60000);
      const duration = live && d.groups.some(g => g.sets.some(s => s.done)) && minutes >= 1 && minutes <= 600 ? minutes : null;
      const before = personalRecords(mine.filter(w => w.id !== editId));
      let next: string | null = null;
      if (mode === 'edit' && editId) {
        await updateWorkout(editId, { date: d.date, title: d.title.trim() || tx('Trénink'), note: d.note.trim(), exercises, duration, rpe: d.rpe ?? null });
      } else {
        await createWorkout({ client_id: d.clientId, created_by: meId, date: d.date, title: d.title.trim() || tx('Trénink'), note: d.note.trim(), exercises, ...(duration ? { duration_min: duration } : {}), ...(d.rpe ? { rpe: d.rpe } : {}) });
        if (d.templateId) touchTemplate(d.templateId).catch(() => {});
        await clearDraft(meId);
        if (d.program) next = await advanceProgram(d.program, groups);
      }
      onSaved();
      const prs = groups.filter(g => { const top = Math.max(...g.sets.map(s => s.weight)); return top > 0 && (!before[g.name] || top > before[g.name].weight); }).map(g => g.name);
      play(prs.length ? 'fanfare' : 'pop');
      const msg = mode === 'edit' ? tx('Trénink upraven ✓') : prs.length ? tx('Trénink uložen ✓ Nový rekord: {p0}!', { p0: prs.join(', ') }) : tx('Trénink uložen ✓');
      flashNext(next ? `${msg} ${next}` : msg);
      router.back();
    } catch (e) {
      setErr(tx('Neuloženo: {p0}', { p0: errorText(e) }));
      setSaving(false);
    }
  }

  async function saveAsTemplate() {
    const groups = collect(true);
    if (typeof groups === 'string') { setErr(groups); return; }
    try {
      await saveTemplate({ name: d.title.trim() || tx('Trénink'), exercises: toRows(groups), rest_sec: d.restSec });
      setInfo(tx('Uloženo jako šablona „{name}“ – najdeš ji v Tréninky → Šablony.', { name: d.title.trim() || tx('Trénink') }));
    } catch (e) { setErr(errorText(e)); }
  }

  async function discard() {
    if (!armDiscard) { setArmDiscard(true); return; }
    await clearDraft(meId);
    router.back();
  }

  const doneSets = d.groups.reduce((a, g) => a + g.sets.filter(s => s.done).length, 0);
  const title = mode === 'template' ? (templateId ? tx('UPRAVIT ŠABLONU') : tx('NOVÁ ŠABLONA')) : mode === 'edit' ? tx('UPRAVIT TRÉNINK') : tx('TRÉNINK');
  const footerTitle = mode === 'template' ? tx('Uložit šablonu') : mode === 'edit' ? tx('Uložit změny')
    : doneSets ? tx('Dokončit trénink ({n})', { n: tn(doneSets, 'série|série|sérií') }) : tx('Uložit trénink');

  return (
    <Screen edges={['bottom']} footer={<>
      {live && restEnd ? <RestBar end={restEnd} onAdd={() => setRestEnd(e => (e ?? nowMs()) + 15000)} onSkip={() => setRestEnd(null)} /> : null}
      {err ? <Flash text={err} kind="bad" /> : null}
      <Button kind="primary" block loading={saving} onPress={finish} title={saving ? tx('Ukládám…') : footerTitle} />
    </>}>
      <Stack.Screen options={{ title }} />
      <Flash text={info} kind="ok" />

      {mode === 'template' ? (
        <Field label={tx('Název šablony')} value={d.title} onChangeText={t => patch(x => ({ ...x, title: t }))} placeholder={tx('např. Nohy')} maxLength={60} />
      ) : <>
        {trainer && mode === 'workout' && (
          <Chips label={tx('Klient')} options={clients.map(c => ({ value: c.id, label: c.name }))} value={d.clientId} onChange={v => patch(x => ({ ...x, clientId: v }))} />
        )}
        <DayChips value={d.date} onChange={v => patch(x => ({ ...x, date: v }))} />
        <Field label={tx('Název tréninku')} value={d.title} onChangeText={t => patch(x => ({ ...x, title: t }))} placeholder={tx('např. Nohy')} maxLength={80} />
      </>}
      {mode !== 'edit' && (
        <Chips label={tx('Pauza mezi sériemi')} options={REST.map(s => ({ value: s, label: s < 120 ? `${s} s` : `${s / 60} min` }))}
          value={d.restSec} onChange={v => patch(x => ({ ...x, restSec: v }))} />
      )}
      {live && <Elapsed since={d.startedAt} show={doneSets > 0} />}

      {d.groups.map((g, gi) => (
        <ExerciseCard key={`${g.name}-${gi}`} g={g} mode={mode} e1={e1[g.name]} last={mode === 'edit' ? null : lastSets(mine, g.name, editId)}
          onChange={ng => setGroup(gi, ng)} onDone={si => toggleDone(gi, si)} />
      ))}

      {adding ? (
        <View style={{ ...card, padding: 12, marginBottom: 12, gap: 8 }}>
          <H2>{tx('Přidat cvik')}</H2>
          <TextInput style={ui.input} value={newName} onChangeText={setNewName} placeholder={tx('Název cviku')} placeholderTextColor={colors.faint}
            selectionColor={colors.accent} returnKeyType="done" onSubmitEditing={() => addExercise(newName)} accessibilityLabel={tx('Název cviku')} />
          <Chips options={suggestions.filter(n => !newName || n.toLowerCase().includes(newName.trim().toLowerCase())).slice(0, 18).map(n => ({ value: n, label: n }))}
            value={null} onChange={n => addExercise(n)} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button kind="primary" title={tx('Přidat')} onPress={() => addExercise(newName)} style={{ flex: 1 }} />
            {d.groups.length > 0 && <Button title={tx('Zrušit')} onPress={() => { setAdding(false); setNewName(''); }} />}
          </View>
        </View>
      ) : (
        <Button block title={tx('+ Přidat cvik')} onPress={() => setAdding(true)} style={{ marginBottom: 12 }} />
      )}

      {mode !== 'template' && d.groups.length > 0 && <RpeChips value={d.rpe ?? null} onChange={v => patch(x => ({ ...x, rpe: v }))} optional />}
      {mode !== 'template' && (
        <Field label={tx('Poznámka')} value={d.note} onChangeText={t => patch(x => ({ ...x, note: t }))} multiline placeholder={tx('Jak se trénink cítil, co příště změnit…')} />
      )}
      {live && <P muted small>{tx('Odškrtni sérii ✓, až ji odcvičíš – spustí se pauza. Když nic neodškrtneš, uloží se všechny vyplněné série (zpětný zápis).')}</P>}
      {mode !== 'template' && d.groups.length > 0 && (
        <Button small title={tx('Uložit jako šablonu')} onPress={saveAsTemplate} style={{ alignSelf: 'flex-start', marginTop: 10 }} />
      )}
      {live && d.groups.length > 0 && (
        <Button small kind="bad" title={armDiscard ? tx('Opravdu zahodit?') : tx('Zahodit trénink')} onPress={discard} style={{ alignSelf: 'flex-start', marginTop: 10 }} />
      )}
    </Screen>
  );
}

function ExerciseCard({ g, mode, e1, last, onChange, onDone }: {
  g: DraftGroup; mode: Mode; e1?: number; last: { reps: number; weight: number }[] | null; onChange: (g: DraftGroup | null) => void; onDone: (si: number) => void;
}) {
  const [armed, setArmed] = useState(false);
  const setSet = (si: number, patch: Partial<DraftGroup['sets'][number]>) => onChange({ ...g, sets: g.sets.map((s, i) => (i === si ? { ...s, ...patch } : s)) });
  const addSet = () => { const l = g.sets[g.sets.length - 1]; onChange({ ...g, sets: [...g.sets, { reps: l?.reps ?? '', weight: l?.weight ?? '', done: false }] }); };
  const showDone = mode !== 'template';
  return (
    <View style={{ ...card, padding: 12, marginBottom: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={{ flex: 1, fontFamily: fonts.displayBold, fontSize: 20, color: colors.ink }}>{g.name}</Text>
        <Pressable onPress={() => (armed ? onChange(null) : setArmed(true))} accessibilityRole="button" accessibilityLabel={tx('Odebrat {name}', { name: g.name })}
          style={{ height: 36, minWidth: 36, paddingHorizontal: armed ? 10 : 0, borderRadius: radius.sm, borderWidth: 1, borderColor: armed ? colors.bad : colors.lineStrong, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 4 }}>
          <Ionicons name="trash-outline" size={18} color={armed ? colors.bad : colors.ink} />
          {armed && <Text style={{ fontFamily: fonts.bodySemi, fontSize: 13, color: colors.bad }}>{tx('Odebrat?')}</Text>}
        </Pressable>
      </View>
      {(last || e1) && (
        <P small muted style={{ marginTop: 2 }}>
          {[last ? tx('Minule: {s}', { s: setsText(last, u('kg')) }) : null, e1 ? tx('max ≈ {n} kg', { n: fmtNum(e1) }) : null].filter(Boolean).join(' · ')}
        </P>
      )}
      <View style={{ flexDirection: 'row', marginTop: 8, marginBottom: 2 }}>
        <Text style={[ui.label, { width: 28 }]}>#</Text>
        <Text style={[ui.label, { flex: 1, textAlign: 'center' }]}>{u('kg')}</Text>
        <Text style={[ui.label, { flex: 1, textAlign: 'center' }]}>{tx('Opak.')}</Text>
        <View style={{ width: showDone ? 92 : 44 }} />
      </View>
      {g.sets.map((s, si) => (
        <View key={si} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6, opacity: s.done ? 0.75 : 1 }}>
          <Text style={{ width: 22, fontFamily: fonts.displayBold, fontSize: 18, color: colors.muted }}>{si + 1}</Text>
          <TextInput style={[ui.input, { flex: 1, minWidth: 0, width: 0, paddingHorizontal: 4, textAlign: 'center', fontFamily: fonts.display, fontSize: 20, paddingVertical: 6 }, s.done && { backgroundColor: colors.accentSoft }]}
            value={s.weight} onChangeText={t => setSet(si, { weight: t })} keyboardType="decimal-pad" placeholder="0" placeholderTextColor={colors.faint}
            selectionColor={colors.accent} accessibilityLabel={tx('{name}, série {n}, kg', { name: g.name, n: si + 1 })} />
          <TextInput style={[ui.input, { flex: 1, minWidth: 0, width: 0, paddingHorizontal: 4, textAlign: 'center', fontFamily: fonts.display, fontSize: 20, paddingVertical: 6 }, s.done && { backgroundColor: colors.accentSoft }]}
            value={s.reps} onChangeText={t => setSet(si, { reps: t })} keyboardType="number-pad" placeholder="10" placeholderTextColor={colors.faint}
            selectionColor={colors.accent} accessibilityLabel={tx('{name}, série {n}, opakování', { name: g.name, n: si + 1 })} />
          {showDone && (
            <Pressable onPress={() => onDone(si)} accessibilityRole="checkbox" accessibilityState={{ checked: s.done }} accessibilityLabel={tx('{name}, série {n} hotová', { name: g.name, n: si + 1 })}
              style={{ width: 44, height: 44, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: s.done ? colors.accent : 'transparent', borderWidth: 1, borderColor: s.done ? colors.accent : colors.lineStrong }}>
              <Ionicons name="checkmark" size={24} color={s.done ? colors.onAccent : colors.ink} />
            </Pressable>
          )}
          <Pressable onPress={() => onChange(g.sets.length > 1 ? { ...g, sets: g.sets.filter((_, i) => i !== si) } : null)} accessibilityRole="button"
            accessibilityLabel={tx('Odebrat sérii {n}', { n: si + 1 })} style={{ width: 36, height: 44, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="close" size={20} color={colors.muted} />
          </Pressable>
        </View>
      ))}
      <Button small title={tx('+ Série@cvik')} onPress={addSet} style={{ alignSelf: 'flex-start', marginTop: 2 }} />
    </View>
  );
}

/** Odpočet pauzy dole nad tlačítkem */
function RestBar({ end, onAdd, onSkip }: { end: number; onAdd: () => void; onSkip: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(t); }, []);
  const left = Math.ceil((end - now) / 1000);
  const over = left <= 0;
  useEffect(() => { if (left < -8) onSkip(); }, [left, onSkip]);
  useEffect(() => { if (over) { play('rest'); try { Vibration.vibrate([0, 300, 120, 300]); } catch { /* bez vibrací */ } } }, [over]);
  const mm = Math.floor(Math.max(0, left) / 60); const ss = Math.max(0, left) % 60;
  const fg = over ? colors.onAccent : colors.onBar;
  return (
    <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8, padding: 10, borderRadius: radius.md, backgroundColor: over ? colors.accent : colors.bar }}>
      <Ionicons name={over ? 'flash' : 'timer-outline'} size={22} color={fg} />
      <Text style={{ flex: 1, fontFamily: fonts.displayBold, fontSize: 20, color: fg }}>
        {over ? tx('Pauza skončila – další série 💪') : tx('Pauza {t}', { t: `${mm}:${String(ss).padStart(2, '0')}` })}
      </Text>
      {!over && <Pressable onPress={onAdd} accessibilityRole="button" style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.sm, borderWidth: 1, borderColor: fg }}>
        <Text style={{ fontFamily: fonts.bodySemi, color: fg }}>+15 s</Text>
      </Pressable>}
      <Pressable onPress={onSkip} accessibilityRole="button" accessibilityLabel={tx('Přeskočit pauzu')} style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="close" size={22} color={fg} />
      </Pressable>
    </View>
  );
}

/** Jak dlouho trénink trvá (ukáže se po první odškrtnuté sérii) */
function Elapsed({ since, show }: { since: number; show: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  if (!show) return null;
  const m = Math.floor((now - since) / 60000);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 }}>
      <Ionicons name="stopwatch-outline" size={18} color={colors.muted} />
      <P small muted>{tx('Trénuješ {n} min', { n: m })}</P>
    </View>
  );
}

/**
 * Po uloženém tréninku podle programu: posun na další den a nové váhy. Program se načte znovu
 * (mohl se mezitím změnit); když už neexistuje nebo se nepovede uložit, trénink zůstává uložený.
 * Vrací text pro hlášku („Příště: Dřep 102,5 kg“) nebo null.
 */
async function advanceProgram(dp: NonNullable<Draft['program']>, groups: ExGroup[]): Promise<string | null> {
  try {
    const prog = await getProgram(dp.id);
    if (!prog) return null;
    const done: Record<string, { reps: number; weight: number }[]> = {};
    for (const g of groups) (done[exKey(g.name)] ??= []).push(...g.sets);
    const { state, changes } = advance(prog, dp.plan, dp.deload, done, new Date().toISOString());
    await updateProgram(prog.id, { state });
    return changes.length
      ? tx('Příště: {list}', { list: changes.map(c => `${c.name} ${fmtNum(c.to)} ${u('kg')}`).join(', ') })
      : tx('Program pokračuje dalším dnem.');
  } catch { return null; }
}
