import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { Bar } from '@/components/Gamification';
import { GroupIconBox } from '@/components/Groups';
import { Button, Empty, ErrorBox, Loading, P } from '@/components/ui';
import { daysLeft, leftText } from '@/lib/challenges';
import { gcMetric, gcProgress, gcValue } from '@/lib/competitions';
import { useLoad } from '@/lib/data';
import { dayOffset, fmtShort } from '@/lib/format';
import type { Group } from '@/lib/groups';
import { tx } from '@/lib/i18n';
import { teamList, type TeamChallenge } from '@/lib/teams';
import { colors, fonts } from '@/theme';

/** Stav výzvy jedním řádkem */
export function teamStatus(t: TeamChallenge) {
  const left = daysLeft(t.ends_on, dayOffset(0));
  if (t.status === 'pending') return t.admin_b ? tx('vyzývají vás – klepni a rozhodni') : tx('čeká na přijetí druhou skupinou');
  if (t.status === 'declined') return tx('druhá skupina výzvu odmítla');
  if (t.starts_on > dayOffset(0)) return tx('začíná {d}', { d: fmtShort(t.starts_on) });
  if (left > 0) return leftText(left);
  if (t.kind === 'goal') return t.completed_at ? tx('skončila · cíl splněn 🎉') : tx('skončila · cíl nesplněn');
  const a = t.a.avg ?? 0, b = t.b?.avg ?? 0;
  return a === b ? tx('skončila · remíza') : tx('skončila · vyhrála skupina {name} 🏆', { name: a > b ? t.a.name : t.b!.name });
}

/** Odměna: +50 XP a odznak Týmový hráč (20261210150000_team_rewards.sql) */
export function TeamReward() {
  return (
    <View style={{ flexDirection: 'row', gap: 6, alignItems: 'flex-start', marginTop: 8 }}>
      <Ionicons name="ribbon-outline" size={16} color={colors.muted} />
      <P small muted style={{ flex: 1 }}>{tx('Splněný cíl nebo výhra dá každému, kdo přispěl, +50 XP a postup k odznaku Týmový hráč. Platí pro výzvy aspoň na 7 dní, kde přispěli aspoň 2 lidé.')}</P>
    </View>
  );
}

/** Karta týmové výzvy ve skupině */
export function TeamCard({ t }: { t: TeamChallenge }) {
  const m = gcMetric(t.metric);
  const active = t.status === 'active';
  const aLead = (t.a.avg ?? 0) > (t.b?.avg ?? 0);
  const bLead = (t.b?.avg ?? 0) > (t.a.avg ?? 0);
  return (
    <Pressable onPress={() => router.push({ pathname: '/team/[id]', params: { id: t.id } })} accessibilityRole="button" accessibilityLabel={t.title}
      style={({ pressed }) => [{ borderWidth: 2, borderColor: colors.ink, padding: 12, marginBottom: 10, gap: 4,
        backgroundColor: t.status === 'pending' && t.admin_b ? colors.accent : 'transparent' }, pressed && { opacity: 0.85 }]}>
      <Text style={{ fontFamily: fonts.displaySemi, fontSize: 13, letterSpacing: 1.5, textTransform: 'uppercase', color: colors.muted }}>
        {t.kind === 'goal' ? tx('Společný cíl') : tx('Skupina proti skupině')} · {fmtShort(t.starts_on)} – {fmtShort(t.ends_on)}
      </Text>
      <Text style={{ fontFamily: fonts.display, fontSize: 22, lineHeight: 24, textTransform: 'uppercase', color: colors.ink }}>{t.title}</Text>
      {t.kind === 'goal' && active && t.target != null && <>
        <P small>{gcProgress(t.metric, t.a.total ?? 0, t.target)} · {m.label.toLowerCase()}</P>
        <Bar ratio={(t.a.total ?? 0) / t.target} />
      </>}
      {t.kind === 'battle' && t.b && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 }}>
          <Text style={{ flex: 1, fontFamily: fonts.bodySemi, fontSize: 15, color: colors.ink }} numberOfLines={1}>{t.a.name}</Text>
          {active && <Text style={{ fontFamily: fonts.display, fontSize: 22, color: colors.ink }}>
            <Text style={{ color: aLead ? colors.accent : colors.ink }}>{gcValue(t.metric, t.a.avg ?? 0)}</Text>
            {' : '}
            <Text style={{ color: bLead ? colors.accent : colors.ink }}>{gcValue(t.metric, t.b.avg ?? 0)}</Text>
          </Text>}
          {!active && <Text style={{ fontFamily: fonts.display, fontSize: 18, color: colors.ink }}>vs</Text>}
          <Text style={{ flex: 1, fontFamily: fonts.bodySemi, fontSize: 15, color: colors.ink, textAlign: 'right' }} numberOfLines={1}>{t.b.name}</Text>
        </View>
      )}
      <P small muted={!(t.status === 'pending' && t.admin_b)} bold={t.status === 'pending' && t.admin_b}>{teamStatus(t)}</P>
    </Pressable>
  );
}

/** Skupina → Výzvy: seznam týmových výzev, správce zakládá */
export function GroupTeams({ g }: { g: Group }) {
  const { data, error, reload } = useLoad(() => teamList(g.id), [g.id]);
  const admin = g.role === 'owner' || g.role === 'admin';
  return (
    <View>
      {admin && <Button kind="primary" small title={tx('+ Týmová výzva')} onPress={() => router.push({ pathname: '/team-new', params: { group: g.id } })}
        style={{ alignSelf: 'flex-start', marginBottom: 10 }} />}
      {error ? <ErrorBox error={error} onRetry={reload} /> : !data ? <Loading /> : data.length === 0 ? (
        <Empty>{admin ? tx('Zatím žádná týmová výzva. Dejte si společný cíl, nebo vyzvěte jinou skupinu.') : tx('Zatím žádná týmová výzva – založit ji může správce skupiny.')}</Empty>
      ) : data.map(t => <TeamCard key={t.id} t={t} />)}
      <View style={{ flexDirection: 'row', gap: 6, alignItems: 'flex-start', marginTop: 4 }}>
        <Ionicons name="information-circle-outline" size={16} color={colors.muted} />
        <P small muted style={{ flex: 1 }}>{tx('U souboje skupin rozhoduje průměr na člena – i menší skupina může vyhrát.')}</P>
      </View>
    </View>
  );
}

export function SideHead({ s, lead }: { s: { name: string; icon: Group['icon'] }; lead?: boolean }) {
  return (
    <View style={{ alignItems: 'center', gap: 4, flex: 1 }}>
      <GroupIconBox g={s} size={52} />
      <Text style={{ fontFamily: fonts.bodySemi, fontSize: 14, color: lead ? colors.accent : colors.ink, textAlign: 'center' }} numberOfLines={2}>{s.name}</Text>
    </View>
  );
}
