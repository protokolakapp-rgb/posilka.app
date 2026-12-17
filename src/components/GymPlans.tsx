import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { HomeRow } from '@/components/HomeRow';
import { Button, Flash, P } from '@/components/ui';
import { gymPlanCopy, gymPlansList, type GymPlan, type PlanExercise, type PlanLevel } from '@/lib/clubs';
import { useLoad } from '@/lib/data';
import { fmtNum } from '@/lib/format';
import { tn, tx } from '@/lib/i18n';
import { errorText } from '@/lib/supabase';
import { card, colors, fonts } from '@/theme';

export const PLAN_LEVELS: PlanLevel[] = ['beginner', 'intermediate', 'advanced'];
export const levelLabel = (l: PlanLevel) => l === 'beginner' ? tx('Začátečník') : l === 'intermediate' ? tx('Pokročilý') : tx('Zkušený');
export const exLine = (e: PlanExercise) => `${e.sets} × ${e.reps}${e.weight ? ` · ${fmtNum(e.weight)} kg` : ''}`;
const plansHref = (id: string) => ({ pathname: '/gym-plans/[id]' as const, params: { id } });

/** Detail posilovny: „Tréninkové plány“ (počet); tým bez plánů vidí, jak první zveřejnit */
export function PlansGymRow({ gymId }: { gymId: string }) {
  const { data } = useLoad(() => gymPlansList(gymId).catch(() => null), [gymId]);
  if (!data || (!data.list.length && !data.can_add)) return null;
  const n = data.list.length;
  return <HomeRow icon="clipboard" testID="plans-gym-row"
    title={n ? tx('Tréninkové plány') : tx('Zveřejni tréninkový plán')}
    sub={n ? [tn(n, '{n} plán|{n} plány|{n} plánů'), [...new Set(data.list.map(p => levelLabel(p.level)))].join(', ')].join(' · ')
      : tx('Lidé si ho jedním klepnutím uloží jako šablony tréninků.')}
    onPress={() => router.push(plansHref(gymId))} />;
}

/** Plán: název, úroveň, kolikrát týdně; rozbalí se dny s cviky a „Uložit do mých šablon“ */
export function PlanCard({ p, open, onToggle }: { p: GymPlan; open: boolean; onToggle: () => void }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; kind: 'ok' | 'bad' } | null>(null);
  async function copy() {
    setBusy(true); setMsg(null);
    try {
      const n = await gymPlanCopy(p.id);
      setMsg({ text: tn(n, 'Uloženo ✓ {n} šablona je v Tréninky → Šablony.|Uloženo ✓ {n} šablony jsou v Tréninky → Šablony.|Uloženo ✓ {n} šablon je v Tréninky → Šablony.'), kind: 'ok' });
    } catch (e) { setMsg({ text: errorText(e), kind: 'bad' }); } finally { setBusy(false); }
  }
  return (
    <View testID="plan-card" style={{ ...card, padding: 12, marginBottom: 8 }}>
      <Pressable onPress={onToggle} accessibilityRole="button" accessibilityState={{ expanded: open }} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="clipboard" size={18} color={colors.accentInk} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontFamily: fonts.displayBold, fontSize: 18, color: colors.ink }}>{p.title}</Text>
          <P small muted>{[levelLabel(p.level), tn(p.per_week, '{n}× týdně|{n}× týdně|{n}× týdně'), tn(p.days.length, '{n} trénink|{n} tréninky|{n} tréninků'),
            p.author?.name].filter(Boolean).join(' · ')}</P>
        </View>
        {p.can_edit && (
          <Pressable onPress={() => router.push({ pathname: '/gym-plan-edit', params: { gym: p.gym_id, id: p.id } })} hitSlop={6}
            accessibilityRole="button" accessibilityLabel={tx('Upravit plán {title}', { title: p.title })}
            style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="create-outline" size={20} color={colors.ink} />
          </Pressable>
        )}
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.muted} />
      </Pressable>
      {open && (
        <View style={{ marginTop: 10, gap: 10 }}>
          {p.description ? <P small>{p.description}</P> : null}
          {p.days.map((d, i) => (
            <View key={i} testID="plan-day">
              <P bold>{d.name}</P>
              {d.exercises.map((e, j) => (
                <View key={j} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8, paddingVertical: 2 }}>
                  <P small style={{ flex: 1 }}>{e.name}</P>
                  <P small muted>{exLine(e)}</P>
                </View>
              ))}
            </View>
          ))}
          {p.copies > 0 && <P small muted>{tn(p.copies, 'Uložil/a si ho {n} člověk|Uložili si ho {n} lidé|Uložilo si ho {n} lidí')}</P>}
          <Flash text={msg?.text ?? null} kind={msg?.kind} />
          {msg?.kind === 'ok'
            ? <Button title={tx('Otevřít Tréninky')} onPress={() => router.push('/workouts')} />
            : <Button kind="primary" title={tx('Uložit do mých šablon')} loading={busy} onPress={copy} />}
        </View>
      )}
    </View>
  );
}

/** Moje posilovna → Tréninky: odkaz na plány posilovny (spravuje je tým) */
export function PlansManageRow({ gymId }: { gymId: string }) {
  const { data } = useLoad(() => gymPlansList(gymId).catch(() => null), [gymId]);
  if (!data) return null;
  return <HomeRow icon="clipboard" testID="plans-manage-row" title={tx('Tréninkové plány pro lidi z posilovny')}
    sub={data.list.length ? tn(data.list.length, '{n} plán|{n} plány|{n} plánů') : tx('Zatím žádný. Zveřejni první – lidé si ho uloží jako šablony.')}
    onPress={() => router.push(plansHref(gymId))} />;
}
