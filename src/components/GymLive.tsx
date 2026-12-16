import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { HomeRow } from '@/components/HomeRow';
import { Card, Flash, P, Toggle } from '@/components/ui';
import { gymLive, gymLiveSet } from '@/lib/clubs';
import { useLoad } from '@/lib/data';
import { weekdayShort } from '@/lib/format';
import { tx } from '@/lib/i18n';
import { errorText } from '@/lib/supabase';
import { colors, fonts, radius } from '@/theme';

/**
 * Detail posilovny: „Teď v posilovně“ – kolik lidí přišlo za 90 minut (zaokrouhleně), jak je to proti obvyklému stavu
 * a kdy bývá klidněji. Ukazuje se jen posilovně, která zapisuje vstupy; tým vidí, proč se ještě neukazuje, a může ji skrýt.
 */
export function GymLiveCard({ gymId }: { gymId: string }) {
  const { data, reload } = useLoad(() => gymLive(gymId), [gymId]);
  const [err, setErr] = useState<string | null>(null);
  if (!data) return null;
  async function toggle(v: boolean) {
    setErr(null);
    try { await gymLiveSet(gymId, v); reload(); } catch (e) { setErr(errorText(e)); }
  }
  if (!data.enough) {
    return data.staff ? (
      <View style={{ marginTop: 12 }} testID="gym-live-setup">
        <HomeRow icon="pulse" title={tx('Teď v posilovně')}
          sub={tx('Členové uvidí, kolik je tu lidí, až budete zapisovat vstupy (zatím {n} za 4 týdny, potřeba 20).', { n: data.recent ?? 0 })}
          onPress={() => router.push({ pathname: '/gym-checkin/[id]', params: { id: gymId } })} />
      </View>
    ) : null;
  }
  const level = data.level ?? 'normal';
  const label = { quiet: tx('Klid'), normal: tx('Běžně'), busy: tx('Plno') }[level];
  const hours = (data.hours ?? []).filter(x => x.h >= 6 && x.h <= 22);
  const max = Math.max(1, ...hours.map(x => x.n));
  return (
    <Card style={{ marginTop: 12 }}>
      <View testID="gym-live">
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <P small bold>{tx('Teď v posilovně')}</P>
          <View style={{ borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3,
            backgroundColor: level === 'busy' ? colors.accent : level === 'quiet' ? colors.surface2 : colors.accentSoft }}>
            <Text style={{ fontFamily: fonts.bodySemi, fontSize: 12, color: level === 'busy' ? colors.onAccent : level === 'quiet' ? colors.ink : colors.accentInk }}>{label}</Text>
          </View>
        </View>
        <Text style={{ fontFamily: fonts.displayBold, fontSize: 30, color: colors.ink, marginTop: 4 }}>
          {data.now == null ? tx('Skoro prázdno') : tx('Asi {n} lidí', { n: data.now })}
        </Text>
        <P small muted>
          {[data.usual != null ? tx('obvykle v tuhle dobu asi {n}', { n: data.usual }) : tx('obvykle v tuhle dobu skoro nikdo'),
            data.quieter_at != null ? tx('klidněji od {h}:00', { h: data.quieter_at }) : null].filter(Boolean).join(' · ')}
        </P>
        {hours.some(x => x.n > 0) && (
          <View style={{ marginTop: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: 44, gap: 2 }}
              accessibilityLabel={tx('Obvyklá obsazenost po hodinách')}>
              {hours.map(x => (
                <View key={x.h} style={{ flex: 1, height: Math.max(2, (x.n / max) * 44), borderTopLeftRadius: 2, borderTopRightRadius: 2,
                  backgroundColor: x.h === data.hour ? colors.accent : colors.surface2 }} />
              ))}
            </View>
            <View style={{ flexDirection: 'row' }}>
              {hours.map(x => (
                <Text key={x.h} style={{ flex: 1, textAlign: 'center', fontSize: 9, fontFamily: fonts.body, color: colors.muted }}>
                  {x.h % 3 === 0 ? x.h : ''}
                </Text>
              ))}
            </View>
            <P small muted style={{ marginTop: 2 }}>
              {tx('Obvyklý průběh dne ({d}) podle vstupů za 8 týdnů. Jen přibližně, nikdo není vidět jménem.', { d: weekdayShort(data.weekday ?? 1) })}
            </P>
          </View>
        )}
        {data.can_edit && (
          <View style={{ marginTop: 8 }} testID="gym-live-toggle">
            <Toggle label={tx('Ukazovat ostatním')} hint={data.show ? tx('Vidí to každý v detailu posilovny.') : tx('Teď to vidí jen tým posilovny.')}
              value={data.show} onChange={toggle} />
          </View>
        )}
        {err ? <Flash text={err} kind="bad" /> : null}
      </View>
    </Card>
  );
}
