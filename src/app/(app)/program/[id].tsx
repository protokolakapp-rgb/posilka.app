import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { ProgramCharts, startProgram } from '@/components/Programs';
import { Button, Card, Empty, ErrorBox, Flash, H2, Loading, P, Screen } from '@/components/ui';
import { useLoad } from '@/lib/data';
import { useFlash } from '@/lib/flash';
import { fmtDate, fmtNum } from '@/lib/format';
import { tx, u } from '@/lib/i18n';
import { baseWeight, nextIndex, plannedSession, type Program } from '@/lib/program';
import { coachClientPrograms, coachProgramDelete, deleteProgram, getProgram, updateProgram } from '@/lib/programs';
import { errorText } from '@/lib/supabase';
import { colors, fonts } from '@/theme';

const kg = (w: number) => (w > 0 ? `${fmtNum(w)} ${u('kg')}` : tx('vlastní váha'));

/**
 * Detail programu: týden, další den s dnešními vahami, všechny dny, historie posunů.
 * `client` = trenér se dívá na program klienta (jen čtení; svůj poslaný program upraví, neodcvičený smaže).
 */
export default function ProgramScreen() {
  const { id, client } = useLocalSearchParams<{ id: string; client?: string }>();
  const { data, error, loading, reload } = useLoad(
    () => (client ? coachClientPrograms(client).then(ps => ps.find(x => x.id === id) ?? null) : getProgram(id)), [id, client]);
  if (error) return <Screen edges={['bottom']}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!data) return <Screen edges={['bottom']}>{loading ? <Loading /> : <Empty>{tx('Program už neexistuje.')}</Empty>}</Screen>;
  return client ? <ProgramView p={data} reload={reload} client={client} /> : <ProgramView p={data} reload={reload} />;
}

function ProgramView({ p, reload, client }: { p: Program; reload: () => void; client?: string }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const flash = useFlash();   // „Trénink uložen ✓ Příště: …“ po návratu z tréninku
  const s = plannedSession(p);
  const idx = nextIndex(p);

  async function act(key: string, f: () => Promise<void>) {
    setBusy(key); setErr(null);
    try { await f(); reload(); } catch (e) { setErr(errorText(e)); } finally { setBusy(null); }
  }

  return (
    <Screen edges={['bottom']}>
      <Text style={{ fontFamily: fonts.displayBold, fontSize: 26, color: colors.ink }}>{p.name}</Text>
      <P muted>{[tx('Týden {n}', { n: s.week }), tx('Odcvičeno: {n}', { n: p.state.done ?? 0 }), p.active ? (client ? tx('další: {day}', { day: s.day.name }) : null) : tx('pozastavený')].filter(Boolean).join(' · ')}</P>
      <Flash text={err ?? flash.msg?.text ?? null} kind={err ? 'bad' : flash.msg?.kind} />
      {p.from_trainer && (
        <Card style={{ marginTop: 12 }}>
          <View testID="program-trainer">
            <P small bold>{client ? (p.mine ? tx('Program jsi poslal/a ty') : tx('Program od jiného trenéra')) : tx('Program od trenéra')}</P>
            {p.trainer_note ? <P small>{p.trainer_note}</P> : null}
          </View>
        </Card>
      )}
      {client && !p.from_trainer && <P small muted style={{ marginTop: 8 }}>{tx('Program si klient sestavil sám.')}</P>}

      {p.active && !client && (
        <Card style={{ marginTop: 12 }}>
          <View testID="program-next">
            <P small muted>{tx('Další trénink')}</P>
            <Text style={{ fontFamily: fonts.displayBold, fontSize: 20, color: colors.ink }}>{s.day.name}</Text>
            {s.deload && <P small bold style={{ color: colors.accentInk }}>{tx('Lehký týden: váhy na {pct} %, nic se nepřidává.', { pct: p.deload_pct })}</P>}
            {s.plan.map((e, i) => (
              <P key={i} small>{`${e.name}: ${e.sets}×${e.reps} · ${kg(e.weight)}`}</P>
            ))}
            <View testID="program-start">
              <Button kind="primary" block title={tx('Začít trénink')} onPress={() => startProgram(p.id)} style={{ marginTop: 10 }} />
            </View>
            {p.days.length > 1 && (
              <Button small title={tx('Přeskočit na další den')} loading={busy === 'skip'} style={{ alignSelf: 'flex-start', marginTop: 8 }}
                onPress={() => act('skip', () => updateProgram(p.id, { state: { ...p.state, next: (idx + 1) % p.days.length } }))} />
            )}
          </View>
        </Card>
      )}

      <H2>{tx('Dny')}</H2>
      {p.days.map((d, i) => (
        <Card key={i} style={{ marginBottom: 8, ...(i === idx && p.active ? { borderColor: colors.accent } : null) }}>
          <Text style={{ fontFamily: fonts.displayBold, fontSize: 17, color: colors.ink }}>{d.name}</Text>
          {d.exercises.map((e, j) => <P key={j} small muted>{`${e.name}: ${e.sets}×${e.reps} · ${kg(baseWeight(p, e))}`}</P>)}
        </Card>
      ))}

      <ProgramCharts p={p} />

      <H2>{tx('Historie')}</H2>
      {!(p.state.log ?? []).length
        ? <P small muted>{tx('Po prvním tréninku tu uvidíš, co se přidalo.')}</P>
        : (p.state.log ?? []).map((l, i) => (
          <View key={i} testID="program-log" style={{ marginBottom: 8 }}>
            <P small bold>{`${fmtDate(l.at.slice(0, 10))} · ${l.day}${l.deload ? ` · ${tx('lehký týden')}` : ''}`}</P>
            <P small muted>{l.changes.length ? l.changes.map(c => `${c.name} ${fmtNum(c.from)} → ${fmtNum(c.to)} ${u('kg')}`).join(', ') : tx('Váhy beze změny')}</P>
          </View>
        ))}

      {client ? (
        <View style={{ gap: 8, marginTop: 16 }}>
          {p.mine && <Button title={tx('Upravit program')} onPress={() => router.push({ pathname: '/program-edit', params: { id: p.id, client } })} />}
          {p.mine && !(p.state.done ?? 0) && (
            <Button kind="bad" title={sure ? tx('Opravdu smazat? Klient ho ještě nezačal.') : tx('Smazat program')} loading={busy === 'del'}
              onPress={() => {
                if (!sure) { setSure(true); return; }
                setBusy('del');
                coachProgramDelete(p.id).then(() => router.back(), e => { setErr(errorText(e)); setBusy(null); });
              }} />
          )}
        </View>
      ) : (
      <View style={{ gap: 8, marginTop: 16 }}>
        <Button title={tx('Upravit program')} onPress={() => router.push({ pathname: '/program-edit', params: { id: p.id } })} />
        <Button title={p.active ? tx('Pozastavit') : tx('Znovu spustit')} loading={busy === 'active'}
          onPress={() => act('active', () => updateProgram(p.id, { active: !p.active }))} />
        <Button kind="bad" title={sure ? tx('Opravdu smazat? Odcvičené tréninky zůstanou.') : tx('Smazat program')} loading={busy === 'del'}
          onPress={() => {
            if (!sure) { setSure(true); return; }
            setBusy('del');
            deleteProgram(p.id).then(() => router.back(), e => { setErr(errorText(e)); setBusy(null); });
          }} />
      </View>
      )}
    </Screen>
  );
}
