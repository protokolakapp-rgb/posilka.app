import { useState } from 'react';
import { Text, View } from 'react-native';
import { colors } from '@/theme';
import { conflicts, deleteWorkout, isPast, setSessionStatus, statusInfo } from '@/lib/data';
import { fmtDate, fmtDateTime, fmtNum, fmtTime } from '@/lib/format';
import { errorText } from '@/lib/supabase';
import type { Profile, Session, SessionStatus, Workout } from '@/lib/types';
import { Badge, Button, Buttons, Card, H3, P, Row, s } from './ui';

export function SessionCard({ session, me, people, all = [], showWho = true, onChanged }: {
  session: Session;
  me: Profile;
  people: Record<string, Profile>;
  /** všechny termíny trenéra – pro kontrolu kolizí */
  all?: Session[];
  showWho?: boolean;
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

  async function change(status: SessionStatus, msg: string) {
    setBusy(status); setError(null);
    try {
      await setSessionStatus(session.id, status);
      onChanged(status === 'confirmed' && clash.length ? `${msg} Pozor: kryje se s jiným potvrzeným tréninkem.` : msg,
        status === 'confirmed' && clash.length ? 'warn' : 'ok');
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card>
      <Row style={{ alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}><H3>{fmtDateTime(session.start_at)}</H3></View>
        <Badge kind={st.key}>{st.label}</Badge>
      </Row>
      {showWho && <P>{other?.name ?? '–'}</P>}
      <P muted small>{session.duration} min · {session.place || 'místo neuvedeno'}</P>
      {session.note ? <P small style={{ marginTop: 4 }}>„{session.note}“</P> : null}
      {session.status === 'proposed' && (
        <P muted small style={{ marginTop: 4 }}>
          {mine ? 'Navrhl/a jsi ty' : `Navrhuje ${people[session.proposed_by]?.name ?? '–'}`}
        </P>
      )}
      {clash.length > 0 && (
        <P small style={{ color: colors.warn, marginTop: 4 }}>
          ⚠ Kolize s: {clash.map(c => `${people[c.client_id]?.name ?? '?'} ${fmtTime(c.start_at)}`).join(', ')}
        </P>
      )}
      {error && <P small style={{ color: colors.bad, marginTop: 4 }}>{error}</P>}
      {!past && (
        <Buttons>
          {session.status === 'proposed' && !mine && <>
            <Button small kind="ok" title="Potvrdit" loading={busy === 'confirmed'} onPress={() => change('confirmed', 'Termín potvrzen.')} />
            <Button small kind="bad" title="Odmítnout" loading={busy === 'declined'} onPress={() => change('declined', 'Termín odmítnut.')} />
          </>}
          {session.status === 'proposed' && mine &&
            <Button small title="Stáhnout návrh" loading={busy === 'cancelled'} onPress={() => change('cancelled', 'Návrh stažen.')} />}
          {session.status === 'confirmed' &&
            <Button small kind="bad" title="Zrušit termín" loading={busy === 'cancelled'} onPress={() => change('cancelled', 'Termín zrušen.')} />}
        </Buttons>
      )}
    </Card>
  );
}

export function WorkoutCard({ workout, people, showClient = false, onDeleted }: {
  workout: Workout;
  people: Record<string, Profile>;
  showClient?: boolean;
  onDeleted: () => void;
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
      <Row>
        <View style={{ flex: 1 }}><H3>{workout.title || 'Trénink'}</H3></View>
        <P muted small>{fmtDate(workout.date)}</P>
      </Row>
      {showClient && <P small>{people[workout.client_id]?.name ?? '–'}</P>}
      <View style={{ marginTop: 6 }}>
        {workout.exercises.map((e, i) => (
          <Row key={i} style={{ paddingVertical: 4, borderBottomWidth: i < workout.exercises.length - 1 ? 1 : 0, borderColor: colors.line, borderStyle: 'dashed' }}>
            <Text style={[s.p, { fontSize: 14, flex: 1 }]}>{e.name}</Text>
            <Text style={[s.muted, { fontSize: 14 }]}>{e.sets}×{e.reps}{e.weight ? ` · ${fmtNum(e.weight)} kg` : ''}</Text>
          </Row>
        ))}
      </View>
      {workout.note ? <P small style={{ marginTop: 8 }}>📝 {workout.note}</P> : null}
      {error && <P small style={{ color: colors.bad, marginTop: 4 }}>{error}</P>}
      <Row style={{ marginTop: 8 }}>
        <P muted small>Zapsal/a: {people[workout.created_by]?.name ?? '–'}</P>
        <Button small kind="bad" title={armed ? 'Opravdu smazat?' : 'Smazat'} loading={busy} onPress={remove} />
      </Row>
    </Card>
  );
}
