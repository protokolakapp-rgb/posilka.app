import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { thousandsL, tn, tx, u } from '@/lib/i18n';
import { fmtNum } from '@/lib/format';
import { QUEST_BONUS, QUEST_XP, questDef, type Quest, type RecapWeek } from '@/lib/quests';
import { box, colors, fonts } from '@/theme';
import { HomeRow } from './HomeRow';
import { H2, P, Row } from './ui';
import { play } from '@/lib/sound';

/** Úkol splněný před chvílí (do 15 minut) se na přehledu zvýrazní */
const FRESH_MS = 15 * 60 * 1000;

const questSounded = new Set<string>();

function QuestRow({ q, now }: { q: Quest; now: number }) {
  const d = questDef(q.key);
  const done = !!q.completed_at;
  const fresh = done && now - Date.parse(q.completed_at!) < FRESH_MS;
  // čerstvě splněný úkol: krátká fanfára, jednou za spuštění aplikace
  useEffect(() => { if (fresh && !questSounded.has(q.id)) { questSounded.add(q.id); play('fanfare'); } }, [fresh, q.id]);
  const ratio = Math.min(1, q.progress / q.target);
  const amount = d.amount ?? ((v: number) => String(v));
  const num = d.num ?? ((v: number) => String(v));
  return (
    <Pressable onPress={() => router.push(d.route as never)} accessibilityRole="button"
      accessibilityLabel={`${d.title}, ${done ? tx('splněno') : `${amount(q.progress)} / ${amount(q.target)}`}`}
      style={({ pressed }) => [{ paddingVertical: 12, paddingHorizontal: 14, borderTopWidth: 1, borderColor: colors.lineSoft },
        fresh && { backgroundColor: colors.accentSoft }, pressed && { backgroundColor: colors.surface2 }]}>
      <Row style={{ gap: 10 }}>
        <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center',
          backgroundColor: done ? colors.accent : colors.surface2 }}>
          <Ionicons name={done ? 'checkmark' : `${d.icon}-outline` as never} size={19} color={colors.ink} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: fonts.bodySemi, fontSize: 15, color: done && !fresh ? colors.muted : colors.ink, textDecorationLine: done && !fresh ? 'line-through' : 'none' }}>
            {d.title}{q.key === 'w_workouts' ? ` (${q.target})` : ''}
          </Text>
          {fresh && <Text style={{ fontFamily: fonts.bodySemi, fontSize: 11, letterSpacing: 0.9, textTransform: 'uppercase', color: colors.accentInk, marginTop: 1 }}>{tx('Splněno! 🎉')}</Text>}
          {!done && q.target > 1 && (
            <View style={{ marginTop: 7, height: 5, borderRadius: 3, overflow: 'hidden', backgroundColor: colors.surface2 }}>
              <View style={{ width: `${ratio * 100}%`, height: 5, borderRadius: 3, backgroundColor: colors.ink }} />
            </View>
          )}
        </View>
        <Text style={{ fontFamily: fonts.displayBold, fontSize: 16, color: done ? colors.accentInk : colors.ink }}>
          {done ? `+${QUEST_XP[q.period]} XP` : q.target > 1 ? `${num(Math.min(q.progress, q.target))} / ${amount(q.target)}` : `+${QUEST_XP[q.period]} XP`}
        </Text>
      </Row>
    </Pressable>
  );
}

function Group({ title, list, period, now }: { title: string; list: Quest[]; period: 'day' | 'week'; now: number }) {
  const [open, setOpen] = useState(false);
  if (!list.length) return null;
  const done = list.filter(q => q.completed_at).length;
  const all = done === list.length;
  // splněné úkoly (kromě čerstvě splněných) se sbalí do jednoho řádku – ať je Přehled kratší
  const hidden = list.filter(q => q.completed_at && now - Date.parse(q.completed_at) >= FRESH_MS);
  const shown = open ? list : list.filter(q => !hidden.includes(q));
  return (
    <View style={{ ...box, overflow: 'hidden', marginBottom: 10 }}>
      <Row style={{ paddingHorizontal: 14, paddingTop: 12, paddingBottom: 10 }}>
        <Text style={{ fontFamily: fonts.bodySemi, fontSize: 11, letterSpacing: 0.9, textTransform: 'uppercase', color: colors.muted }}>{title}</Text>
        <Text style={{ fontFamily: fonts.bodySemi, fontSize: 12, color: all ? colors.accentInk : colors.muted }}>
          {all ? tx('Bonus +{n} XP ✓', { n: QUEST_BONUS[period] }) : tx('{done} / {all} · bonus +{n} XP', { done, all: list.length, n: QUEST_BONUS[period] })}
        </Text>
      </Row>
      {shown.map(q => <QuestRow key={q.id} q={q} now={now} />)}
      {hidden.length > 0 && (
        <Pressable onPress={() => setOpen(v => !v)} accessibilityRole="button" accessibilityState={{ expanded: open }}
          style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, paddingHorizontal: 14, borderTopWidth: 1, borderColor: colors.lineSoft },
            pressed && { backgroundColor: colors.surface2 }]}>
          <Ionicons name="checkmark-done" size={18} color={colors.muted} />
          <P small muted style={{ flex: 1 }}>{open ? tx('Skrýt splněné') : tn(hidden.length, '{n} splněný úkol|{n} splněné úkoly|{n} splněných úkolů')}</P>
          <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={colors.muted} />
        </Pressable>
      )}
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

const tonsText = (kg: number) => (kg >= 1000 ? `${fmtNum(kg / 1000)} ${u('t')}` : `${Math.round(kg)} ${u('kg')}`);

/** Čísla týdne (mřížka 3 × 2) a srovnání s týdnem předtím */
function RecapBody({ week }: { week: RecapWeek }) {
  const diff = week.workouts - week.workouts_prev;
  const cells: [string, string][] = [
    [String(week.workouts), tx('Tréninků')],
    [tonsText(week.tonnage), tx('Zvednuto')],
    [String(week.records), tx('Nových rekordů')],
    [String(week.food_days), tx('Dní s jídlem')],
    [`+${thousandsL(week.xp)}`, 'XP'],
    [`${week.quests_done}/${week.quests_total}`, tx('Úkolů')],
  ];
  return <>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 6 }}>
      {cells.map(([v, l]) => (
        <View key={l} style={{ width: '33.3%', paddingVertical: 6 }}>
          <Text style={{ fontFamily: fonts.display, fontSize: 26, color: colors.ink }}>{v}</Text>
          <Text style={{ fontFamily: fonts.bodySemi, fontSize: 11, letterSpacing: 0.9, textTransform: 'uppercase', color: colors.muted }}>{l}</Text>
        </View>
      ))}
    </View>
    <P small style={{ marginTop: 4 }}>
      {diff > 0 ? tn(diff, 'O {n} trénink víc než týden předtím. Pěkně! 💪|O {n} tréninky víc než týden předtím. Pěkně! 💪|O {n} tréninků víc než týden předtím. Pěkně! 💪')
        : diff < 0 ? tn(-diff, 'O {n} trénink míň než týden předtím – nevadí, nový týden je nová šance.|O {n} tréninky míň než týden předtím – nevadí, nový týden je nová šance.|O {n} tréninků míň než týden předtím – nevadí, nový týden je nová šance.')
        : week.workouts > 0 ? tx('Stejně tréninků jako týden předtím – držíš tempo.') : tx('Tento týden bez tréninku. Začni třeba krátkým – počítá se každý.')}
    </P>
  </>;
}

/** Shrnutí týdne na Přehledu (v neděli tento týden, v pondělí a úterý ten minulý): jeden řádek, klepnutím celá čísla */
export function RecapRow({ week, title }: { week: RecapWeek; title: string }) {
  const [open, setOpen] = useState(false);
  const sub = [tn(week.workouts, '{n} trénink|{n} tréninky|{n} tréninků'), week.tonnage > 0 ? tonsText(week.tonnage) : null, `+${thousandsL(week.xp)} XP`]
    .filter(Boolean).join(' · ');
  return (
    <HomeRow icon="stats-chart" title={title} sub={sub} expanded={open} onPress={() => setOpen(o => !o)} testID="recap">
      <RecapBody week={week} />
    </HomeRow>
  );
}
