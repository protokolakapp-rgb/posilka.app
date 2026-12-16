import Ionicons from '@expo/vector-icons/Ionicons';
import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { scheduleDay } from '@/components/Classes';
import { HomeRow } from '@/components/HomeRow';
import { PersonAvatar } from '@/components/Media';
import { Button, Card, Chips, Empty, Field, Flash, H2, Loading, MultiChips, P, Toggle } from '@/components/ui';
import { useMe } from '@/lib/auth';
import { useLoad } from '@/lib/data';
import { fmtTime, localDay, weekdayShort } from '@/lib/format';
import { tn, tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';
import {
  gymPtAnswer, gymPtAttend, gymPtCancel, gymPtOfferSave, gymPtStaff, gymPtTrainers, myPt, normTime, PT_CANCEL, PT_DURATIONS, PT_LEAD,
  sortWindows, validTime, type PtBooking, type PtOffer, type PtStatus, type PtTrainer, type PtWindow,
} from '@/lib/pt';
import { errorText } from '@/lib/supabase';
import { card, colors, fonts } from '@/theme';

const manageHref = (id: string): Href => ({ pathname: '/gym-manage/[id]', params: { id, tab: 'treninky' } });
/** ISO den v týdnu (1 = po) → zkratka v jazyce aplikace */
export const isoDay = (d: number) => weekdayShort(d % 7);
const when = (b: { starts_at: string }) => `${scheduleDay(localDay(b.starts_at))} ${fmtTime(b.starts_at)}`;

export function ptStatusLabel(b: PtBooking) {
  const m: Record<PtStatus, string> = {
    pending: tx('Čeká na potvrzení'), confirmed: tx('Potvrzeno ✓'), declined: tx('Odmítnuto'),
    cancelled: b.cancelled_by_me ? tx('Zrušil/a jsi') : tx('Zrušeno'), expired: tx('Bez odpovědi'),
  };
  return m[b.status];
}

/** Detail posilovny: „Osobní trénink“ → výběr trenéra a času; tým bez nabídky vidí, jak ji zapnout */
export function PtGymRow({ gymId, staff }: { gymId: string; staff: boolean }) {
  const { data } = useLoad(() => gymPtTrainers(gymId), [gymId]);
  if (!data) return null;
  const others = data.filter(t => !t.me);
  if (!others.length) {
    if (!staff) return null;
    return <HomeRow icon="person" testID="pt-gym-row" title={data.length ? tx('Tvoje nabídka osobních tréninků') : tx('Nabízej osobní tréninky')}
      sub={data.length ? tx('Ostatní tě tu vidí v nabídce. Klepnutím ji upravíš.') : tx('Vyber délky a kdy máš volno, lidé ti pošlou žádost.')}
      onPress={() => router.push(manageHref(gymId))} />;
  }
  const days = [...new Set(others.flatMap(t => t.days))].sort((a, b) => a - b);
  return <HomeRow icon="person" testID="pt-gym-row" title={tx('Osobní trénink')}
    sub={[others.map(t => t.trainer.name).join(', '), days.map(isoDay).join(', ')].join(' · ')}
    onPress={() => router.push({ pathname: '/gym-pt/[id]', params: { id: gymId } })} />;
}

/** Trenér v nabídce: jméno, o sobě, cena, délky a dny; klepnutím výběr */
export function PtTrainerCard({ t, on, onPress }: { t: PtTrainer; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked: on }} testID="pt-trainer"
      style={{ ...card, padding: 12, marginBottom: 8, flexDirection: 'row', gap: 12, ...(on ? { borderColor: colors.accent, borderWidth: 1.5 } : null) }}>
      <PersonAvatar name={t.trainer.name} path={t.trainer.avatar} id={t.trainer.id} size={44} />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={{ fontFamily: fonts.displayBold, fontSize: 18, color: colors.ink }}>{t.trainer.name}</Text>
        {t.about ? <P small>{t.about}</P> : null}
        <P small muted>{[t.price, t.durations.map(d => `${d} min`).join(' / '), t.days.map(isoDay).join(', ')].filter(Boolean).join(' · ')}</P>
      </View>
      {on && <Ionicons name="checkmark-circle" size={22} color={colors.accent} />}
    </Pressable>
  );
}

/** Kulatá ikona (✓ / ✕) pro odpověď a docházku */
function RoundIcon({ on, bad, icon, label, onPress, disabled }: {
  on?: boolean; bad?: boolean; icon: 'checkmark' | 'close'; label: string; onPress: () => void; disabled?: boolean;
}) {
  const fill = on ? (bad ? colors.bad : colors.accent) : 'transparent';
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: !!on }} hitSlop={6}
      style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5,
        borderColor: on ? fill : bad ? colors.bad : colors.accent, backgroundColor: fill, opacity: disabled ? 0.5 : 1 }}>
      <Ionicons name={icon} size={19} color={on ? colors.onAccent : bad ? colors.bad : colors.accentInk} />
    </Pressable>
  );
}

/** Jeden trénink: kdy, s kým, stav; podle oprávnění potvrdit / odmítnout, zrušit, docházka */
export function PtBookingRow({ b, onChanged, staffView, showTrainer }: { b: PtBooking; onChanged: () => void; staffView?: boolean; showTrainer?: boolean }) {
  const me = useMe();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [asking, setAsking] = useState<'decline' | 'cancel' | null>(null);
  const [reason, setReason] = useState('');
  async function run(key: string, fn: () => Promise<unknown>) {
    setBusy(key); setErr(null);
    try { await fn(); setAsking(null); setReason(''); onChanged(); } catch (e) { setErr(errorText(e)); } finally { setBusy(null); }
  }
  // v seznamu posilovny je i můj vlastní trénink u jiného trenéra (majitel, správce): ukázat trenéra
  const who = staffView && b.user && !b.mine ? b.user : b.trainer;
  const live = b.status === 'pending' || b.status === 'confirmed';
  const sub = [
    staffView ? (b.mine ? tx('můj trénink') : showTrainer && b.trainer.id !== me.id ? tx('s trenérem {name}', { name: b.trainer.name }) : null) : b.gym.name,
    `${b.duration_min} min`,
  ].filter(Boolean).join(' · ');
  return (
    <View testID="pt-booking" style={{ ...card, padding: 12, marginBottom: 8, gap: 6, opacity: live || b.attended != null || b.can_attend ? 1 : 0.65,
      ...(b.status === 'confirmed' && b.starts_at > new Date().toISOString() ? { borderColor: colors.accent, borderWidth: 1.5 } : null) }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <PersonAvatar name={who.name} path={who.avatar} id={who.id} size={38} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={{ fontFamily: fonts.displayBold, fontSize: 17, color: colors.ink }}>{when(b)} · {who.name}</Text>
          <P small muted numberOfLines={1}>{sub}</P>
          <P small style={{ color: b.status === 'confirmed' ? colors.accentInk : b.status === 'pending' ? colors.ink : colors.muted }}>
            {ptStatusLabel(b)}{b.attended === true ? ` · ${tx('přišel/přišla ✓')}` : b.attended === false ? ` · ${tx('nepřišel/nepřišla')}` : ''}
          </P>
        </View>
        {b.can_answer && asking !== 'decline' && <>
          <RoundIcon icon="close" bad label={tx('Odmítnout')} disabled={!!busy} onPress={() => setAsking('decline')} />
          <RoundIcon icon="checkmark" label={tx('Potvrdit')} disabled={!!busy} onPress={() => run('yes', () => gymPtAnswer(b.id, true))} />
        </>}
        {b.can_attend && <>
          <RoundIcon icon="close" bad on={b.attended === false} label={tx('Nepřišel/nepřišla: {name}', { name: who.name })} disabled={!!busy}
            onPress={() => run('att', () => gymPtAttend(b.id, b.attended === false ? null : false))} />
          <RoundIcon icon="checkmark" on={b.attended === true} label={tx('Přišel/přišla: {name}', { name: who.name })} disabled={!!busy}
            onPress={() => run('att', () => gymPtAttend(b.id, b.attended === true ? null : true))} />
        </>}
      </View>
      {b.note ? <P small>„{b.note}“</P> : null}
      {b.reason && !live ? <P small muted>{tx('Důvod: {r}', { r: b.reason })}</P> : null}
      {asking && (
        <View>
          <Field label={tx('Důvod (nepovinné)')} value={reason} onChangeText={setReason} maxLength={200}
            placeholder={asking === 'decline' ? tx('např. Ten den nemůžu, zkus čtvrtek') : undefined} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button small kind="bad" title={asking === 'decline' ? tx('Odmítnout') : tx('Zrušit trénink')} loading={!!busy}
              onPress={() => run('no', () => asking === 'decline' ? gymPtAnswer(b.id, false, reason) : gymPtCancel(b.id, reason))} />
            <Button small title={tx('Zpět')} onPress={() => { setAsking(null); setReason(''); }} />
          </View>
        </View>
      )}
      {b.can_cancel && !asking && !b.can_answer && (
        <Button small title={b.status === 'pending' && b.mine ? tx('Stáhnout žádost') : tx('Zrušit trénink')} style={{ alignSelf: 'flex-start' }}
          onPress={() => setAsking('cancel')} />
      )}
      {b.mine && b.status === 'confirmed' && !b.can_cancel && b.starts_at > new Date().toISOString() && (
        <P small muted>{tx('Zrušit už nejde, domluv se s trenérem.')}</P>
      )}
      {b.mine && b.cancel_until && b.can_cancel && (
        <P small muted>{tx('Zrušit můžeš do {d}.', { d: when({ starts_at: b.cancel_until }) })}</P>
      )}
      <Flash text={err} kind="bad" />
    </View>
  );
}

/** Lekce → Osobní tréninky: moje žádosti a domluvené tréninky */
export function MyPtList() {
  const { on } = useModules();
  const { data, reload } = useLoad(() => (on.clubs && on.social ? myPt() : Promise.resolve(null)), [on.clubs, on.social]);
  if (!data) return null;
  return (
    <View testID="my-pt">
      <H2>{tx('Osobní tréninky')}</H2>
      {data.bookings.length
        ? data.bookings.map(b => <PtBookingRow key={b.id} b={b} onChanged={reload} />)
        : <P small muted>{tx('Osobní trénink s trenérem domluvíš v detailu posilovny, kde trenéři nabízejí volné časy.')}</P>}
    </View>
  );
}

/** Přehled: domluvený trénink v příštích 24 h a čekající žádosti (trenér) */
export function PtHomeRows() {
  const { on } = useModules();
  const { data } = useLoad(async () => {
    const r = on.clubs && on.social ? await myPt().catch(() => null) : null;
    if (!r) return null;
    const now = new Date().toISOString();
    const soon = new Date(Date.now() + 24 * 3600e3).toISOString();
    return { requests: r.requests, next: r.bookings.find(b => b.status === 'confirmed' && b.starts_at > now && b.starts_at < soon) ?? null };
  }, [on.clubs, on.social]);
  if (!data) return null;
  const next = data.next;
  return <>
    {next && (
      <HomeRow icon="person" accent testID="home-next-pt" title={`${when(next)} · ${tx('Trénink s {name}', { name: next.trainer.name })}`}
        sub={next.gym.name} onPress={() => router.push('/classes')} />
    )}
    {data.requests.map(r => (
      <HomeRow key={r.gym.id} icon="person-add" accent testID="home-pt-requests"
        title={tn(r.n, '{n} žádost o osobní trénink|{n} žádosti o osobní trénink|{n} žádostí o osobní trénink')}
        sub={r.gym.name} onPress={() => router.push(manageHref(r.gym.id))} />
    ))}
  </>;
}

/** Režim Posilovna: čekající žádosti o trénink u mě v této posilovně */
export function PtWaitingRow({ gymId }: { gymId: string }) {
  const { data } = useLoad(() => myPt().catch(() => null), [gymId]);
  const r = data?.requests.find(x => x.gym.id === gymId);
  if (!r) return null;
  return <HomeRow icon="person-add" accent testID="gm-pt-requests"
    title={tn(r.n, '{n} žádost o osobní trénink|{n} žádosti o osobní trénink|{n} žádostí o osobní trénink')}
    sub={tx('Potvrď nebo odmítni, dokud je termín volný.')} onPress={() => router.push(manageHref(gymId))} />;
}

const EMPTY: PtOffer = { active: true, durations: [60], price: null, about: null, lead_hours: 12, cancel_hours: 12, windows: [] };

/** Moje posilovna → Tréninky: žádosti a domluvené tréninky + moje nabídka (délky, cena, volné časy) */
export function PtManager({ gymId }: { gymId: string }) {
  const { data, error, reload } = useLoad(() => gymPtStaff(gymId), [gymId]);
  if (error) return <Flash text={errorText(error)} kind="bad" />;
  if (!data) return <Loading />;
  const now = new Date().toISOString();
  const pending = data.bookings.filter(b => b.status === 'pending');
  const upcoming = data.bookings.filter(b => b.status === 'confirmed' && b.starts_at > now);
  const past = data.bookings.filter(b => b.status === 'confirmed' && b.starts_at <= now);
  return (
    <View testID="pt-manager">
      {pending.length > 0 && <>
        <H2>{tx('Žádosti')}</H2>
        {pending.map(b => <PtBookingRow key={b.id} b={b} onChanged={reload} staffView showTrainer={data.all} />)}
      </>}
      <H2>{tx('Domluvené')}</H2>
      {upcoming.length ? upcoming.map(b => <PtBookingRow key={b.id} b={b} onChanged={reload} staffView showTrainer={data.all} />)
        : <P small muted>{tx('Zatím žádný domluvený trénink.')}</P>}
      {past.length > 0 && <>
        <H2>{tx('Proběhlé (30 dní)')}</H2>
        {past.map(b => <PtBookingRow key={b.id} b={b} onChanged={reload} staffView showTrainer={data.all} />)}
      </>}
      <H2>{tx('Moje nabídka')}</H2>
      {data.verified
        ? <OfferEditor key={gymId} gymId={gymId} offer={data.offer} onSaved={reload} />
        : <Empty>{tx('Osobní tréninky může nabízet jen ověřená posilovna.')}</Empty>}
    </View>
  );
}

function OfferEditor({ gymId, offer, onSaved }: { gymId: string; offer: PtOffer | null; onSaved: () => void }) {
  const [o, setO] = useState<PtOffer>(offer ?? EMPTY);
  const [day, setDay] = useState(1);
  const [from, setFrom] = useState('16:00');
  const [to, setTo] = useState('20:00');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; kind: 'ok' | 'bad' } | null>(null);
  const set = <K extends keyof PtOffer>(k: K, v: PtOffer[K]) => setO(x => ({ ...x, [k]: v }));
  const okWindow = validTime(from) && validTime(to) && normTime(from) < normTime(to);

  function addWindow() {
    const w: PtWindow = { d: day, from: normTime(from), to: normTime(to) };
    if (o.windows.some(x => x.d === w.d && x.from < w.to && x.to > w.from)) {
      setMsg({ text: tx('Volné časy ve stejný den se nesmí překrývat.'), kind: 'bad' }); return;
    }
    setMsg(null);
    set('windows', sortWindows([...o.windows, w]));
  }
  async function save() {
    setBusy(true); setMsg(null);
    try {
      await gymPtOfferSave(gymId, o);
      setMsg({ text: o.active && o.windows.length ? tx('Uloženo ✓ Lidé tě uvidí v detailu posilovny.') : tx('Uloženo ✓'), kind: 'ok' });
      onSaved();
    } catch (e) { setMsg({ text: errorText(e), kind: 'bad' }); } finally { setBusy(false); }
  }

  return (
    <Card style={{ marginTop: 4 }}>
      <View testID="pt-offer">
        {!offer && <P small style={{ marginBottom: 6 }}>{tx('Nabídni osobní tréninky: vyber délky a kdy máš volno. Lidé ti pošlou žádost, ty ji potvrdíš. Platí se na místě.')}</P>}
        <Toggle label={tx('Nabízím osobní tréninky')} hint={tx('Vypnutím zmizíš z nabídky, domluvené tréninky zůstanou.')} value={o.active} onChange={v => set('active', v)} />
        <MultiChips label={tx('Délka tréninku')} options={PT_DURATIONS.map(String)} labels={PT_DURATIONS.map(d => `${d} min`)}
          value={o.durations.map(String)} onChange={v => set('durations', v.map(Number).sort((a, b) => a - b))} />
        <Field label={tx('Cena')} value={o.price ?? ''} onChangeText={t => set('price', t)} maxLength={120} placeholder={tx('např. 700 Kč / 60 min, první trénink zdarma')} />
        <Field label={tx('O mně')} value={o.about ?? ''} onChangeText={t => set('about', t)} maxLength={300} multiline placeholder={tx('Na co se zaměřuješ, s kým rád/a pracuješ')} />

        <Text style={{ fontFamily: fonts.bodySemi, fontSize: 14, color: colors.ink, marginBottom: 6 }}>{tx('Kdy mám volno (každý týden)')}</Text>
        {o.windows.map((w, i) => (
          <View key={`${w.d}-${w.from}`} testID="pt-window" style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 }}>
            <P bold style={{ width: 34 }}>{isoDay(w.d)}</P>
            <P style={{ flex: 1 }}>{w.from}–{w.to}</P>
            <Pressable onPress={() => set('windows', o.windows.filter((_, j) => j !== i))} accessibilityRole="button" hitSlop={6}
              accessibilityLabel={tx('Odebrat volný čas {d} {from}–{to}', { d: isoDay(w.d), from: w.from, to: w.to })}
              style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="trash-outline" size={19} color={colors.bad} />
            </Pressable>
          </View>
        ))}
        {!o.windows.length && <P small muted style={{ marginBottom: 6 }}>{tx('Přidej aspoň jeden volný čas, jinak tě lidé v nabídce neuvidí.')}</P>}
        <Chips options={[1, 2, 3, 4, 5, 6, 7].map(d => ({ value: d, label: isoDay(d) }))} value={day} onChange={setDay} />
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
          <Field label={tx('Od')} value={from} onChangeText={setFrom} maxLength={5} keyboardType="numbers-and-punctuation" style={{ flex: 1 }} />
          <Field label={tx('Do')} value={to} onChangeText={setTo} maxLength={5} keyboardType="numbers-and-punctuation" style={{ flex: 1 }} />
          <Pressable onPress={addWindow} disabled={!okWindow} accessibilityRole="button" accessibilityLabel={tx('Přidat volný čas')} testID="pt-window-add"
            style={{ width: 48, height: 48, borderRadius: 24, marginBottom: 14, alignItems: 'center', justifyContent: 'center',
              backgroundColor: okWindow ? colors.ink : colors.surface2 }}>
            <Ionicons name="add" size={24} color={okWindow ? colors.inverse : colors.faint} />
          </Pressable>
        </View>
        {!okWindow && <P small muted style={{ marginTop: -8, marginBottom: 8 }}>{tx('Čas napiš jako 16:00, minuty po čtvrthodinách.')}</P>}

        <Chips label={tx('Žádost nejpozději předem')} options={PT_LEAD.map(h => ({ value: h, label: `${h} h` }))} value={o.lead_hours} onChange={v => set('lead_hours', v)} />
        <Chips label={tx('Zrušit potvrzený trénink jde nejpozději')} options={PT_CANCEL.map(h => ({ value: h, label: h ? tx('{n} h předem', { n: h }) : tx('kdykoli') }))}
          value={o.cancel_hours} onChange={v => set('cancel_hours', v)} />

        <Flash text={msg?.text ?? null} kind={msg?.kind} />
        <Button kind="primary" block title={tx('Uložit nabídku')} loading={busy} disabled={!o.durations.length} onPress={save} />
      </View>
    </Card>
  );
}
