import Ionicons from '@expo/vector-icons/Ionicons';
import { sportIcon, sportLine } from '@/components/Sport';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { BadgeIcon } from '@/components/Badges';
import { Button, Empty, ErrorBox, Kicker, Loading, P, Screen } from '@/components/ui';
import { achName, getTiers, isKnown, isSpecial, LEVELS, specialTier, tierStyle, TIER_NAME, type AchKey } from '@/lib/achievements';
import { measureName, measureUnit, MEASURE_KEYS, myTimeline, TIMELINE_PAGE, type TimelineItem } from '@/lib/body';
import { useLoad } from '@/lib/data';
import { fmtNum, fmtShort, monthName, parseDate } from '@/lib/format';
import { tn, tx, u } from '@/lib/i18n';
import { useModules } from '@/lib/modules';
import { colors, fonts, radius } from '@/theme';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

/** Časová osa: tréninky, rekordy, vážení, míry, odznaky a úrovně od nejnovějších (soukromé) */
export default function Timeline() {
  const { on } = useModules();
  const [more, setMore] = useState<TimelineItem[]>([]);
  const [end, setEnd] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const { data, error, loading, reload } = useLoad(async () => {
    const [items, tiers] = await Promise.all([myTimeline(), on.gamification ? getTiers().catch(() => ({})) : Promise.resolve({})]);
    return { items, tiers: tiers as Partial<Record<AchKey, number[]>> };
  }, [on.gamification]);

  if (error) return <Screen edges={['bottom']}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!data) return <Screen edges={['bottom']}><Loading /></Screen>;

  // po obnovení (návrat na obrazovku) zůstanou načtené starší, jen bez duplicit
  const seen = new Set(data.items.map(i => `${i.kind}:${i.ref}`));
  const items = [...data.items, ...more.filter(i => !seen.has(`${i.kind}:${i.ref}`))];
  const done = end ?? data.items.length < TIMELINE_PAGE;

  async function older() {
    setBusy(true);
    try {
      const next = await myTimeline(items[items.length - 1]);
      setMore(m => [...m, ...next]); setEnd(next.length < TIMELINE_PAGE);
    } finally { setBusy(false); }
  }

  let month = '';
  return (
    <Screen edges={['bottom']} onRefresh={() => { setMore([]); setEnd(null); reload(); }} refreshing={loading}>
      <P muted style={{ marginBottom: 8 }}>{tx('Všechno, co máš v Posilce za sebou, od nejnovějšího. Vidíš to jen ty.')}</P>
      {items.length === 0 && <>
        <Empty>{tx('Zatím tu nic není. Zapiš trénink nebo se zvaž a tvoje cesta začne.')}</Empty>
        <Button kind="primary" title={tx('Začít trénink')} onPress={() => router.push('/workout-new')} />
      </>}
      {items.map(i => {
        const d = parseDate(i.day);
        const m = `${monthName(d.getMonth())} ${d.getFullYear()}`;
        const head = m !== month;
        month = m;
        return (
          <View key={`${i.kind}:${i.ref}`}>
            {head && <View style={{ marginTop: 18, marginBottom: 4 }}><Kicker>{m}</Kicker></View>}
            <Item i={i} tiers={data.tiers} social={on.social} />
          </View>
        );
      })}
      {!done && items.length > 0 && <Button title={tx('Načíst starší')} loading={busy} onPress={older} block />}
      {done && items.length > 0 && <P small muted style={{ textAlign: 'center', marginTop: 16 }}>{tx('Tady tvoje cesta začala 🚀')}</P>}
    </Screen>
  );
}

function Item({ i, tiers, social }: { i: TimelineItem; tiers: Partial<Record<AchKey, number[]>>; social: boolean }) {
  let icon: IconName = 'ellipse';
  let title = '';
  let detail = '';
  let accent = false;
  let badge: React.ReactNode = null;
  let onPress: (() => void) | undefined;
  let share: (() => void) | undefined;

  if (i.kind === 'workout' && i.data.kind === 'sport') {
    icon = sportIcon(i.data.sport);
    title = i.data.title;
    detail = sportLine(i.data);
    onPress = () => router.push('/workouts');
    if (social) share = () => router.push({ pathname: '/post-new', params: { workout: i.ref } });
  } else if (i.kind === 'workout') {
    icon = 'barbell';
    title = i.data.title;
    const parts = [tn(i.data.exercises, '{n} cvik|{n} cviky|{n} cviků')];
    if (i.data.tonnage > 0) parts.push(`${fmtNum(Math.round(i.data.tonnage / 100) / 10)} ${u('t')}`);
    detail = parts.join(' · ');
    if (i.data.records.length) {
      accent = true;
      detail += `\n🏆 ${i.data.records.map(r => `${r.name} ${fmtNum(r.weight)} ${u('kg')}`).join(', ')}`;
    }
    onPress = () => router.push('/workouts');
    if (social) share = () => router.push({ pathname: '/post-new', params: { workout: i.ref } });
  } else if (i.kind === 'weight') {
    icon = 'scale';
    title = `${fmtNum(i.data.weight)} ${u('kg')}`;
    detail = i.data.diff ? tx('{d} kg od minulého vážení', { d: `${i.data.diff > 0 ? '+' : ''}${fmtNum(Math.round(i.data.diff * 10) / 10)}` }) : tx('Vážení');
    onPress = () => router.push('/progress');
  } else if (i.kind === 'measures') {
    icon = 'resize';
    title = tx('Míry');
    detail = MEASURE_KEYS.filter(k => i.data[k] != null).map(k => `${measureName(k)} ${fmtNum(i.data[k] as number)} ${measureUnit(k)}`).join(' · ');
    onPress = () => router.push('/progress');
  } else if (i.kind === 'badge') {
    const k = i.data.key;
    if (isKnown(k)) {
      const tier = isSpecial(k) ? specialTier(k) : tierStyle(i.data.tier, tiers[k as AchKey]?.length ?? i.data.tier);
      badge = <BadgeIcon badgeKey={k} tier={tier} size={40} />;
      title = i.data.label || achName(k);
      detail = isSpecial(k) ? achName(k) : tx('Odznak · {tier}', { tier: TIER_NAME[tier].toLowerCase() });
    } else { icon = 'ribbon'; title = tx('Nový odznak'); }
    accent = true;
    onPress = () => router.push('/badges');
  } else if (i.kind === 'level') {
    icon = 'arrow-up-circle';
    accent = true;
    title = tx('Úroveň {n} · {name}', { n: i.data.level, name: LEVELS[i.data.level - 1]?.name ?? '' });
    detail = tx('Nová úroveň');
    onPress = () => router.push('/badges');
  }

  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${title}. ${detail}`}
      style={({ pressed }) => [{ flexDirection: 'row', gap: 12, paddingVertical: 10, borderTopWidth: 1, borderColor: colors.lineSoft },
        pressed && { backgroundColor: colors.surface2 }]}>
      <View style={{ width: 48, alignItems: 'center' }}>
        <Text style={{ fontFamily: fonts.display, fontSize: 13, color: colors.muted, marginBottom: 4 }}>{fmtShort(i.day)}</Text>
        {badge ?? (
          <View style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.lineStrong, borderRadius: radius.sm,
            backgroundColor: accent ? colors.accent : 'transparent' }}>
            <Ionicons name={icon} size={20} color={colors.ink} />
          </View>
        )}
      </View>
      <View style={{ flex: 1, justifyContent: 'center' }}>
        <P bold style={{ fontSize: 16 }}>{title}</P>
        {!!detail && <P small muted>{detail}</P>}
      </View>
      {share && (
        <Pressable onPress={share} accessibilityRole="button" accessibilityLabel={tx('Pochlubit se přátelům')} hitSlop={6}
          style={{ alignSelf: 'center', padding: 6 }}>
          <Ionicons name="share-social" size={22} color={colors.ink} />
        </Pressable>
      )}
    </Pressable>
  );
}
