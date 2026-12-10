import { Pressable, Text, View } from 'react-native';
import { P } from '@/components/ui';
import { useLoad } from '@/lib/data';
import { dayName, fmtNum, isoDate, parseDate } from '@/lib/format';
import { tn, tx } from '@/lib/i18n';
import { weekFood, type Goals } from '@/lib/nutrition';
import { card, colors, fonts, radius } from '@/theme';

const shift = (iso: string, n: number) => { const d = parseDate(iso); d.setDate(d.getDate() + n); return isoDate(d); };
const H = 110;

/** Týden v Jídle: kalorie po dnech (7 dní do vybraného dne), čára cíle, průměr a dny v cíli. Klepnutím na den ho otevřeš. */
export function WeekFood({ clientId, date, goals, onPick }: { clientId: string; date: string; goals: Goals | null; onPick: (d: string) => void }) {
  const days = Array.from({ length: 7 }, (_, i) => shift(date, i - 6));
  const { data } = useLoad(() => weekFood(clientId, days[0], date), [clientId, date]);
  if (!data) return null;
  const goal = goals?.kcal ?? null;
  const vals = days.map(d => Math.round(data[d]?.kcal ?? 0));
  const logged = vals.filter(v => v > 0);
  if (!logged.length) return null;
  const max = Math.max(goal ? goal * 1.25 : 0, ...vals, 1);
  const avg = Math.round(logged.reduce((a, b) => a + b, 0) / logged.length);
  const inTarget = goal ? vals.filter(v => v > 0 && Math.abs(v - goal) <= goal * 0.1).length : null;
  const protAvg = goals?.protein ? Math.round(days.reduce((a, d) => a + (data[d]?.protein ?? 0), 0) / logged.length) : null;
  return (
    <View style={{ ...card, padding: 14, marginTop: 14 }}>
      <Text style={{ fontFamily: fonts.bodySemi, fontSize: 12, letterSpacing: 1.2, color: colors.muted, textTransform: 'uppercase' }}>{tx('Týden')}</Text>
      <View style={{ height: H + 40, flexDirection: 'row', alignItems: 'flex-end', gap: 6, marginTop: 4 }}>
        {goal ? <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 22 + (goal / max) * H, borderTopWidth: 1.5, borderStyle: 'dashed', borderColor: colors.ink, opacity: 0.5 }} /> : null}
        {days.map((d, i) => {
          const v = vals[i]; const ok = goal ? Math.abs(v - goal) <= goal * 0.1 : true; const sel = d === date;
          return (
            <Pressable key={d} onPress={() => onPick(d)} accessibilityRole="button" accessibilityLabel={`${dayName(d)}: ${fmtNum(v)} kcal`}
              style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: H + 40 }}>
              {v > 0 && <Text style={{ fontFamily: fonts.bodySemi, fontSize: 11, color: sel ? colors.ink : colors.muted, marginBottom: 3 }}>{fmtNum(v)}</Text>}
              <View style={{ width: '100%', height: v ? Math.max(4, (v / max) * H) : 3, borderRadius: radius.xs,
                backgroundColor: !v ? colors.line : ok ? colors.accent : goal && v > goal ? colors.ink : colors.accentLine }} />
              <Text style={{ marginTop: 4, fontFamily: sel ? fonts.bodySemi : fonts.body, fontSize: 12, color: sel ? colors.ink : colors.muted }}>{dayName(d)}</Text>
            </Pressable>
          );
        })}
      </View>
      <P small style={{ marginTop: 8 }}>
        {tx('Průměr {n} kcal za den', { n: fmtNum(avg) })}
        {inTarget !== null ? ` · ${tx('v cíli {k} ze 7', { k: inTarget })}` : ''}
        {protAvg !== null ? ` · ${tx('bílkoviny ⌀ {n} g', { n: protAvg })}` : ''}
      </P>
      <P small muted>{goal ? tx('Oranžově dny v cíli (±10 %), černě nad ním, světle pod ním. Čára = cíl {g} kcal.', { g: fmtNum(goal) })
        : tn(logged.length, 'Zapsáno {n} den ze 7.|Zapsány {n} dny ze 7.|Zapsáno {n} dní ze 7.')}</P>
    </View>
  );
}
