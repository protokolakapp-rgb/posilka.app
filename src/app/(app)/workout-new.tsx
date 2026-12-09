import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { Button, Chips, Empty, ErrorBox, Field, Flash, H2, ListEnd, Loading, P, Row, Screen, s as ui } from '@/components/ui';
import { useAchievements } from '@/components/Badges';
import { useMe } from '@/lib/auth';
import { createWorkout, defaultExercises, getClients, getWorkouts, personalRecords, useLoad } from '@/lib/data';
import { dayName, dayOffset, fmtNum, fmtShort, parseNum } from '@/lib/format';
import { flashNext } from '@/lib/flash';
import { errorText } from '@/lib/supabase';
import type { Exercise } from '@/lib/types';
import { colors, fonts, radius } from '@/theme';
import { getLang, tn, tx, u } from '@/lib/i18n';

type Entry = { name: string; sets: string; reps: string; weight: string };
const emptyEntry: Entry = { name: '', sets: '', reps: '', weight: '' };

const toExercise = (e: Entry): Exercise => ({
  name: e.name.trim(),
  sets: Math.max(1, Math.round(parseNum(e.sets)) || 1),
  reps: Math.max(1, Math.round(parseNum(e.reps)) || 1),
  weight: Math.max(0, parseNum(e.weight)),
});

/**
 * Zápis tréninku: jeden formulář na cvik → „Přidat“ ho dá do seznamu → „Uložit trénink“ dole.
 * Klepnutím na cvik v seznamu se vrátí do formuláře k úpravě.
 */
export default function WorkoutNew() {
  const me = useMe();
  const achievements = useAchievements();
  const params = useLocalSearchParams<{ client?: string }>();
  const trainer = me.role === 'trainer';
  const [clientId, setClientId] = useState<string | null>(trainer ? params.client ?? null : me.id);
  const [date, setDate] = useState(dayOffset(0));
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [entry, setEntry] = useState<Entry>(emptyEntry);
  const [list, setList] = useState<Exercise[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { data, error: loadError, loading, reload } = useLoad(async () => {
    const clients = trainer ? await getClients(me.id) : [];
    const ids = trainer ? clients.map(c => c.id) : [me.id];
    const workouts = ids.length ? await getWorkouts(ids) : [];
    return { clients, workouts };
  }, [me.id]);

  const suggestions = useMemo(() => {
    const set = new Set(defaultExercises());
    data?.workouts.forEach(w => w.exercises.forEach(e => e.name && set.add(e.name)));
    return [...set].sort((a, b) => a.localeCompare(b, getLang()));
  }, [data]);

  const set = (patch: Partial<Entry>) => { setEntry(e => ({ ...e, ...patch })); setError(null); };

  function add() {
    if (!entry.name.trim()) { setError(tx('Napiš název cviku, nebo ho vyber z nabídky.')); return; }
    setList(l => [...l, toExercise(entry)]);
    // série a opakování nechá – další cvik bývá podobný
    setEntry(e => ({ ...e, name: '', weight: '' }));
    setError(null);
  }

  function edit(i: number) {
    const x = list[i];
    setEntry({ name: x.name, sets: String(x.sets), reps: String(x.reps), weight: x.weight ? String(x.weight).replace('.', ',') : '' });
    setList(l => l.filter((_, j) => j !== i));
  }

  async function save() {
    if (!clientId) { setError(tx('Vyber klienta.')); return; }
    // rozepsaný cvik, který ještě nebyl přidaný, se uloží taky
    const exercises = entry.name.trim() ? [...list, toExercise(entry)] : list;
    if (!exercises.length) { setError(tx('Přidej aspoň jeden cvik.')); return; }
    setSaving(true); setError(null);
    try {
      const before = personalRecords((data?.workouts ?? []).filter(w => w.client_id === clientId));
      await createWorkout({ client_id: clientId, created_by: me.id, date, title: title.trim() || tx('Trénink'), note: note.trim(), exercises });
      achievements.check();
      const prs = exercises.filter(e => e.weight > 0 && (!before[e.name] || e.weight > before[e.name].weight)).map(e => e.name);
      flashNext(prs.length ? tx('Trénink uložen ✓ Nový rekord: {p0}!', { p0: prs.join(', ') }) : tx('Trénink uložen ✓'));
      router.back();
    } catch (e) {
      setError(tx('Neuloženo: {p0}', { p0: errorText(e) }));
      setSaving(false);
    }
  }

  if (loadError) return <Screen edges={['bottom']}><ErrorBox error={loadError} onRetry={reload} /></Screen>;
  if (!data) return <Screen edges={['bottom']}>{loading ? <Loading /> : null}</Screen>;
  if (trainer && data.clients.length === 0) return <Screen edges={['bottom']}><Empty>{tx('Zatím nemáš žádné klienty.')}</Empty></Screen>;

  const count = list.length + (entry.name.trim() ? 1 : 0);

  return (
    <Screen
      edges={['bottom']}
      footer={<>
        {error ? <Flash text={error} kind="bad" /> : null}
        <Button kind="primary" block loading={saving} onPress={save}
          title={saving ? tx('Ukládám…') : count ? tx('Uložit trénink ({n})', { n: tn(count, 'cvik|cviky|cviků') }) : tx('Uložit trénink')} />
      </>}
    >
      {trainer && (
        <Chips label={tx('Klient')} options={data.clients.map(c => ({ value: c.id, label: c.name }))} value={clientId} onChange={setClientId} />
      )}
      <Chips
        label={tx('Kdy')}
        options={[0, -1, -2, -3, -4, -5, -6].map(d => {
          const iso = dayOffset(d);
          return { value: iso, label: d === 0 ? tx('Dnes') : d === -1 ? tx('Včera') : `${dayName(iso)} ${fmtShort(iso)}` };
        })}
        value={date}
        onChange={setDate}
      />
      <Field label={tx('Název tréninku')} value={title} onChangeText={setTitle} placeholder={tx('např. Nohy')} />

      <H2>{tx('Cvik')}</H2>
      <TextInput style={ui.input} value={entry.name} onChangeText={t => set({ name: t })}
        placeholder={tx('Název cviku')} placeholderTextColor="#8A8D91" selectionColor={colors.accent} returnKeyType="next" />
      <View style={{ height: 8 }} />
      <Chips options={suggestions.map(n => ({ value: n, label: n }))} value={entry.name || null} onChange={n => set({ name: n })} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Num label={tx('Série@cvik')} value={entry.sets} onChange={t => set({ sets: t })} placeholder="3" />
        <Num label={tx('Opak.')} value={entry.reps} onChange={t => set({ reps: t })} placeholder="10" />
        <Num label={u('kg')} value={entry.weight} onChange={t => set({ weight: t })} placeholder="0" decimal />
      </View>
      <Button title={tx('+ Přidat cvik')} onPress={add} block style={{ marginTop: 10 }} />

      <H2>{tx('Zapsané cviky')}{list.length ? ` · ${list.length}` : ''}</H2>
      {list.length === 0 && <Empty>{tx('Zatím nic. Vyplň cvik nahoře a dej Přidat.')}</Empty>}
      {list.map((x, i) => (
        <Row key={`${x.name}-${i}`} style={{ borderTopWidth: 1, borderColor: colors.line, paddingVertical: 8 }}>
          <Pressable onPress={() => edit(i)} style={{ flex: 1 }} accessibilityRole="button" accessibilityLabel={tx('Upravit {name}', { name: x.name })}>
            <P bold>{x.name}</P>
            <Text style={{ fontFamily: fonts.displayBold, fontSize: 18, color: colors.ink }}>
              {x.sets}×{x.reps}{x.weight ? tx(' · {p0} kg', { p0: fmtNum(x.weight) }) : ''}
            </Text>
          </Pressable>
          <Pressable onPress={() => setList(l => l.filter((_, j) => j !== i))} accessibilityRole="button" accessibilityLabel={tx('Odebrat {name}', { name: x.name })}
            style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.lineStrong, borderRadius: radius.sm }}>
            <Ionicons name="close" size={22} color={colors.ink} />
          </Pressable>
        </Row>
      ))}
      {list.length > 0 && <ListEnd />}
      {list.length > 0 && <P muted small>{tx('Klepnutím na cvik ho upravíš.')}</P>}

      <View style={{ height: 14 }} />
      <Field label={tx('Poznámka')} value={note} onChangeText={setNote} multiline placeholder={tx('Jak se trénink cítil, co příště změnit…')} />
      <P muted small>{tx('Váhu zadávej v kg, u cviků s vlastní vahou nech 0.')}</P>
    </Screen>
  );
}

function Num({ label, value, onChange, placeholder, decimal }: {
  label: string; value: string; onChange: (t: string) => void; placeholder: string; decimal?: boolean;
}) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={ui.label}>{label}</Text>
      <TextInput style={[ui.input, { fontFamily: fonts.display, fontSize: 22, textAlign: 'center' }]} value={value} onChangeText={onChange}
        placeholder={placeholder} placeholderTextColor="#8A8D91" selectionColor={colors.accent}
        keyboardType={decimal ? 'decimal-pad' : 'number-pad'} />
    </View>
  );
}
