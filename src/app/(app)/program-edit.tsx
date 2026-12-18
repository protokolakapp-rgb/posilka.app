import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Button, Card, Chips, ErrorBox, Field, Flash, H2, Loading, P, Screen } from '@/components/ui';
import { useLoad } from '@/lib/data';
import { fmtNum } from '@/lib/format';
import { tx, u } from '@/lib/i18n';
import { flashNext } from '@/lib/flash';
import { dayFromGroups, initialState, mergedState, type ProgDay, type Program } from '@/lib/program';
import { coachClientPrograms, coachProgramSave, createProgram, getProgram, updateProgram } from '@/lib/programs';
import { errorText } from '@/lib/supabase';
import { groupRows, listTemplates, type Template } from '@/lib/workouts';
import { colors, fonts } from '@/theme';

const dayLabel = (i: number) => tx('Den {x}', { x: 'ABCDEFG'[i] });

/**
 * Nový program ze šablon, nebo úprava (`id`): název, dny v pořadí, přírůstek, lehký týden.
 * `client` = trenér skládá program klientovi ze svých šablon (`coach_program_save`), se vzkazem.
 */
export default function ProgramEditScreen() {
  const { id, client } = useLocalSearchParams<{ id?: string; client?: string }>();
  const { data, error, reload } = useLoad(async () => {
    const [templates, program] = await Promise.all([
      listTemplates().then(ts => ts.filter(t => !t.from_trainer)),
      !id ? Promise.resolve(null) : client ? coachClientPrograms(client).then(ps => ps.find(x => x.id === id) ?? null) : getProgram(id),
    ]);
    return { templates, program };
  }, [id, client]);
  if (error) return <Screen edges={['bottom']}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!data) return <Screen edges={['bottom']}><Loading /></Screen>;
  return <Form key={id ?? 'new'} templates={data.templates} program={data.program} client={client ?? null} />;
}

type DaySrc = { day: ProgDay; template: string | null };

function Form({ templates, program, client }: { templates: Template[]; program: Program | null; client: string | null }) {
  const [name, setName] = useState(program?.name ?? '');
  const [note, setNote] = useState(program?.trainer_note ?? '');
  const [days, setDays] = useState<DaySrc[]>(() => program?.days.map(d => ({ day: d, template: null })) ?? []);
  const [increment, setIncrement] = useState(program?.increment ?? 2.5);
  const [deload, setDeload] = useState(program?.deload_every ?? 4);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const add = (t: Template) => setDays(ds => [...ds, { template: t.id, day: dayFromGroups(t.name, groupRows(t.exercises)) }]);
  const move = (i: number, d: -1 | 1) => setDays(ds => {
    const j = i + d; if (j < 0 || j >= ds.length) return ds;
    const out = [...ds]; [out[i], out[j]] = [out[j], out[i]]; return out;
  });

  async function save() {
    setBusy(true); setErr(null);
    const ds = days.map(d => d.day);
    try {
      if (client) {
        const input = { name, days: ds, increment, deload_every: deload, state: program ? mergedState(program.state, ds) : initialState(ds) };
        await coachProgramSave(client, program?.id ?? null, input, note);
        flashNext(program ? tx('Program upraven ✓ Klient dostal upozornění.') : tx('Program odeslán ✓ Klient ho najde v Tréninky → Programy.'));
        router.back();
      } else if (program) {
        // nové cviky dostanou váhu z šablony, u známých zůstává dosažená váha
        await updateProgram(program.id, { name, days: ds, increment, deload_every: deload, state: mergedState(program.state, ds) });
        router.back();
      } else {
        const id = await createProgram({ name, days: ds, increment, deload_every: deload, state: initialState(ds) });
        router.replace({ pathname: '/program/[id]', params: { id } });
      }
    } catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
  }

  const usable = templates.filter(t => t.exercises.length);
  return (
    <Screen edges={['bottom']}>
      <Field label={tx('Název programu')} value={name} onChangeText={setName} maxLength={60} placeholder={tx('např. Síla 3× týdně')} />

      {client && <Field label={tx('Vzkaz pro klienta (nepovinné)')} value={note} onChangeText={setNote} maxLength={300} placeholder={tx('např. První týden lehčí, soustřeď se na techniku.')} />}

      <H2>{tx('Dny v pořadí')}</H2>
      {!days.length && <P small muted>{tx('Klepni níž na šablony v pořadí, jak je chceš cvičit. Po posledním dni se začne znovu od prvního – to je jeden týden.')}</P>}
      {days.map((d, i) => (
        <Card key={i} style={{ marginBottom: 8 }}>
          <View testID="program-day" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <P small muted>{dayLabel(i)}</P>
              <Text style={{ fontFamily: fonts.displayBold, fontSize: 17, color: colors.ink }}>{d.day.name}</Text>
              <P small muted numberOfLines={2}>{d.day.exercises.map(e => `${e.name} ${e.sets}×${e.reps}${e.weight ? ` · ${fmtNum(e.weight)} ${u('kg')}` : ''}`).join(', ')}</P>
            </View>
            {i > 0 && <IconBtn icon="arrow-up" label={tx('Posunout výš')} onPress={() => move(i, -1)} />}
            <IconBtn icon="trash-outline" label={tx('Odebrat {name}', { name: d.day.name })} color={colors.bad} onPress={() => setDays(ds => ds.filter((_, k) => k !== i))} />
          </View>
        </Card>
      ))}

      {days.length < 7 && (
        <>
          <P small bold style={{ marginTop: 8 }}>{tx('Přidat den ze šablony')}</P>
          {!usable.length
            ? <P small muted>{client ? tx('Zatím nemáš žádnou šablonu. Vytvoř ji v Režimu Sportovec → Tréninky → Šablony.') : tx('Zatím nemáš žádné šablony. Ulož si trénink jako šablonu a vrať se sem.')}</P>
            : (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 }}>
                {usable.map(t => (
                  <View key={t.id} testID="program-add-day"><Button small title={`+ ${t.name}`} onPress={() => add(t)} /></View>
                ))}
              </View>
            )}
        </>
      )}

      <H2>{tx('Přidávání váhy')}</H2>
      <Chips<number> label={tx('Když splníš všechny série, příště přidej')} value={increment} onChange={setIncrement}
        options={[1, 1.25, 2.5, 5].map(n => ({ value: n, label: `+${fmtNum(n)} ${u('kg')}` }))} />
      <Chips<number> label={tx('Lehčí týden (90 % váhy)')} value={deload} onChange={setDeload}
        options={[{ value: 0, label: tx('Nikdy') }, ...[4, 5, 6].map(n => ({ value: n, label: tx('každý {n}. týden', { n }) }))]} />
      <P small muted>{tx('Když dvakrát po sobě nezvládneš plánované série, váha se sníží o 10 % a jedeš znovu nahoru.')}</P>

      <Flash text={err} kind="bad" />
      <View testID="program-save">
        <Button kind="primary" block title={client ? (program ? tx('Uložit a dát vědět klientovi') : tx('Poslat program klientovi')) : program ? tx('Uložit program') : tx('Vytvořit program')} loading={busy}
          disabled={!name.trim() || !days.length} onPress={save} style={{ marginTop: 12 }} />
      </View>
    </Screen>
  );
}

function IconBtn({ icon, label, onPress, color }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; color?: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={6}
      style={({ pressed }) => [{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }, pressed && { opacity: 0.6 }]}>
      <Ionicons name={icon} size={20} color={color ?? colors.ink} />
    </Pressable>
  );
}
