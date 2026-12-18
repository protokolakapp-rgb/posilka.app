import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { HomeRow } from '@/components/HomeRow';
import { LineChart } from '@/components/LineChart';
import { WeekBars } from '@/components/WeekBars';
import { Button, Chips, H2, P, Row } from '@/components/ui';
import { useLoad } from '@/lib/data';
import { fmtDate, fmtNum } from '@/lib/format';
import { tx, u } from '@/lib/i18n';
import { isDeload, nextDay, programVolume, weekOf, weightedExercises, weightHistory, type Program } from '@/lib/program';
import { coachClientPrograms, listPrograms } from '@/lib/programs';
import { card, colors, fonts } from '@/theme';

/** „Týden 3 · další: Den B“ (+ lehký týden) */
export const programLine = (p: Program) =>
  [tx('Týden {n}', { n: weekOf(p) }), tx('další: {day}', { day: nextDay(p).name }), isDeload(p) ? tx('lehký týden') : null].filter(Boolean).join(' · ');

/** spustit další trénink programu */
export const startProgram = (id: string) => router.push({ pathname: '/workout-new', params: { program: id } });

function ProgramRow({ p }: { p: Program }) {
  return (
    <View style={{ ...card, padding: 12, marginBottom: 10, opacity: p.active ? 1 : 0.6 }} testID="program-row">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        {p.active && (
          <Pressable onPress={() => startProgram(p.id)} accessibilityRole="button" accessibilityLabel={tx('Začít další trénink programu {name}', { name: p.name })}
            style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="play" size={22} color={colors.onAccent} />
          </Pressable>
        )}
        <Pressable style={{ flex: 1 }} onPress={() => router.push({ pathname: '/program/[id]', params: { id: p.id } })} accessibilityRole="link">
          <Text style={{ fontFamily: fonts.displayBold, fontSize: 18, color: colors.ink }}>{p.name}</Text>
          <P small muted numberOfLines={1}>{[p.from_trainer ? tx('od trenéra') : null, p.active ? programLine(p) : tx('pozastavený')].filter(Boolean).join(' · ')}</P>
        </Pressable>
        <Ionicons name="chevron-forward" size={16} color={colors.muted} />
      </View>
    </View>
  );
}

/** Tréninky: Programy (nad Šablonami) */
export function ProgramsSection({ hasTemplates }: { hasTemplates: boolean }) {
  const { data } = useLoad(() => listPrograms().catch((): Program[] => []), []);
  return (
    <View testID="programs">
      <Row style={{ marginTop: 6 }}>
        <H2>{tx('Programy')}</H2>
        <Button small title={tx('+ Nový')} onPress={() => router.push('/program-edit')} />
      </Row>
      {data && !data.length && (
        <P small muted style={{ marginBottom: 12 }}>
          {hasTemplates ? tx('Poskládej šablony do programu (Den A, Den B…) a Posilka ti po každém splněném tréninku sama přidá váhu.')
            : tx('Program skládáš ze šablon. Nejdřív si ulož pár tréninků jako šablony.')}
        </P>
      )}
      {(data ?? []).map(p => <ProgramRow key={p.id} p={p} />)}
    </View>
  );
}

/** Přehled: další trénink běžícího programu */
export function ProgramHomeRow() {
  const { data } = useLoad(() => listPrograms().catch((): Program[] => []), []);
  const p = data?.find(x => x.active);
  if (!p) return null;
  const day = nextDay(p);
  const first = day.exercises[0];
  const w = first ? p.state.weights?.[first.name.trim().toLowerCase()] ?? first.weight : 0;
  return (
    <HomeRow icon="barbell" testID="program-home" title={`${p.name}: ${day.name}`}
      sub={[p.from_trainer && !p.state.done ? tx('nový od trenéra') : null, programLine(p), first && w > 0 ? `${first.name} ${fmtNum(w)} ${u('kg')}` : null].filter(Boolean).join(' · ')}
      accent={!!p.from_trainer && !p.state.done}
      onPress={() => startProgram(p.id)} />
  );
}

/** Trenér → klient → Tréninky: programy klienta s postupem; + Program pro klienta (ze svých šablon) */
export function ClientProgramsSection({ clientId }: { clientId: string }) {
  const { data } = useLoad(() => coachClientPrograms(clientId).catch((): Program[] => []), [clientId]);
  return (
    <View testID="client-programs" style={{ marginBottom: 8 }}>
      <Row style={{ marginTop: 6 }}>
        <H2>{tx('Programy')}</H2>
        <Button small title={tx('+ Program')} onPress={() => router.push({ pathname: '/program-edit', params: { client: clientId } })} />
      </Row>
      {data && !data.length && <P small muted style={{ marginBottom: 8 }}>{tx('Pošli klientovi program na víc týdnů – váhy se mu po splněných trénincích přidávají samy a ty tu uvidíš, jak mu jde.')}</P>}
      {(data ?? []).map(p => {
        const last = p.state.log?.[0];
        return (
          <Pressable key={p.id} testID="client-program" accessibilityRole="link"
            onPress={() => router.push({ pathname: '/program/[id]', params: { id: p.id, client: clientId } })}
            style={({ pressed }) => [{ ...card, padding: 12, marginBottom: 8, opacity: p.active ? 1 : 0.6 }, pressed && { opacity: 0.7 }]}>
            <Text style={{ fontFamily: fonts.displayBold, fontSize: 17, color: colors.ink }}>{p.name}</Text>
            <P small muted numberOfLines={1}>{[p.mine ? tx('od tebe') : p.from_trainer ? null : tx('vlastní'), p.active ? programLine(p) : tx('pozastavený')].filter(Boolean).join(' · ')}</P>
            {last && (
              <P small numberOfLines={2}>{`${fmtDate(last.at.slice(0, 10))}: ${last.changes.length
                ? last.changes.map(c => `${c.name} ${fmtNum(c.from)} → ${fmtNum(c.to)} ${u('kg')}`).join(', ') : tx('Váhy beze změny')}`}</P>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

/** Detail programu: vývoj váhy vybraného cviku a objem po týdnech programu */
export function ProgramCharts({ p }: { p: Program }) {
  const names = weightedExercises(p);
  const [pick, setPick] = useState<string | null>(null);
  const sel = pick && names.includes(pick) ? pick : names[0];
  const pts = sel ? weightHistory(p, sel) : [];
  const vol = programVolume(p);
  if (!(p.state.done ?? 0) || (pts.length < 2 && vol.length < 2)) return null;
  const gain = pts.length >= 2 ? pts[pts.length - 1].y - pts[0].y : 0;
  return (
    <View testID="program-charts">
      <H2>{tx('Pokrok v programu')}</H2>
      {names.length > 1 && <Chips<string> options={names.map(n => ({ value: n, label: n }))} value={sel} onChange={setPick} />}
      {sel && pts.length >= 2 && <>
        <P small bold style={{ marginBottom: 4 }}>
          {`${sel}: ${fmtNum(pts[0].y)} → ${fmtNum(pts[pts.length - 1].y)} ${u('kg')}`}{gain > 0 ? ` (+${fmtNum(gain)})` : ''}
        </P>
        <LineChart points={pts} unit={u('kg')} />
      </>}
      {vol.length >= 2 && <>
        <P small bold style={{ marginTop: 14, marginBottom: 6 }}>{tx('Objem po týdnech programu (t)')}</P>
        <WeekBars bars={vol.map(v => ({ label: tx('T{n}', { n: v.week }), value: v.vol }))}
          label={tx('Objem po týdnech: {list}', { list: vol.map(v => `${v.week}: ${fmtNum(Math.round(v.vol / 100) / 10)} t`).join(', ') })} />
      </>}
    </View>
  );
}
