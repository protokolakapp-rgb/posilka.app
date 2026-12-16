import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { BookButton, scheduleDay } from '@/components/Classes';
import { HomeRow } from '@/components/HomeRow';
import { Button, H2, P, Tag } from '@/components/ui';
import { gymEvents, myGymEvents, type ClassSession } from '@/lib/clubs';
import { useLoad } from '@/lib/data';
import { fmtShort, fmtTime, localDay } from '@/lib/format';
import { tx } from '@/lib/i18n';
import { getLocal, setLocal } from '@/lib/local';
import { useModules } from '@/lib/modules';
import { card, colors, fonts } from '@/theme';

const when = (s: { starts_at: string }) => `${scheduleDay(localDay(s.starts_at))} ${fmtTime(s.starts_at)}`;

/** Karta akce: datum jako kalendářní lístek, název, cena, obsazenost, přihlásit / odhlásit */
export function EventCard({ s, onChanged }: { s: ClassSession; onChanged: () => void }) {
  const day = localDay(s.starts_at);
  const status = s.my_status === 'booked' ? tx('Jdeš ✓') : s.my_status === 'waitlist' ? tx('Náhradník – {n}. v pořadí', { n: s.my_position ?? 1 }) : null;
  return (
    <View testID="event-card" style={{ ...card, padding: 12, marginBottom: 8, flexDirection: 'row', alignItems: 'center', gap: 12, opacity: s.cancelled ? 0.6 : 1,
      ...(s.my_status === 'booked' ? { borderColor: colors.accent, borderWidth: 1.5 } : null) }}>
      <Pressable onPress={() => router.push({ pathname: '/class/[id]', params: { id: s.id } })} accessibilityRole="button"
        accessibilityLabel={`${s.title}, ${when(s)}`} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ width: 54, alignItems: 'center', borderRadius: 10, overflow: 'hidden', borderWidth: 1, borderColor: colors.line }}>
          <Text style={{ alignSelf: 'stretch', textAlign: 'center', backgroundColor: colors.accent, color: colors.onAccent, fontFamily: fonts.bodySemi, fontSize: 11, paddingVertical: 2 }}>
            {scheduleDay(day).split(' ')[0]}
          </Text>
          <Text style={{ fontFamily: fonts.display, fontSize: 20, color: colors.ink, paddingTop: 2 }}>{fmtShort(day)}</Text>
          <Text style={{ fontFamily: fonts.body, fontSize: 11, color: colors.muted, paddingBottom: 3 }}>{fmtTime(s.starts_at)}</Text>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={2} style={{ fontFamily: fonts.displayBold, fontSize: 17, color: colors.ink, textDecorationLine: s.cancelled ? 'line-through' : 'none' }}>{s.title}</Text>
          <P small muted numberOfLines={1}>{[s.price, s.trainer?.name, s.room].filter(Boolean).join(' · ') || `${s.duration_min} min`}</P>
          <P small numberOfLines={1} style={{ color: status ? colors.accentInk : colors.muted }}>
            {status ?? tx('Volných míst: {n}', { n: Math.max(0, s.capacity - s.booked) })}
          </P>
        </View>
      </Pressable>
      <BookButton s={s} onChanged={onChanged} />
    </View>
  );
}

/** Detail posilovny: nadcházející akce (bez akcí nic) */
export function GymEvents({ gymId }: { gymId: string }) {
  const { data, reload } = useLoad(() => gymEvents(gymId), [gymId]);
  const list = (data ?? []).filter(s => !s.cancelled);
  if (!list.length) return null;
  return (
    <View testID="gym-events">
      <H2>{tx('Akce')}</H2>
      {list.map(s => <EventCard key={s.id} s={s} onChanged={reload} />)}
    </View>
  );
}

/** Moje posilovna → Rozvrh: akce ke správě (klepnutím úprava) a „+ Nová akce“ */
export function EventsManage({ gymId }: { gymId: string }) {
  const { data } = useLoad(() => gymEvents(gymId), [gymId]);
  return (
    <View testID="events-manage">
      <H2>{tx('Jednorázové akce')}</H2>
      {(data ?? []).map(s => (
        <HomeRow key={s.id} icon={s.cancelled ? 'close-circle' : 'sparkles'} testID="event-row" title={s.title}
          sub={[when(s), s.cancelled ? tx('zrušeno') : `${s.booked}/${s.capacity}`, s.trainer?.name].filter(Boolean).join(' · ')}
          onPress={s.can_manage && !s.cancelled && s.starts_at > new Date().toISOString()
            ? () => router.push({ pathname: '/event-edit', params: { gym: gymId, id: s.class_id } })
            : () => router.push({ pathname: '/class/[id]', params: { id: s.id } })} />
      ))}
      {data && !data.length && <P small muted>{tx('Seminář, otevřený den, závody nebo lekce navíc: jeden termín, přihlašování jako u lekcí. Lidé z posilovny dostanou upozornění.')}</P>}
      <Button title={tx('+ Nová akce')} onPress={() => router.push({ pathname: '/event-edit', params: { gym: gymId } })} style={{ alignSelf: 'flex-start', marginTop: 8 }} />
    </View>
  );
}

const SEEN = 'eventSeen';

/** Přehled: akce z mé posilovny v příštích 14 dnech, kam ještě nejdu (✕ = tuhle už neukazovat) */
export function EventHomeRow() {
  const { on } = useModules();
  const { data } = useLoad(async () => {
    if (!on.clubs || !on.social) return null;
    const [list, seen] = await Promise.all([myGymEvents().catch(() => []), getLocal(SEEN)]);
    const gone = new Set((seen ?? '').split(','));
    return list.find(s => !gone.has(s.id)) ?? null;
  }, [on.clubs, on.social]);
  const [hidden, setHidden] = useState<string | null>(null);
  if (!data || data.id === hidden) return null;
  return (
    <HomeRow icon="sparkles" accent testID="home-event" title={tx('Akce: {title}', { title: data.title })}
      sub={[when(data), data.gym.name, data.price].filter(Boolean).join(' · ')}
      onPress={() => router.push({ pathname: '/class/[id]', params: { id: data.id } })}
      onDismiss={async () => {
        setHidden(data.id);
        const prev = (await getLocal(SEEN)) ?? '';
        setLocal(SEEN, [data.id, ...prev.split(',').filter(Boolean)].slice(0, 30).join(','));
      }} />
  );
}

/** Štítek „Akce“ v detailu termínu */
export const EventTag = () => <View style={{ flexDirection: 'row', marginBottom: 4 }}><Tag strong>{tx('Akce@tag')}</Tag></View>;
