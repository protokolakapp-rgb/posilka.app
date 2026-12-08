import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { thousandsL, tn, tx, u } from '@/lib/i18n';
import { fmtNum } from '@/lib/format';
import { QUEST_BONUS, QUEST_XP, questDef, type Quest, type RecapWeek } from '@/lib/quests';
import { colors, fonts } from '@/theme';
import { H2, P, Row } from './ui';

/** Úkol splněný před chvílí (do 15 minut) se na přehledu zvýrazní */
const FRESH_MS = 15 * 60 * 1000;

function QuestRow({ q, now }: { q: Quest; now: number }) {
  const d = questDef(q.key);
  const done = !!q.completed_at;
  const fresh = done && now - Date.parse(q.completed_at!) < FRESH_MS;
  const ratio = Math.min(1, q.progress / q.target);
  const amount = d.amount ?? ((v: number) => String(v));
  const num = d.num ?? ((v: number) => String(v));
  return (
    <Pressable onPress={() => router.push(d.route as never)} accessibilityRole="button"
      accessibilityLabel={`${d.title}, ${done ? tx('splněno') : `${amount(q.progress)} / ${amount(q.target)}`}`}
      style={({ pressed }) => [{ paddingVertical: 10, borderBottomWidth: 1, borderColor: colors.lineSoft },
        fresh && { backgroundColor: colors.accent, paddingHorizontal: 8, marginHorizontal: -8 }, pressed && { backgroundColor: colors.surface2 }]}>
      <Row style={{ gap: 10 }}>
        <View style={{ width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.ink,
          backgroundColor: done ? colors.accent : 'transparent' }}>
          <Ionicons name={done ? 'checkmark' : d.icon} size={20} color={colors.ink} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: fonts.bodySemi, fontSize: 15, color: done && !fresh ? colors.muted : colors.ink, textDecorationLine: done && !fresh ? 'line-through' : 'none' }}>
            {d.title}{q.key === 'w_workouts' ? ` (${q.target})` : ''}
          </Text>
          {fresh && <Text style={{ fontFamily: fonts.displaySemi, fontSize: 13, letterSpacing: 1, textTransform: 'uppercase', color: colors.ink }}>{tx('Splněno! 🎉')}</Text>}
          {!done && q.target > 1 && (
            <View style={{ marginTop: 5, height: 5, backgroundColor: colors.lineSoft }}>
              <View style={{ width: `${ratio * 100}%`, height: 5, backgroundColor: colors.ink }} />
            </View>
          )}
        </View>
        <Text style={{ fontFamily: fonts.display, fontSize: 16, color: done && !fresh ? colors.accent : colors.ink }}>
          {done ? `+${QUEST_XP[q.period]} XP` : q.target > 1 ? `${num(Math.min(q.progress, q.target))} / ${amount(q.target)}` : `+${QUEST_XP[q.period]} XP`}
        </Text>
      </Row>
    </Pressable>
  );
}

function Group({ title, list, period, now }: { title: string; list: Quest[]; period: 'day' | 'week'; now: number }) {
  if (!list.length) return null;
  const done = list.filter(q => q.completed_at).length;
  const all = done === list.length;
  return (
    <View style={{ marginBottom: 6 }}>
      <Row style={{ marginTop: 10 }}>
        <Text style={{ fontFamily: fonts.displaySemi, fontSize: 13, letterSpacing: 1.5, textTransform: 'uppercase', color: colors.muted }}>{title}</Text>
        <Text style={{ fontFamily: fonts.displaySemi, fontSize: 13, letterSpacing: 1, color: all ? colors.accent : colors.muted }}>
          {all ? tx('Bonus +{n} XP ✓', { n: QUEST_BONUS[period] }) : tx('{done} / {all} · bonus +{n} XP', { done, all: list.length, n: QUEST_BONUS[period] })}
        </Text>
      </Row>
      {list.map(q => <QuestRow key={q.id} q={q} now={now} />)}
    </View>
  );
}

/** Úkoly na přehledu: dnes a tento týden */
export function QuestsCard({ quests, now }: { quests: Quest[]; now: number }) {
  if (!quests.length) return null;
  return (
    <View>
      <H2>{tx('Úkoly')}</H2>
      <Group title={tx('Dnes')} list={quests.filter(q => q.period === 'day')} period="day" now={now} />
      <Group title={tx('Tento týden')} list={quests.filter(q => q.period === 'week')} period="week" now={now} />
    </View>
  );
}

/** Shrnutí týdne: v neděli tento týden, v pondělí a úterý ten minulý */
export function RecapCard({ week, title }: { week: RecapWeek; title: string }) {
  const diff = week.workouts - week.workouts_prev;
  const cells: [string, string][] = [
    [String(week.workouts), tx('Tréninků')],
    [week.tonnage >= 1000 ? `${fmtNum(week.tonnage / 1000)} ${u('t')}` : `${Math.round(week.tonnage)} ${u('kg')}`, tx('Zvednuto')],
    [String(week.records), tx('Rekordů')],
    [String(week.food_days), tx('Dní s jídlem')],
    [`+${thousandsL(week.xp)}`, 'XP'],
    [`${week.quests_done}/${week.quests_total}`, tx('Úkolů')],
  ];
  return (
    <View style={{ borderWidth: 2, borderColor: colors.ink, padding: 14, marginTop: 14 }}>
      <Text style={{ fontFamily: fonts.display, fontSize: 22, textTransform: 'uppercase', color: colors.ink }}>{title}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 6 }}>
        {cells.map(([v, l]) => (
          <View key={l} style={{ width: '33.3%', paddingVertical: 6 }}>
            <Text style={{ fontFamily: fonts.display, fontSize: 26, color: colors.ink }}>{v}</Text>
            <Text style={{ fontFamily: fonts.displaySemi, fontSize: 12, letterSpacing: 1, textTransform: 'uppercase', color: colors.muted }}>{l}</Text>
          </View>
        ))}
      </View>
      <P small style={{ marginTop: 4 }}>
        {diff > 0 ? tn(diff, 'O {n} trénink víc než týden předtím. Pěkně! 💪|O {n} tréninky víc než týden předtím. Pěkně! 💪|O {n} tréninků víc než týden předtím. Pěkně! 💪')
          : diff < 0 ? tn(-diff, 'O {n} trénink míň než týden předtím – nevadí, nový týden je nová šance.|O {n} tréninky míň než týden předtím – nevadí, nový týden je nová šance.|O {n} tréninků míň než týden předtím – nevadí, nový týden je nová šance.')
          : week.workouts > 0 ? tx('Stejně tréninků jako týden předtím – držíš tempo.') : tx('Tento týden bez tréninku. Začni třeba krátkým – počítá se každý.')}
      </P>
    </View>
  );
}
