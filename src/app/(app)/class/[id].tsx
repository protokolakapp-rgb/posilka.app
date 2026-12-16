import Ionicons from '@expo/vector-icons/Ionicons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { BookButton, InfoLine, scheduleDay } from '@/components/Classes';
import { PersonAvatar } from '@/components/Media';
import { ModuleOff } from '@/components/ModuleOff';
import { EventTag } from '@/components/Events';
import { Button, Card, ErrorBox, Field, Flash, H1, H2, Loading, P, Screen } from '@/components/ui';
import { classAttendanceRestAbsent, classAttendanceSet, classSessionCancel, classSessionGet } from '@/lib/clubs';
import { useLoad } from '@/lib/data';
import { fmtTime, localDay } from '@/lib/format';
import { tn, tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';
import { errorText } from '@/lib/supabase';
import { colors } from '@/theme';

/** Detail lekce: kdy, kde, kdo vede, obsazenost, přihlášení. Kdo lekci spravuje, vidí přihlášené a může ji zrušit. */
export default function ClassScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { on } = useModules();
  const { data: s, error, reload } = useLoad(() => classSessionGet(id), [id]);
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; kind: 'ok' | 'bad' } | null>(null);
  if (!on.social || !on.clubs) return <ModuleOff text={tx('Účty posiloven teď nejsou zapnuté.')} />;
  if (error) return <Screen edges={['bottom']}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!s) return <Screen edges={['bottom']}><Loading /></Screen>;
  const end = new Date(new Date(s.starts_at).getTime() + s.duration_min * 60000).toISOString();
  const future = s.starts_at > new Date().toISOString();

  async function mark(user: string, v: boolean | null) {
    setMsg(null);
    try { await classAttendanceSet(s!.id, user, v); reload(); } catch (e) { setMsg({ text: errorText(e), kind: 'bad' }); }
  }
  async function restAbsent() {
    setBusy(true); setMsg(null);
    try {
      const n = await classAttendanceRestAbsent(s!.id);
      setMsg({ text: tn(n, 'Zapsána {n} absence, upozornění odešlo.|Zapsány {n} absence, upozornění odešla.|Zapsáno {n} absencí, upozornění odešla.'), kind: 'ok' }); reload();
    } catch (e) { setMsg({ text: errorText(e), kind: 'bad' }); } finally { setBusy(false); }
  }
  const booked = (s.attendees ?? []).filter(a => a.status === 'booked');
  const unmarked = booked.filter(a => a.attended == null).length;

  async function cancelSession() {
    setBusy(true); setMsg(null);
    try { await classSessionCancel(s!.id, reason.trim()); setCancelling(false); setMsg({ text: tx('Lekce zrušená. Přihlášení dostali upozornění.'), kind: 'ok' }); reload(); }
    catch (e) { setMsg({ text: errorText(e), kind: 'bad' }); } finally { setBusy(false); }
  }

  return (
    <Screen edges={['bottom']} onRefresh={reload}>
      <Stack.Screen options={{ title: s.event ? tx('AKCE') : tx('LEKCE') }} />
      {s.event && <EventTag />}
      <H1>{s.title}</H1>
      <Pressable onPress={() => router.push({ pathname: '/gym/[id]', params: { id: s.gym.id } })} accessibilityRole="link">
        <P style={{ color: colors.accentInk }}>{s.gym.name}</P>
      </Pressable>
      {s.cancelled && (
        <Card panel style={{ marginTop: 10 }}>
          <P bold>{s.event ? tx('Akce je zrušená.') : tx('Lekce je zrušená.')}</P>
          {s.cancel_reason ? <P small>{s.cancel_reason}</P> : null}
        </Card>
      )}
      <View style={{ marginTop: 12 }}>
        <InfoLine icon="calendar" text={`${scheduleDay(localDay(s.starts_at))} · ${fmtTime(s.starts_at)}–${fmtTime(end)}`} />
        {s.trainer ? <InfoLine icon="person" text={tx('Vede {name}', { name: s.trainer.name })} /> : null}
        {s.room ? <InfoLine icon="location" text={s.room} /> : null}
        {s.price ? <InfoLine icon="pricetag" text={s.price} /> : null}
        <InfoLine icon="people" text={tx('Obsazeno {n} z {cap}', { n: s.booked, cap: s.capacity }) + (s.waitlist ? ` · ${tx('náhradníci {n}', { n: s.waitlist })}` : '')} />
        {future && !s.cancelled ? <InfoLine icon="time" text={tx('Odhlásit se jde do {d}', { d: `${scheduleDay(localDay(s.cancel_until))} ${fmtTime(s.cancel_until)}` })} /> : null}
      </View>
      {s.description ? <P style={{ marginTop: 10 }}>{s.description}</P> : null}

      <View style={{ marginTop: 14, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ flex: 1 }}>
          {!s.cancelled && s.my_status === 'booked' && <P bold style={{ color: colors.accentInk }}>{tx('Jsi přihlášený/á ✓')}</P>}
          {!s.cancelled && s.my_status === 'waitlist' && <P bold>{tx('Náhradník – {n}. v pořadí', { n: s.my_position ?? 1 })}</P>}
          {!s.my_status && future && !s.cancelled && <P small muted>{tx('Posilovna uvidí tvoje jméno v seznamu přihlášených.')}</P>}
        </View>
        <BookButton s={s} onChanged={reload} />
      </View>
      {s.my_attended === true && <P small style={{ marginTop: 8, color: colors.accentInk }}>{tx('Docházka: byl/a jsi tu ✓')}</P>}
      {s.my_attended === false && (
        <Card panel style={{ marginTop: 10 }}>
          <P bold>{tx('Zapsaná neomluvená absence')}</P>
          <P small>{tx('Když nemůžeš přijít, odhlas se předem. Jestli je to omyl, napiš posilovně.')}</P>
        </Card>
      )}
      <Flash text={msg?.text ?? null} kind={msg?.kind} />

      {s.attendees && <>
        <H2>{s.attendance_open ? tx('Přihlášení a docházka') : tx('Přihlášení')}</H2>
        {s.attendance_open && booked.length > 0 && (
          <P small muted style={{ marginBottom: 4 }}>
            {tx('Přišel ✓ / nepřišel ✕. Kdo načetl kartu u vstupu, má to zapsané sám. Za absenci dostane člověk upozornění.')}
          </P>
        )}
        {!s.attendees.length && <P small muted>{tx('Zatím nikdo.')}</P>}
        {s.attendees.map(a => (
          <View key={a.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 5 }} testID="attendee">
            <PersonAvatar name={a.name} path={a.avatar} id={a.id} size={34} />
            <P style={{ flex: 1 }}>{a.name}{a.nick ? ` · @${a.nick}` : ''}</P>
            {a.status === 'waitlist' && <P small muted>{tx('náhradník')}</P>}
            {a.status === 'booked' && (a.noshows ?? 0) > 0 && (
              <P small style={{ color: colors.bad }}>{tn(a.noshows ?? 0, '{n} absence|{n} absence|{n} absencí')}</P>
            )}
            {a.status === 'booked' && s.attendance_open && <>
              <AttendIcon on={a.attended === true} icon="checkmark" label={tx('Přišel/přišla: {name}', { name: a.name })}
                onPress={() => mark(a.id, a.attended === true ? null : true)} />
              <AttendIcon on={a.attended === false} bad icon="close" label={tx('Nepřišel/nepřišla: {name}', { name: a.name })}
                onPress={() => mark(a.id, a.attended === false ? null : false)} />
            </>}
          </View>
        ))}
        {s.attendance_open && s.ended && unmarked > 0 && (
          <Button title={tx('Ostatní nepřišli ({n})', { n: unmarked })} loading={busy} onPress={restAbsent}
            style={{ alignSelf: 'flex-start', marginTop: 8 }} />
        )}
        {s.can_manage && future && !s.cancelled && (cancelling ? <>
          <Field label={tx('Důvod (uvidí ho přihlášení, nepovinné)')} value={reason} onChangeText={setReason} maxLength={200} style={{ marginTop: 12 }} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button kind="bad" title={tx('Zrušit lekci')} loading={busy} onPress={cancelSession} />
            <Button title={tx('Zpět')} onPress={() => setCancelling(false)} />
          </View>
        </> : <Button kind="bad" title={tx('Zrušit tuto lekci')} onPress={() => setCancelling(true)} style={{ alignSelf: 'flex-start', marginTop: 12 }} />)}
      </>}
    </Screen>
  );
}

/** ✓ / ✕ u přihlášeného: plný kroužek = zapsáno, klepnutím znovu se záznam zruší */
function AttendIcon({ on, bad, icon, label, onPress }: { on: boolean; bad?: boolean; icon: 'checkmark' | 'close'; label: string; onPress: () => void }) {
  const fill = on ? (bad ? colors.bad : colors.accent) : 'transparent';
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: on }} hitSlop={6}
      style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5,
        borderColor: on ? fill : colors.line, backgroundColor: fill }}>
      <Ionicons name={icon} size={18} color={on ? colors.onAccent : colors.muted} />
    </Pressable>
  );
}
