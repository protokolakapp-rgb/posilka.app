import { useState } from 'react';
import { Text, View } from 'react-native';
import Svg, { Line, Polyline, Rect } from 'react-native-svg';
import { colors, fonts } from '@/theme';
import { fmtNum, monthShort, parseDate } from '@/lib/format';
import { tx } from '@/lib/i18n';

const monthLabel = (iso: string) => monthShort(parseDate(iso).getMonth());

/**
 * Graf vývoje jedné hodnoty v čase (návrh C): černá lomená čára, čárkované pomocné linky,
 * poslední bod jako oranžový čtverec, pod grafem měsíce verzálkami.
 */
export function LineChart({ points, unit = 'kg' }: { points: { x: string; y: number }[]; unit?: string }) {
  const [width, setWidth] = useState(340);
  if (points.length < 2) {
    return <Text style={{ color: colors.muted, fontFamily: fonts.body, fontSize: 14 }}>{tx('Pro graf jsou potřeba aspoň 2 záznamy.')}</Text>;
  }
  const W = width, H = 130, T = 14, B = 4, L = 6, R = 12;
  const ys = points.map(p => p.y);
  let min = Math.min(...ys), max = Math.max(...ys);
  if (min === max) { min -= 1; max += 1; }
  const pad = (max - min) * 0.12;
  const lo = min - pad, hi = max + pad;
  const sx = (i: number) => L + (i * (W - L - R)) / (points.length - 1);
  const sy = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const pts = points.map((p, i) => `${sx(i).toFixed(1)},${sy(p.y).toFixed(1)}`).join(' ');
  const last = points[points.length - 1];
  // hodnoty na čárkovaných linkách (osa y): zaokrouhlené podle rozpětí
  const step = hi - lo;
  const round = (v: number) => (step >= 20 ? Math.round(v) : Math.round(v * 10) / 10);
  const grid = [1 / 3, 2 / 3].map(f => ({ y: T + f * (H - T - B), v: round(hi - f * step) }));

  // popisky měsíců: první, poslední a ty, kde se měsíc změní (nejvýš 4)
  const months: string[] = [];
  points.forEach(p => { const m = monthLabel(p.x); if (months[months.length - 1] !== m) months.push(m); });
  const shown = months.length <= 4 ? months : [months[0], months[Math.floor(months.length / 3)], months[Math.floor((2 * months.length) / 3)], months[months.length - 1]];

  return (
    <View onLayout={e => setWidth(Math.max(200, e.nativeEvent.layout.width))}
      accessible accessibilityLabel={tx('Graf vývoje od {p0} do {p1} {unit}', { p0: fmtNum(points[0].y), p1: fmtNum(last.y), unit: unit })}>
      <View>
      <Svg width={W} height={H}>
        <Line x1={0} y1={T + (H - T - B) / 3} x2={W} y2={T + (H - T - B) / 3} stroke={colors.ink} strokeOpacity={0.15} strokeDasharray="4 4" />
        <Line x1={0} y1={T + (2 * (H - T - B)) / 3} x2={W} y2={T + (2 * (H - T - B)) / 3} stroke={colors.ink} strokeOpacity={0.15} strokeDasharray="4 4" />
        <Line x1={0} y1={H - 1} x2={W} y2={H - 1} stroke={colors.ink} strokeWidth={2} />
        <Polyline points={pts} fill="none" stroke={colors.ink} strokeWidth={3} strokeLinejoin="miter" />
        <Rect x={sx(points.length - 1) - 7} y={sy(last.y) - 7} width={14} height={14} fill={colors.accent} stroke={colors.ink} strokeWidth={2} />
      </Svg>
      {grid.map(g => (
        <Text key={g.y} style={{ position: 'absolute', left: 0, top: g.y - 16, fontFamily: fonts.bodySemi, fontSize: 11, color: colors.muted }}>
          {fmtNum(g.v)} {unit}
        </Text>
      ))}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 }}>
        {shown.map((m, i) => (
          <Text key={`${m}-${i}`} style={{ fontFamily: fonts.bodySemi, fontSize: 12, letterSpacing: 0.9, color: colors.muted, textTransform: 'uppercase' }}>{m}</Text>
        ))}
      </View>
    </View>
  );
}
