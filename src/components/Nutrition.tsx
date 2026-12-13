import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useLoad } from '@/lib/data';
import { remaining } from '@/lib/foodFit';
import { eatPlanned, planRange, type PlanItem } from '@/lib/mealPlan';
import { useModules } from '@/lib/modules';
import { worthFilling } from '@/lib/planLogic';
import { DayFillLink, PlannedCard } from './MealPlan';
import { copyEntries, prevDay } from '@/lib/meals';
import { dayLabel, dayOffset, fmtNum, isoDate, parseDate } from '@/lib/format';
import { addWater, deleteEntry, deleteWater, getDay, getGoals, MEALS, sum, type FoodEntry, type Goals } from '@/lib/nutrition';
import { errorText } from '@/lib/supabase';
import type { Profile } from '@/lib/types';
import { colors, fonts, radius } from '@/theme';
import { useAchievements } from './Badges';
import { Button, Empty, ErrorBox, Flash, Kicker, ListCard, ListEnd, Loading, P, Row, s } from './ui';
import { getLang, thousandsL, tx, u } from '@/lib/i18n';

/** litry na setiny: 750 ml → „0,75“ */
const liters = (ml: number) => { const x = (Math.round(ml / 10) / 100).toString(); return getLang() === 'en' ? x : x.replace('.', ','); };
const thousands = (n: number) => thousandsL(n);

/** Přepínač dne: ‹ Dnes › (do budoucnosti nejde) */
export function DaySwitcher({ date, onChange }: { date: string; onChange: (d: string) => void }) {
  const shift = (n: number) => { const d = parseDate(date); d.setDate(d.getDate() + n); onChange(isoDate(d)); };
  const today = dayOffset(0);
  const btn = { width: 44, height: 44, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, borderRadius: 22, alignItems: 'center' as const, justifyContent: 'center' as const };
  return (
    <Row style={{ marginBottom: 14 }}>
      <Pressable onPress={() => shift(-1)} style={btn} accessibilityRole="button" accessibilityLabel={tx('Předchozí den')}>
        <Ionicons name="chevron-back" size={20} color={colors.ink} />
      </Pressable>
      <Pressable onPress={() => onChange(today)} style={{ flex: 1, alignItems: 'center' }} accessibilityRole="button" accessibilityLabel={tx('Dnes')}>
        <Text style={{ fontFamily: fonts.displayBold, fontSize: 22, color: colors.ink }}>{dayLabel(date)}</Text>
      </Pressable>
      <Pressable onPress={() => shift(1)} disabled={date >= today} style={[btn, date >= today && { opacity: 0.25 }]}
        accessibilityRole="button" accessibilityLabel={tx('Další den')}>
        <Ionicons name="chevron-forward" size={20} color={colors.ink} />
      </Pressable>
    </Row>
  );
}

/** Dílkový ukazatel jako v návrhu C: černé hotové dílky, oranžový rozpracovaný, prázdné obrysy */
function Segments({ value, goal }: { value: number; goal: number }) {
  const ratio = goal > 0 ? value / goal : 0;
  const full = Math.min(10, Math.floor(ratio * 10));
  return (
    <View style={{ flexDirection: 'row', gap: 3, marginTop: 8 }}>
      {Array.from({ length: 10 }, (_, i) => {
        const filled = i < full;
        const partial = i === full && ratio < 1 && ratio * 10 - full > 0.05;
        return <View key={i} style={{
          flex: 1, height: 12, borderRadius: 3,
          backgroundColor: ratio > 1 ? colors.bad : filled ? colors.ink : partial ? colors.accent : colors.surface2,
        }} />;
      })}
    </View>
  );
}

/** Řádek živiny: název, hodnota / cíl, tenká lišta */
function MacroRow({ label, value, goal, max, unit = 'g' }: { label: string; value: number; goal?: number | null; max?: boolean; unit?: string }) {
  const ratio = goal ? value / goal : 0;
  const over = !!goal && ratio > 1 && (max || ratio > 1.1);
  return (
    <View style={{ paddingVertical: 10, borderTopWidth: 1, borderColor: colors.line }}>
      <Row>
        <P bold style={{ fontSize: 15 }}>{label}</P>
        <Text style={{ fontFamily: fonts.display, fontSize: 20, color: over ? colors.bad : colors.ink }}>
          {fmtNum(value)}{goal ? <Text style={{ color: colors.muted, fontSize: 16 }}>{` / ${max ? tx('max ') : ''}${goal}`}</Text> : null} {u(unit)}
        </Text>
      </Row>
      {goal ? (
        <View style={{ height: 6, backgroundColor: colors.surface2, marginTop: 4 }}>
          <View style={{ height: 6, width: `${Math.min(100, ratio * 100)}%`, backgroundColor: over ? colors.bad : colors.ink }} />
        </View>
      ) : null}
    </View>
  );
}

/**
 * Jídelníček jednoho dne: souhrn, makra, voda, jídla po chodech.
 * `editable` = klient (přidává a maže); trenér jen čte.
 */
export function NutritionDay({ clientId, me, date, editable, onGoals, onBody }: {
  clientId: string; me: Profile; date: string; editable: boolean;
  /** tlačítko „Nastavit cíle“ (když ho tahle obrazovka smí ukázat) */
  onGoals?: () => void;
  /** tlačítko „Tělo a cíl“ (výška, váha, cíl → výpočet potřeby) */
  onBody?: () => void;
}) {
  const achievements = useAchievements();
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const { on } = useModules();
  // Jídelníček: naplánované na tenhle den (jen vlastní deník se zapnutým modulem)
  const withPlan = editable && on.mealplan && clientId === me.id;
  const { data, error, loading, reload } = useLoad(async () => {
    const [day, goals, prev, plan] = await Promise.all([getDay(clientId, date), getGoals(clientId),
      editable ? getDay(clientId, prevDay(date)).then(d => d.food).catch(() => []) : Promise.resolve([]),
      withPlan ? planRange(date, date).catch(() => [] as PlanItem[]) : Promise.resolve([] as PlanItem[])]);
    return { ...day, goals, prev, plan };
  }, [clientId, date, editable, withPlan]);

  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return loading ? <Loading /> : null;

  const g: Goals | null = data.goals;
  const total = sum(data.food);
  const water = data.water.reduce((a, w) => a + w.ml, 0);
  const left = g?.kcal ? g.kcal - total.kcal : null;

  async function act(key: string, fn: () => Promise<void>) {
    setBusy(key); setMsg(null);
    try { await fn(); reload(); achievements.check(); } catch (e) { setMsg(errorText(e)); } finally { setBusy(null); }
  }

  return (
    <View>
      <Flash text={msg} kind="bad" />

      {/* kalorie */}
      <Kicker style={left != null && left < 0 ? { color: colors.bad } : undefined}>
        {left == null ? tx('Kalorie') : left >= 0 ? tx('Zbývá {p0} kcal', { p0: thousands(left) }) : tx('Přes cíl o {p0} kcal', { p0: thousands(-left) })}
      </Kicker>
      <Text style={{ fontFamily: fonts.display, fontSize: 76, lineHeight: 78, color: colors.ink, letterSpacing: -1 }}>
        {thousands(total.kcal)}
        <Text style={{ fontSize: 26, color: colors.muted }}>{g?.kcal ? ` / ${thousands(g.kcal)}` : ''}{' '}{tx('KCAL')}</Text>
      </Text>
      {g?.kcal ? <Segments value={total.kcal} goal={g.kcal} /> : null}
      {!g && (
        <P small muted style={{ marginTop: 6 }}>
          {onGoals ? tx('Zatím není nastavený denní cíl.') : tx('Denní cíl ti nastaví trenér.')}
        </P>
      )}
      {(onGoals || onBody) && (
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
          {onGoals && <Button small title={g ? tx('Upravit cíle') : tx('Nastavit cíle')} onPress={onGoals} />}
          {onBody && <Button small title={tx('Tělo a cíl')} onPress={onBody} />}
        </View>
      )}

      {/* makra */}
      <ListCard style={{ marginTop: 16 }}>
        <MacroRow label={tx('Bílkoviny')} value={total.protein} goal={g?.protein} />
        <MacroRow label={tx('Sacharidy')} value={total.carbs} goal={g?.carbs} />
        <MacroRow label={tx('z toho cukry')} value={total.sugars} goal={g?.sugars_max} max />
        <MacroRow label={tx('Tuky')} value={total.fat} goal={g?.fat} />
        <MacroRow label={tx('Vláknina')} value={total.fiber} goal={g?.fiber} />
      </ListCard>
      {withPlan && date === dayOffset(0) && (() => {
        const rem = remaining(g, total);
        return rem && worthFilling(rem) ? <DayFillLink rem={rem} date={date} /> : null;
      })()}

      {/* voda */}
      <View style={{ marginTop: 8 }}>
        <Row style={{ alignItems: 'flex-end' }}>
          <View>
            <Kicker>{tx('Voda')}</Kicker>
            <Text style={{ fontFamily: fonts.display, fontSize: 40, lineHeight: 42, color: colors.ink }}>
              {liters(water)}<Text style={{ fontSize: 20, color: colors.muted }}>{g?.water_ml ? ` / ${liters(g.water_ml)}` : ''} {u('L')}</Text>
            </Text>
          </View>
          <Ionicons name="water" size={34} color={g?.water_ml && water >= g.water_ml ? colors.accent : colors.ink} />
        </Row>
        {g?.water_ml ? <Segments value={water} goal={g.water_ml} /> : null}
        {editable && (
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
            <Button kind="primary" title={tx('+ 250 ml')} loading={busy === 'w250'} onPress={() => act('w250', () => addWater(clientId, me.id, date, 250))} style={{ flex: 1 }} />
            <Button kind="primary" title={tx('+ 500 ml')} loading={busy === 'w500'} onPress={() => act('w500', () => addWater(clientId, me.id, date, 500))} style={{ flex: 1 }} />
            {data.water.length > 0 && (
              <Button title={tx('Zpět')} loading={busy === 'wundo'} onPress={() => act('wundo', () => deleteWater(data.water[data.water.length - 1].id))} />
            )}
          </View>
        )}
      </View>

      {/* jídla */}
      {MEALS.map(m => {
        const list = data.food.filter(e => e.meal === m.key);
        const kcal = sum(list).kcal;
        const planned = data.plan.filter(p => p.meal === m.key && !p.done_entry);
        return (
          <View key={m.key} style={{ marginTop: 22 }}>
            <Row style={{ alignItems: 'flex-end', marginBottom: 4 }}>
              <Text style={[s.h2, { marginTop: 0, marginBottom: 0, flexShrink: 1 }]}>{m.label}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                {/* uložit chod jako jídlo na příště: ikona v hlavičce chodu místo dalšího řádku pod ním */}
                {editable && list.length > 0 && (
                  <Pressable onPress={() => router.push({ pathname: '/meal/[id]', params: { id: 'new', from_date: date, from_meal: m.key } })}
                    accessibilityRole="button" accessibilityLabel={tx('Uložit {label} jako jídlo na příště', { label: m.label })} hitSlop={8}
                    style={({ pressed }) => [{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 18 }, pressed && { backgroundColor: colors.surface2 }]}>
                    <Ionicons name="bookmark-outline" size={20} color={colors.muted} />
                  </Pressable>
                )}
                <Text style={{ fontFamily: fonts.displayBold, fontSize: 18, color: colors.muted }}>{thousands(kcal)} {u('kcal')}</Text>
              </View>
            </Row>
            {list.map(e => <EntryRow key={e.id} e={e} editable={editable} busy={busy === e.id}
              onDelete={() => act(e.id, () => deleteEntry(e.id))} />)}
            {list.length === 0 && !editable && <Empty>{tx('Nic zapsáno.')}</Empty>}
            {planned.length > 0 && <PlannedCard items={planned} date={date} busy={busy === `plan-${m.key}`}
              onEat={() => act(`plan-${m.key}`, () => eatPlanned(me.id, planned))} />}
            {editable && list.length === 0 && !planned.length && (() => {
              const y = data.prev.filter(e => e.meal === m.key);
              if (!y.length) return null;
              return (
                <Pressable onPress={() => act(`copy-${m.key}`, () => copyEntries(me.id, date, m.key, y))} disabled={busy === `copy-${m.key}`}
                  accessibilityRole="button" accessibilityLabel={tx('Stejně jako den předtím: {items}', { items: y.map(e => e.name).join(', ') })}
                  style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, paddingHorizontal: 10,
                    borderWidth: 1, borderColor: colors.lineStrong, borderRadius: radius.sm, backgroundColor: colors.accent, marginBottom: 6 }, pressed && { opacity: 0.8 }]}>
                  <Ionicons name="copy" size={20} color={colors.ink} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: fonts.bodySemi, fontSize: 13, letterSpacing: 0.9, color: colors.ink, textTransform: 'uppercase' }}>
                      {busy === `copy-${m.key}` ? tx('Kopíruji…') : tx('Stejně jako den předtím')}
                    </Text>
                    <P small numberOfLines={1}>{`${y.map(e => e.name).join(', ')} · ${thousands(sum(y).kcal)} ${u('kcal')}`}</P>
                  </View>
                </Pressable>
              );
            })()}
            {editable && (
              <Pressable onPress={() => router.push({ pathname: '/food-add', params: { meal: m.key, date } })}
                accessibilityRole="button" accessibilityLabel={tx('Přidat k jídlu {label}', { label: m.label })}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 10, borderTopWidth: 1, borderColor: colors.line }}>
                <Ionicons name="add" size={22} color={colors.ink} />
                <Text style={{ fontFamily: fonts.bodySemi, fontSize: 13, letterSpacing: 0.9, color: colors.ink, textTransform: 'uppercase' }}>{tx('Přidat')}</Text>
              </Pressable>
            )}
            {!editable && list.length > 0 && <ListEnd />}
          </View>
        );
      })}
      <P small muted style={{ marginTop: 18 }}>{tx('Údaje o potravinách: Open Food Facts (ODbL) a vlastní záznamy.')}</P>
    </View>
  );
}

function EntryRow({ e, editable, busy, onDelete }: { e: FoodEntry; editable: boolean; busy: boolean; onDelete: () => void }) {
  const [armed, setArmed] = useState(false);
  const macros = [e.protein != null && `B ${fmtNum(e.protein)}`, e.carbs != null && `S ${fmtNum(e.carbs)}`, e.fat != null && `T ${fmtNum(e.fat)}`].filter(Boolean).join(' · ');
  return (
    <Row style={{ paddingVertical: 8, borderTopWidth: 1, borderColor: colors.line, alignItems: 'center' }}>
      <View style={{ flex: 1 }}>
        <P bold style={{ fontSize: 15 }}>{e.name}</P>
        <P small muted>{[`${fmtNum(e.grams)} g`, e.brand, macros].filter(Boolean).join(' · ')}</P>
      </View>
      <Text style={{ fontFamily: fonts.display, fontSize: 22, color: colors.ink }}>{Math.round(e.kcal)}</Text>
      {editable && (
        <Pressable onPress={() => (armed ? onDelete() : setArmed(true))} disabled={busy}
          accessibilityRole="button" accessibilityLabel={armed ? tx('Opravdu smazat {name}', { name: e.name }) : tx('Smazat {name}', { name: e.name })}
          style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 20, backgroundColor: armed ? colors.badSoft : colors.surface2 }}>
          <Ionicons name={armed ? 'trash' : 'close'} size={18} color={armed ? colors.bad : colors.muted} />
        </Pressable>
      )}
    </Row>
  );
}
