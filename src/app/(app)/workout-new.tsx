import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { Button, Chips, Empty, ErrorBox, Field, Flash, Loading, P, Screen, s as ui } from '@/components/ui';
import { useMe } from '@/lib/auth';
import { createWorkout, DEFAULT_EXERCISES, getClients, getWorkouts, personalRecords, useLoad } from '@/lib/data';
import { dayOffset, fmtShort, isValidDate, parseNum } from '@/lib/format';
import { flashNext } from '@/lib/flash';
import { errorText } from '@/lib/supabase';
import { colors, fonts } from '@/theme';

type RowState = { name: string; sets: string; reps: string; weight: string };
const emptyRow = (): RowState => ({ name: '', sets: '', reps: '', weight: '' });

export default function WorkoutNew() {
  const me = useMe();
  const params = useLocalSearchParams<{ client?: string }>();
  const trainer = me.role === 'trainer';
  const [clientId, setClientId] = useState<string | null>(trainer ? params.client ?? null : me.id);
  const [date, setDate] = useState(dayOffset(0));
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [rows, setRows] = useState<RowState[]>([emptyRow(), emptyRow(), emptyRow()]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { data, error: loadError, loading, reload } = useLoad(async () => {
    const clients = trainer ? await getClients(me.id) : [];
    const ids = trainer ? clients.map(c => c.id) : [me.id];
    const workouts = ids.length ? await getWorkouts(ids) : [];
    return { clients, workouts };
  }, [me.id]);

  const suggestions = useMemo(() => {
    const set = new Set(DEFAULT_EXERCISES);
    data?.workouts.forEach(w => w.exercises.forEach(e => e.name && set.add(e.name)));
    return [...set].sort((a, b) => a.localeCompare(b, 'cs'));
  }, [data]);

  const setRow = (i: number, patch: Partial<RowState>) => setRows(r => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const removeRow = (i: number) => setRows(r => (r.length > 1 ? r.filter((_, j) => j !== i) : [emptyRow()]));
  const addSuggestion = (name: string) => setRows(r => {
    const i = r.findIndex(x => !x.name.trim());
    return i >= 0 ? r.map((x, j) => (j === i ? { ...x, name } : x)) : [...r, { ...emptyRow(), name }];
  });

  async function save() {
    if (!clientId) { setError('Vyber klienta.'); return; }
    if (!isValidDate(date)) { setError('Datum zadej ve tvaru RRRR-MM-DD.'); return; }
    const exercises = rows.filter(r => r.name.trim()).map(r => ({
      name: r.name.trim(),
      sets: Math.max(1, Math.round(parseNum(r.sets)) || 1),
      reps: Math.max(1, Math.round(parseNum(r.reps)) || 1),
      weight: Math.max(0, parseNum(r.weight)),
    }));
    if (!exercises.length) { setError('Přidej aspoň jeden cvik.'); return; }
    setSaving(true); setError(null);
    try {
      const before = personalRecords((data?.workouts ?? []).filter(w => w.client_id === clientId));
      await createWorkout({ client_id: clientId, created_by: me.id, date, title: title.trim() || 'Trénink', note: note.trim(), exercises });
      const prs = exercises.filter(e => e.weight > 0 && (!before[e.name] || e.weight > before[e.name].weight)).map(e => e.name);
      flashNext(prs.length ? `Trénink uložen. 🏆 Nový rekord: ${prs.join(', ')}!` : 'Trénink uložen.');
      router.back();
    } catch (e) {
      setError(errorText(e)); setSaving(false);
    }
  }

  if (loadError) return <Screen edges={['bottom']}><ErrorBox error={loadError} onRetry={reload} /></Screen>;
  if (!data) return <Screen edges={['bottom']}>{loading ? <Loading /> : null}</Screen>;
  if (trainer && data.clients.length === 0) return <Screen edges={['bottom']}><Empty>Zatím nemáš žádné klienty.</Empty></Screen>;

  return (
    <Screen edges={['bottom']}>
      <Flash text={error} kind="bad" />
      {trainer && (
        <Chips label="Klient" options={data.clients.map(c => ({ value: c.id, label: c.name }))} value={clientId} onChange={setClientId} />
      )}
      <Chips
        label="Datum"
        options={[0, -1, -2, -3].map(d => ({ value: dayOffset(d), label: d === 0 ? 'Dnes' : d === -1 ? 'Včera' : fmtShort(dayOffset(d)) }))}
        value={date}
        onChange={setDate}
      />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Field label="Jiné datum" value={date} onChangeText={setDate} placeholder="RRRR-MM-DD" style={{ flex: 1 }} />
        <Field label="Název" value={title} onChangeText={setTitle} placeholder="např. Nohy" style={{ flex: 1 }} />
      </View>

      <Text style={ui.label}>Cviky</Text>
      {rows.map((r, i) => (
        <View key={i} style={[ui.item, { paddingVertical: 10 }]}>
          <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
            <TextInput style={[ui.input, { flex: 1 }]} value={r.name} onChangeText={t => setRow(i, { name: t })}
              placeholder={`Cvik ${i + 1}`} placeholderTextColor={colors.muted} />
            <Pressable onPress={() => removeRow(i)} accessibilityLabel="Odebrat cvik"
              style={[ui.btn, { borderColor: colors.ink, paddingHorizontal: 14 }]}>
              <Text style={{ color: colors.ink, fontSize: 18, fontFamily: fonts.display }}>✕</Text>
            </Pressable>
          </View>
          <View style={{ flexDirection: 'row', gap: 6, marginTop: 6 }}>
            <Num label="Série" value={r.sets} onChange={t => setRow(i, { sets: t })} placeholder="3" />
            <Num label="Opak." value={r.reps} onChange={t => setRow(i, { reps: t })} placeholder="10" />
            <Num label="kg" value={r.weight} onChange={t => setRow(i, { weight: t })} placeholder="0" decimal />
          </View>
        </View>
      ))}
      <Button small title="+ Další cvik" onPress={() => setRows(r => [...r, emptyRow()])} style={{ alignSelf: 'flex-start' }} />
      <View style={{ height: 12 }} />
      <Chips label="Rychle přidat" options={suggestions.map(n => ({ value: n, label: n }))} value={null} onChange={addSuggestion} />

      <Field label="Poznámka" value={note} onChangeText={setNote} multiline placeholder="Jak se trénink cítil, co příště změnit…" />
      <Button kind="primary" block title="Uložit trénink" onPress={save} loading={saving} />
      <P muted small style={{ marginTop: 8 }}>Váhu zadávej v kg, u cviků s vlastní vahou nech 0.</P>
    </Screen>
  );
}

function Num({ label, value, onChange, placeholder, decimal }: {
  label: string; value: string; onChange: (t: string) => void; placeholder: string; decimal?: boolean;
}) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={[ui.label, { fontSize: 11 }]}>{label}</Text>
      <TextInput style={ui.input} value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={colors.muted}
        keyboardType={decimal ? 'decimal-pad' : 'number-pad'} />
    </View>
  );
}
