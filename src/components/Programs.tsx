import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { HomeRow } from '@/components/HomeRow';
import { Button, H2, P, Row } from '@/components/ui';
import { useLoad } from '@/lib/data';
import { fmtDate, fmtNum } from '@/lib/format';
import { tx, u } from '@/lib/i18n';
import { isDeload, nextDay, weekOf, type Program } from '@/lib/program';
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
