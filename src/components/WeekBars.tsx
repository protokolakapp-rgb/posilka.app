import { Text, View } from 'react-native';
import { fmtNum } from '@/lib/format';
import { colors, fonts } from '@/theme';

/**
 * Sloupce po týdnech (objem tréninku): poslední sloupec oranžově, nad ním hodnota, pod sloupci popisky
 * (u víc sloupců jen u každého druhého / třetího, aby se vešly). Hodnoty v kg se ukazují v tunách.
 */
export function WeekBars({ bars, label }: { bars: { label: string; value: number }[]; label: string }) {
  const max = Math.max(1, ...bars.map(b => b.value));
  const t = (kg: number) => fmtNum(Math.round(kg / 100) / 10);
  const H = 96;
  const every = bars.length <= 6 ? 1 : bars.length <= 8 ? 2 : 3;   // popisky jen u každého N-tého sloupce (od posledního)
  return (
    <View accessible accessibilityLabel={label} testID="week-bars">
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 4, height: H + 18 }}>
        {bars.map((b, i) => {
          const last = i === bars.length - 1;
          return (
            <View key={i} style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end' }}>
              {(last || b.value === max) && b.value > 0 && (
                <Text style={{ fontFamily: fonts.bodySemi, fontSize: 11, color: last ? colors.accentInk : colors.muted }}>{t(b.value)}</Text>
              )}
              <View style={{
                width: '100%', height: Math.max(b.value > 0 ? 3 : 1, (b.value / max) * H), borderRadius: 3,
                backgroundColor: last ? colors.accent : b.value > 0 ? colors.ink : colors.line,
              }} />
            </View>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row', gap: 4, marginTop: 4 }}>
        {bars.map((b, i) => (
          <View key={i} style={{ flex: 1, alignItems: 'center' }}>
            {(bars.length - 1 - i) % every === 0 && (
              <Text style={{ width: 52, flexShrink: 0, textAlign: 'center', fontFamily: fonts.bodySemi, fontSize: 10, color: colors.muted }}>{b.label}</Text>
            )}
          </View>
        ))}
      </View>
    </View>
  );
}
