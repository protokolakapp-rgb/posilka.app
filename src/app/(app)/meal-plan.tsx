import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Button, Empty, ErrorBox, Flash, Kicker, Loading, P, Row, Screen } from '@/components/ui';
import { useAchievements } from '@/components/Badges';
import { useMe } from '@/lib/auth';
import { useLoad } from '@/lib/data';
import { useFlash } from '@/lib/flash';
import { dayName, dayOffset, fmtNum, fmtShort, parseDate } from '@/lib/format';
import { tx } from '@/lib/i18n';
import { deletePlanItem, eatPlanned, planRange, type PlanItem } from '@/lib/mealPlan';
import { getGoals, MEALS, sum, type Goals } from '@/lib/nutrition';
import { addDays, weekStart } from '@/lib/planLogic';
import { errorText } from '@/lib/supabase';
import { colors, fonts, radius } from '@/theme';

/** Jídelníček: týden po dnech, naplánovaná jídla po chodech, Doplň den, Snědeno → deník, nákupní seznam. */
export default function MealPlan() {
  const me = useMe();
  const achievements = useAchievements();
  const flash = useFlash();
  const params = useLocalSearchParams<{ day?: string }>();
  const today = dayOffset(0);
  const [day, setDay] = useState(params.day ?? today);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const ws = weekStart(day);
  const days = [0, 1, 2, 3, 4, 5, 6].map(i => addDays(ws, i));
  const { data, error, reload } = useLoad(async () => {
    const [items, goals] = await Promise.all([planRange(ws, addDays(ws, 6)), getGoals(me.id)]);
    return { items, goals };
  }, [me.id, ws]);

  async function act(key: string, fn: () => Promise<void>) {
    setBusy(key); setMsg(null);
    try { await fn(); reload(); } catch (e) { setMsg(errorText(e)); } finally { setBusy(null); }
  }

  if (error) return <Screen edges={['bottom']}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!data) return <Screen edges={['bottom']}><Loading /></Screen>;

  const items = data.items.filter(i => i.day === day);
  const total = sum(items);
  const g = data.goals;
  const canEat = day <= today;

  return (
    <Screen edges={['bottom']}>
      {/* týden */}
      <Row style={{ marginBottom: 10 }}>
        <RoundBtn icon="chevron-back" label={tx('Předchozí týden')} onPress={() => setDay(addDays(day, -7))} />
        <Pressable onPress={() => setDay(today)} style={{ flex: 1, alignItems: 'center' }} accessibilityRole="button" accessibilityLabel={tx('Tento týden')}>
          <Text style={{ fontFamily: fonts.displayBold, fontSize: 20, color: colors.ink }}>{`${fmtShort(ws)} – ${fmtShort(addDays(ws, 6))}`}</Text>
        </Pressable>
        <RoundBtn icon="chevron-forward" label={tx('Další týden')} onPress={() => setDay(addDays(day, 7))} />
      </Row>
      <View style={{ flexDirection: 'row', gap: 4, marginBottom: 14 }}>
        {days.map(d => {
          const on = d === day;
          const kcal = sum(data.items.filter(i => i.day === d)).kcal;
          return (
            <Pressable key={d} onPress={() => setDay(d)} accessibilityRole="button" accessibilityState={{ selected: on }}
              accessibilityLabel={`${dayName(d)} ${fmtShort(d)}${kcal ? `, ${Math.round(kcal)} kcal` : ''}`}
              style={{ flex: 1, alignItems: 'center', paddingVertical: 6, borderRadius: radius.sm, borderWidth: 1,
                borderColor: on ? colors.ink : d === today ? colors.accent : colors.line, backgroundColor: on ? colors.ink : colors.surface }}>
              <Text style={{ fontFamily: fonts.bodySemi, fontSize: 11, color: on ? colors.inverse : colors.muted, textTransform: 'uppercase' }}>{dayName(d)}</Text>
              <Text style={{ fontFamily: fonts.display, fontSize: 20, color: on ? colors.inverse : colors.ink }}>{parseDate(d).getDate()}</Text>
              <Text style={{ fontFamily: fonts.bodySemi, fontSize: 10, color: on ? colors.inverse : kcal ? colors.ink : colors.faint }}>{kcal ? fmtNum(Math.round(kcal)) : '–'}</Text>
            </Pressable>
          );
        })}
      </View>

      {/* souhrn dne */}
      <Kicker>{tx('Plán na {d}', { d: `${dayName(day)} ${fmtShort(day)}` })}</Kicker>
      <Text style={{ fontFamily: fonts.display, fontSize: 48, lineHeight: 50, color: colors.ink }}>
        {fmtNum(Math.round(total.kcal))}
        <Text style={{ fontSize: 20, color: colors.muted }}>{g?.kcal ? ` / ${fmtNum(g.kcal)}` : ''} {tx('KCAL')}</Text>
      </Text>
      <MacroLine total={total} g={g} />
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
        <Button kind="primary" title={tx('Doplň den')} style={{ flex: 1 }}
          onPress={() => router.push({ pathname: '/day-fill', params: { date: day, mode: 'plan' } })} />
        <Button title={tx('Nákupní seznam')} style={{ flex: 1 }} onPress={() => router.push('/shopping')} />
      </View>
      <Flash text={msg} kind="bad" />
      <Flash text={flash.msg?.text ?? null} kind={flash.msg?.kind} />

      {/* chody */}
      {MEALS.map(m => {
        const list = items.filter(i => i.meal === m.key);
        const open = list.filter(i => !i.done_entry);
        return (
          <View key={m.key} style={{ marginTop: 20 }}>
            <Row style={{ alignItems: 'flex-end', marginBottom: 4 }}>
              <Text style={{ fontFamily: fonts.displayBold, fontSize: 22, color: colors.ink }}>{m.label}</Text>
              <Text style={{ fontFamily: fonts.displayBold, fontSize: 16, color: colors.muted }}>{fmtNum(Math.round(sum(list).kcal))} kcal</Text>
            </Row>
            {list.map(it => (
              <PlanRow key={it.id} it={it} canEat={canEat} busy={busy === it.id}
                onEat={() => act(it.id, async () => { await eatPlanned(me.id, [it]); achievements.check(); })}
                onDelete={() => act(it.id, () => deletePlanItem(it.id))} />
            ))}
            {canEat && open.length > 1 && (
              <Button small title={tx('Snědeno vše ({n})', { n: open.length })} loading={busy === `eat-${m.key}`}
                onPress={() => act(`eat-${m.key}`, async () => { await eatPlanned(me.id, open); achievements.check(); })} style={{ marginVertical: 6 }} />
            )}
            <Pressable onPress={() => router.push({ pathname: '/plan-add', params: { day, meal: m.key } })}
              accessibilityRole="button" accessibilityLabel={tx('Naplánovat k jídlu {label}', { label: m.label })}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 10, borderTopWidth: 1, borderColor: colors.line }}>
              <Ionicons name="add" size={22} color={colors.ink} />
              <Text style={{ fontFamily: fonts.bodySemi, fontSize: 13, letterSpacing: 0.9, color: colors.ink, textTransform: 'uppercase' }}>{tx('Naplánovat')}</Text>
            </Pressable>
          </View>
        );
      })}
      {!items.length && <Empty>{tx('Na tenhle den zatím nic. Naplánuj jídla, nebo klepni na Doplň den a nech si poradit.')}</Empty>}
      <P small muted style={{ marginTop: 16 }}>{tx('Naplánované jídlo se do deníku nezapíše samo – až ho sníš, klepni na ✓ (tady nebo v Jídle).')}</P>
    </Screen>
  );
}

function RoundBtn({ icon, label, onPress }: { icon: 'chevron-back' | 'chevron-forward'; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
      style={{ width: 44, height: 44, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, borderRadius: 22, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={icon} size={20} color={colors.ink} />
    </Pressable>
  );
}

function MacroLine({ total, g }: { total: ReturnType<typeof sum>; g: Goals | null }) {
  const part = (label: string, v: number, goal: number | null | undefined) =>
    `${label} ${fmtNum(Math.round(v))}${goal ? ` / ${fmtNum(goal)}` : ''} g`;
  return (
    <P small style={{ marginTop: 4 }}>
      {[part(tx('B'), total.protein, g?.protein), part(tx('S'), total.carbs, g?.carbs), part(tx('T'), total.fat, g?.fat)].join(' · ')}
    </P>
  );
}

function PlanRow({ it, canEat, busy, onEat, onDelete }: { it: PlanItem; canEat: boolean; busy: boolean; onEat: () => void; onDelete: () => void }) {
  const done = !!it.done_entry;
  const amount = it.portions ? tx('{n}× porce', { n: fmtNum(it.portions) }) : `${fmtNum(it.grams)} g`;
  const macros = [it.protein != null && `B ${fmtNum(it.protein)}`, it.carbs != null && `S ${fmtNum(it.carbs)}`, it.fat != null && `T ${fmtNum(it.fat)}`].filter(Boolean).join(' · ');
  const icon = (name: 'checkmark' | 'trash-outline', label: string, onPress: () => void, color: string) => (
    <Pressable onPress={onPress} disabled={busy} accessibilityRole="button" accessibilityLabel={label} hitSlop={6}
      style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 20, backgroundColor: colors.surface2 }}>
      <Ionicons name={name} size={19} color={color} />
    </Pressable>
  );
  return (
    <Row style={{ paddingVertical: 8, borderTopWidth: 1, borderColor: colors.line, alignItems: 'center', opacity: done ? 0.6 : 1 }}>
      <View style={{ flex: 1 }}>
        <P bold style={{ fontSize: 15 }}>{it.name}</P>
        <P small muted>{[amount, macros, done ? tx('v deníku ✓') : null].filter(Boolean).join(' · ')}</P>
      </View>
      <Text style={{ fontFamily: fonts.display, fontSize: 22, color: colors.ink }}>{Math.round(it.kcal)}</Text>
      {!done && canEat && icon('checkmark', tx('Snědeno: {name}', { name: it.name }), onEat, colors.ok)}
      {!done && icon('trash-outline', tx('Smazat z plánu: {name}', { name: it.name }), onDelete, colors.muted)}
    </Row>
  );
}
