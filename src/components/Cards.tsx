import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { sportIcon, sportLine } from '@/components/Sport';
import { loadText, rpeLabel, workoutLoad } from '@/lib/sports';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { card, colors, fonts } from '@/theme';
import { conflicts, deleteWorkout, isPast, setSessionStatus, statusInfo, workoutTonnage } from '@/lib/data';
import { dayLabel, fmtDate, fmtNum, fmtTime, localDay } from '@/lib/format';
import { errorText } from '@/lib/supabase';
import type { Profile, Session, SessionStatus, Workout } from '@/lib/types';
import { Badge, Button, Buttons, Card, P, Row, s } from './ui';
import { tx, u } from '@/lib/i18n';
import { groupRows, setsText } from '@/lib/workouts';

/**
 * Termín jako řádek seznamu: vlevo velký čas, vpravo kdo, kde a stav.
 * `panel` = uvnitř oranžového bloku „Čeká na tebe“ (bez vlastní linky, odstavec pod sebou).
 */
export function SessionCard({ session, me, people, all = [], showWho = true, showDay = true, panel, onChanged }: {
  session: Session;
  me: Profile;
  people: Record<string, Profile>;
  /** všechny termíny trenéra – pro kontrolu kolizí */
  all?: Session[];
  showWho?: boolean;
  /** zobrazit den (v seznamu po dnech už je v nadpisu) */
  showDay?: boolean;
  panel?: boolean;
  onChanged: (msg: string, kind?: 'ok' | 'warn') => void;
}) {
  const [busy, setBusy] = useState<SessionStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const st = statusInfo(session);
  const otherId = me.role === 'trainer' ? session.client_id : session.trainer_id;
  const other = people[otherId];
  const past = isPast(session);
  const mine = session.proposed_by === me.id;
  const clash = me.role === 'trainer' && !past && ['proposed', 'confirmed'].includes(session.status)
    ? conflicts(session, all) : [];
  const day = localDay(session.start_at);

  async function change(status: SessionStatus, msg: string) {
    setBusy(status); setError(null);
    try {
      await setSessionStatus(session.id, status);
      onChanged(status === 'confirmed' && clash.length ? tx('{msg} Pozor: kryje se s jiným potvrzeným tréninkem.', { msg: msg }) : msg,
        status === 'confirmed' && clash.length ? 'warn' : 'ok');
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  }

  const sub = [
    showDay ? dayLabel(day) : null,
    `${session.duration} ${u('min')}`,
    session.place || null,
  ].filter(Boolean).join(' · ');

  const body = (
    <>
      <View style={{ flexDirection: 'row', gap: 14, alignItems: 'flex-start' }}>
        <Text style={{ fontFamily: fonts.display, fontSize: 30, lineHeight: 32, color: colors.ink, width: 78 }}>
          {fmtTime(session.start_at)}
        </Text>
        <View style={{ flex: 1, gap: 2 }}>
          <Row style={{ alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}>
              {showWho
                ? <P bold>{other?.name ?? '–'}</P>
                : <P bold>{dayLabel(day)}</P>}
            </View>
            {!panel && st.key !== 'confirmed' && <Badge kind={st.key}>{st.label}</Badge>}
          </Row>
          <P small style={{ color: panel ? colors.ink : colors.muted }}>{sub}</P>
          {session.note ? <P small style={{ marginTop: 2 }}>„{session.note}“</P> : null}
          {session.status === 'proposed' && (
            <P small style={{ color: panel ? colors.ink : colors.muted, marginTop: 2 }}>
              {mine ? tx('Navrhl/a jsi ty') : tx('Navrhuje {p0}', { p0: people[session.proposed_by]?.name ?? '–' })}
            </P>
          )}
          {clash.length > 0 && (
            <P small bold style={{ color: panel ? colors.ink : colors.bad, marginTop: 2 }}>{tx('⚠ Kolize:')} {clash.map(c => `${people[c.client_id]?.name ?? '?'} ${fmtTime(c.start_at)}`).join(', ')}
            </P>
          )}
          {error && <P small bold style={{ color: colors.bad, marginTop: 2 }}>{error}</P>}
        </View>
      </View>
      {!past && (
        <Buttons>
          {session.status === 'proposed' && !mine && <>
            <Button kind="primary" title={tx('Potvrdit')} loading={busy === 'confirmed'} onPress={() => change('confirmed', tx('Termín potvrzen.'))} style={{ flex: 1 }} />
            <Button title={tx('Odmítnout')} loading={busy === 'declined'} onPress={() => change('declined', tx('Termín odmítnut.'))} style={{ flex: 1 }} />
          </>}
          {session.status === 'proposed' && mine &&
            <Button small title={tx('Stáhnout návrh')} loading={busy === 'cancelled'} onPress={() => change('cancelled', tx('Návrh stažen.'))} />}
          {session.status === 'confirmed' &&
            <Button small kind="bad" title={tx('Zrušit termín')} loading={busy === 'cancelled'} onPress={() => change('cancelled', tx('Termín zrušen.'))} />}
        </Buttons>
      )}
    </>
  );

  if (panel) return <View style={{ paddingTop: 10 }}>{body}</View>;
  return <Card>{body}</Card>;
}

/** Oranžový blok „Čeká na tebe“ s návrhy termínů, které potřebují reakci */
export function PendingPanel({ sessions, me, people, all, onChanged }: {
  sessions: Session[]; me: Profile; people: Record<string, Profile>; all?: Session[];
  onChanged: (msg: string, kind?: 'ok' | 'warn') => void;
}) {
  if (!sessions.length) return null;
  return (
    <Card panel>
      <Text style={{ fontFamily: fonts.displayBold, fontSize: 20, color: colors.ink }}>
        {me.role === 'trainer' ? tx('Čeká na tebe') : tx('Návrhy termínů')} · {sessions.length}
      </Text>
      {sessions.map((x, i) => (
        <View key={x.id} style={i > 0 ? { borderTopWidth: 1, borderColor: colors.ink, marginTop: 12 } : undefined}>
          <SessionCard session={x} me={me} people={people} all={all} panel onChanged={onChanged} />
        </View>
      ))}
    </Card>
  );
}

/** Kompaktní řádek tréninku v historii: datum, název, cviky / sport; vpravo tuny nebo minuty. Klepnutím detail. */
export function WorkoutRow({ workout, onPress, meId }: { workout: Workout; onPress: () => void; meId?: string }) {
  const sport = workout.kind === 'sport';
  const t = workoutTonnage(workout);
  const big = sport ? (workout.duration_min ? `${workout.duration_min} ${u('min')}` : '–')
    : t >= 1000 ? `${fmtNum(Math.round(t / 100) / 10)} ${u('t')}` : t > 0 ? `${fmtNum(Math.round(t))} ${u('kg')}` : '';
  const sub = sport ? sportLine(workout) : groupRows(workout.exercises).map(g => g.name).join(' · ');
  const title = workout.title || (sport ? '' : tx('Trénink'));
  return (
    <Pressable onPress={onPress} testID="workout-row" accessibilityRole="button" accessibilityLabel={`${fmtDate(workout.date)}, ${title || sub}${big ? `, ${big}` : ''}`}
      style={({ pressed }) => [{ ...card, paddingVertical: 10, paddingHorizontal: 12, marginBottom: 8, flexDirection: 'row', alignItems: 'center', gap: 10 }, pressed && { opacity: 0.7 }]}>
      {sport && <Ionicons name={sportIcon(workout.sport)} size={22} color={colors.ink} />}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[s.kicker, { fontSize: 12 }]}>{fmtDate(workout.date)}</Text>
        {title ? <Text numberOfLines={1} style={{ fontFamily: fonts.displayBold, fontSize: 18, lineHeight: 21, color: colors.ink }}>{title}</Text> : null}
        <P small muted numberOfLines={1}>{sub}</P>
        {meId && workout.created_by !== meId ? <P small muted>{tx('zapsal trenér')}</P> : null}
      </View>
      {big ? <Text style={{ fontFamily: fonts.display, fontSize: 22, color: colors.ink }}>{big}</Text> : null}
      <Ionicons name="chevron-forward" size={16} color={colors.muted} />
    </Pressable>
  );
}

export function WorkoutCard({ workout, people, showClient = false, onDeleted, meId }: {
  workout: Workout;
  people: Record<string, Profile>;
  showClient?: boolean;
  onDeleted: () => void;
  /** s id přihlášeného: tlačítka Opakovat a Upravit (upravit jen co sám zapsal) */
  meId?: string;
}) {
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    if (!armed) { setArmed(true); return; }
    setBusy(true);
    try { await deleteWorkout(workout.id); onDeleted(); }
    catch (e) { setError(errorText(e)); setBusy(false); }
  }

  return (
    <Card>
      <Row style={{ alignItems: 'flex-end' }}>
        <Text style={{ flex: 1, fontFamily: fonts.displayBold, fontSize: 22, lineHeight: 24, color: colors.ink }}>
          {workout.title || tx('Trénink')}
        </Text>
        <Text style={[s.kicker, { fontSize: 14 }]}>{fmtDate(workout.date)}</Text>
      </Row>
      {showClient && <P bold small style={{ marginTop: 2 }}>{people[workout.client_id]?.name ?? '–'}</P>}
      {workout.kind === 'sport' && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 }}>
          <Ionicons name={sportIcon(workout.sport)} size={20} color={colors.ink} />
          <P style={{ flex: 1 }}>{sportLine(workout)}</P>
        </View>
      )}
      {workout.kind === 'sport' && workout.combat?.techniques?.length ? (
        <P small muted style={{ marginTop: 4 }}>{tx('Technika: {t}', { t: workout.combat.techniques.join(', ') })}</P>
      ) : null}
      <View style={{ marginTop: workout.kind === 'sport' ? 0 : 8 }}>
        {groupRows(workout.exercises).map((g, i) => (
          <Row key={i} style={{ paddingVertical: 5, borderTopWidth: 1, borderColor: colors.lineSoft, alignItems: 'flex-start' }}>
            <Text style={[s.p, { fontSize: 15, flex: 1 }]}>{g.name}</Text>
            <Text style={{ fontFamily: fonts.displayBold, fontSize: 17, color: colors.ink, flexShrink: 1, textAlign: 'right', maxWidth: '62%' }}>
              {setsText(g.sets, u('kg'))}
            </Text>
          </Row>
        ))}
      </View>
      {workout.kind !== 'sport' && (workout.duration_min || workout.rpe) ? (
        <P small muted style={{ marginTop: 4 }}>
          {[workout.duration_min ? tx('Trvání {n} min', { n: workout.duration_min }) : null, workout.rpe ? `${rpeLabel(workout.rpe)} (${workout.rpe})` : null,
            loadText(workoutLoad(workout))].filter(Boolean).join(' · ')}
        </P>
      ) : null}
      {workout.note ? <P small style={{ marginTop: 8 }}>„{workout.note}“</P> : null}
      {error && <P small bold style={{ color: colors.bad, marginTop: 4 }}>{error}</P>}
      <Row style={{ marginTop: 8 }}>
        {/* autora ukázat jen když trénink zapsal někdo jiný (trenér) */}
        {meId && workout.created_by === meId ? <View /> : <P muted small>{tx('Zapsal/a: {name}', { name: people[workout.created_by]?.name ?? '–' })}</P>}
        <Button small kind="bad" title={armed ? tx('Opravdu smazat?') : tx('Smazat')} loading={busy} onPress={remove} />
      </Row>
      {meId && (
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
          <Button small title={tx('Opakovat')} onPress={() => router.push({ pathname: workout.kind === 'sport' ? '/sport-new' : '/workout-new', params: { repeat: workout.id } })} />
          {workout.created_by === meId && <Button small title={tx('Upravit')} onPress={() => router.push({ pathname: workout.kind === 'sport' ? '/sport-new' : '/workout-new', params: { edit: workout.id } })} />}
        </View>
      )}
    </Card>
  );
}
