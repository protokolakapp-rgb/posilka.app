import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { HomeRow } from '@/components/HomeRow';
import { Button, Card, Chips, Empty, Flash, H2, Loading, P } from '@/components/ui';
import { classBook, classCancel, gymClassRules, gymClassRulesSave, gymSchedule, myClassStanding, type ClassSession } from '@/lib/clubs';
import { useLoad } from '@/lib/data';
import { dayName, dayOffset, fmtShort, fmtTime, localDay } from '@/lib/format';
import { tn, tx } from '@/lib/i18n';
import { errorText } from '@/lib/supabase';
import { noTabSwipe } from '@/lib/swipeGuard';
import { card, colors, fonts, radius } from '@/theme';

/** „Dnes“, „Zítra“, jinak „út 22. 12.“ */
export const scheduleDay = (iso: string) =>
  iso === dayOffset(0) ? tx('Dnes') : iso === dayOffset(1) ? tx('Zítra') : `${dayName(iso)} ${fmtShort(iso)}`;

/** Přihlásit / odhlásit jedním klepnutím (stav podle přihlášky a kapacity) */
export function BookButton({ s, onChanged }: { s: ClassSession; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const now = new Date().toISOString();
  if (s.cancelled) return <P small style={{ color: colors.bad }}>{tx('Zrušeno')}</P>;
  if (s.starts_at <= now) return null;
  async function run(fn: () => Promise<unknown>) {
    setBusy(true); setErr(null);
    try { await fn(); onChanged(); } catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
  }
  let btn;
  if (s.my_status) {
    btn = <Button small title={s.my_status === 'waitlist' ? tx('Zrušit náhradníka') : tx('Odhlásit se')} loading={busy} onPress={() => run(() => classCancel(s.id))} />;
  } else if (s.opens_at > now) {
    btn = <P small muted>{tx('Přihlašování od {d}', { d: `${scheduleDay(localDay(s.opens_at))} ${fmtTime(s.opens_at)}` })}</P>;
  } else {
    const full = s.booked >= s.capacity;
    btn = <Button small kind={full ? 'default' : 'primary'} title={full ? tx('Náhradník') : tx('Přihlásit se')} loading={busy} onPress={() => run(() => classBook(s.id))} />;
  }
  return <View style={{ alignItems: 'flex-end', gap: 4 }}>{btn}{err ? <P small style={{ color: colors.bad, maxWidth: 160, textAlign: 'right' }}>{err}</P> : null}</View>;
}

/** Jedna lekce v rozvrhu: čas, název, trenér a sál, obsazenost, moje přihláška; klepnutím detail */
export function SessionRow({ s, onChanged, showDay, showGym }: { s: ClassSession; onChanged: () => void; showDay?: boolean; showGym?: boolean }) {
  const full = s.booked >= s.capacity;
  const status = s.my_status === 'booked' ? tx('Jsi přihlášený/á ✓')
    : s.my_status === 'waitlist' ? tx('Náhradník – {n}. v pořadí', { n: s.my_position ?? 1 }) : null;
  return (
    <View testID="session-row" style={{ ...card, padding: 12, marginBottom: 8, flexDirection: 'row', alignItems: 'center', gap: 12,
      opacity: s.cancelled ? 0.6 : 1, ...(s.my_status === 'booked' ? { borderColor: colors.accent, borderWidth: 1.5 } : null) }}>
      <Pressable onPress={() => router.push({ pathname: '/class/[id]', params: { id: s.id } })} accessibilityRole="button" accessibilityLabel={`${s.title} ${fmtTime(s.starts_at)}`}
        style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ width: 54, alignItems: 'center' }}>
          {showDay && <Text style={{ fontFamily: fonts.bodySemi, fontSize: 11, color: colors.muted, textTransform: 'uppercase' }}>{scheduleDay(localDay(s.starts_at))}</Text>}
          <Text style={{ fontFamily: fonts.display, fontSize: 24, color: colors.ink }}>{fmtTime(s.starts_at)}</Text>
          <Text style={{ fontFamily: fonts.body, fontSize: 11, color: colors.muted }}>{s.duration_min} min</Text>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={{ fontFamily: fonts.displayBold, fontSize: 17, color: colors.ink, textDecorationLine: s.cancelled ? 'line-through' : 'none' }}>{s.title}</Text>
          <P small muted numberOfLines={1}>{[s.event ? tx('akce') : null, showGym ? s.gym?.name : null, s.trainer?.name, s.room].filter(Boolean).join(' · ') || ' '}</P>
          <P small numberOfLines={1} style={{ color: status ? colors.accentInk : full ? colors.bad : colors.muted }}>
            {status ?? `${s.booked}/${s.capacity}${s.waitlist ? ` · ${tx('náhradníci {n}', { n: s.waitlist })}` : ''}`}
          </P>
        </View>
      </Pressable>
      <BookButton s={s} onChanged={onChanged} />
    </View>
  );
}

/** Rozvrh posilovny na 7 dní: čipy dnů a lekce vybraného dne. Bez lekcí se neukáže (kromě týmu). */
export function GymSchedule({ gymId, staff, title }: { gymId: string; staff?: boolean; title?: string }) {
  const today = dayOffset(0);
  const { data, error, reload } = useLoad(() => gymSchedule(gymId, today, 7), [gymId, today]);
  const [day, setDay] = useState(today);
  if (error) return <Flash text={errorText(error)} kind="bad" />;
  if (!data) return <Loading />;
  if (!data.length && !staff) return null;
  const days = Array.from({ length: 7 }, (_, i) => dayOffset(i));
  const count = (d: string) => data.filter(s => localDay(s.starts_at) === d && !s.cancelled).length;
  const list = data.filter(s => localDay(s.starts_at) === day);
  return (
    <View testID="gym-schedule">
      {title ? <H2>{title}</H2> : null}
      {!staff && <MyStanding gymId={gymId} />}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} {...noTabSwipe} contentContainerStyle={{ gap: 6, paddingBottom: 8 }}>
        {days.map(d => {
          const sel = d === day; const n = count(d);
          return (
            <Pressable key={d} onPress={() => setDay(d)} accessibilityRole="button" accessibilityState={{ selected: sel }}
              style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: radius.pill, borderWidth: 1,
                borderColor: sel ? colors.ink : colors.line, backgroundColor: sel ? colors.ink : colors.surface, alignItems: 'center' }}>
              <Text style={{ fontFamily: fonts.bodySemi, fontSize: 13, color: sel ? colors.inverse : colors.ink }}>{scheduleDay(d)}</Text>
              <Text style={{ fontFamily: fonts.body, fontSize: 11, color: sel ? colors.inverse : colors.muted }}>{n ? `${n} ×` : '–'}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      {list.length ? list.map(s => <SessionRow key={s.id} s={s} onChanged={reload} />) : <Empty>{tx('Tento den žádná lekce.')}</Empty>}
    </View>
  );
}

/** Ikona + popisek pro detail lekce */
export function InfoLine({ icon, text }: { icon: keyof typeof Ionicons.glyphMap; text: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 3 }}>
      <Ionicons name={icon} size={17} color={colors.muted} />
      <P style={{ flexShrink: 1 }}>{text}</P>
    </View>
  );
}

/** Člen: neomluvené absence v posilovně a blokace přihlašování (jen když nějaká je) */
function MyStanding({ gymId }: { gymId: string }) {
  const { data } = useLoad(() => myClassStanding(gymId), [gymId]);
  if (!data || (!data.noshows && !data.blocked_until)) return null;
  return (
    <View style={{ marginBottom: 8 }} testID="class-standing">
      {data.blocked_until ? (
        <HomeRow icon="alert-circle" accent title={tx('Přihlašovat se můžeš od {d}', { d: fmtShort(data.blocked_until) })}
          sub={tx('Kvůli neomluveným absencím na lekcích. Když nemůžeš přijít, odhlas se předem.')} />
      ) : (
        <HomeRow icon="alert-circle" title={data.limit
          ? tx('Neomluvené absence: {n} z {limit}', { n: data.noshows, limit: data.limit })
          : tn(data.noshows, '{n} neomluvená absence|{n} neomluvené absence|{n} neomluvených absencí')}
          sub={data.limit ? tx('Při {limit} za 30 dní se {days} dní nepůjde přihlašovat. Když nemůžeš přijít, odhlas se předem.', { limit: data.limit, days: data.days })
            : tx('Když nemůžeš přijít, odhlas se předem.')} />
      )}
    </View>
  );
}

/** Moje posilovna → Rozvrh: pravidlo proti absencím (majitel a správce mění, trenér vidí) */
export function ClassRulesCard({ gymId }: { gymId: string }) {
  const { data, reload } = useLoad(() => gymClassRules(gymId), [gymId]);
  const [msg, setMsg] = useState<string | null>(null);
  if (!data) return null;
  async function save(limit: number | null, days: number) {
    setMsg(null);
    try { await gymClassRulesSave(gymId, limit, days); reload(); } catch (e) { setMsg(errorText(e)); }
  }
  const lim = data.noshow_limit;
  return (
    <View testID="class-rules">
      <H2>{tx('Docházka a absence')}</H2>
      <Card>
        <P small muted>{tx('Kdo načte kartu u vstupu v čase lekce, má docházku zapsanou sám. Ostatní odškrtneš v detailu lekce.')}</P>
        {data.can_edit ? <>
          <P small bold style={{ marginTop: 10, marginBottom: 4 }}>{tx('Neomluvené absence za 30 dní, po kterých se nejde přihlašovat')}</P>
          <Chips value={lim == null ? 'off' : String(lim)} onChange={v => save(v === 'off' ? null : Number(v), data.noshow_days)}
            options={[{ value: 'off', label: tx('Vypnuto') }, { value: '2', label: '2' }, { value: '3', label: '3' }, { value: '5', label: '5' }]} />
          {lim != null && <>
            <P small bold style={{ marginTop: 10, marginBottom: 4 }}>{tx('Jak dlouho se nejde přihlašovat')}</P>
            <Chips value={String(data.noshow_days)} onChange={v => save(lim, Number(v))}
              options={[3, 7, 14].map(d => ({ value: String(d), label: tn(d, '{n} den|{n} dny|{n} dní') }))} />
          </>}
        </> : (
          <P small style={{ marginTop: 6 }}>{lim == null ? tx('Pravidlo proti absencím je vypnuté.')
            : tx('Po {limit} absencích za 30 dní se {days} dní nejde přihlašovat.', { limit: lim, days: data.noshow_days })}</P>
        )}
        {data.blocked > 0 && <P small muted style={{ marginTop: 6 }}>{tn(data.blocked, 'Teď se nemůže přihlašovat {n} člověk.|Teď se nemůžou přihlašovat {n} lidé.|Teď se nemůže přihlašovat {n} lidí.')}</P>}
        {msg ? <Flash text={msg} kind="bad" /> : null}
      </Card>
    </View>
  );
}
