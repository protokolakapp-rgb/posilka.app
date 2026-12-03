import { useState } from 'react';
import { Platform, Text, View } from 'react-native';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';
import { colors } from '@/theme';
import { fmtNum, fmtShort, plural } from '@/lib/format';

const font = Platform.OS === 'web' ? 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif' : undefined;

/** Jednoduchý čárový graf jedné řady (datum → hodnota) */
export function LineChart({ points, unit = 'kg' }: { points: { x: string; y: number }[]; unit?: string }) {
  const [width, setWidth] = useState(320);
  if (points.length < 2) {
    return <Text style={{ color: colors.muted, fontSize: 13 }}>Pro graf jsou potřeba aspoň 2 záznamy.</Text>;
  }
  const W = width, H = 170, L = 38, R = 14, T = 20, B = 26;
  const ys = points.map(p => p.y);
  let min = Math.min(...ys), max = Math.max(...ys);
  if (min === max) { min -= 1; max += 1; }
  const padY = (max - min) * 0.15;
  const lo = min - padY, hi = max + padY;
  const sx = (i: number) => L + (i * (W - L - R)) / (points.length - 1);
  const sy = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${sx(i).toFixed(1)},${sy(p.y).toFixed(1)}`).join(' ');
  const first = points[0], last = points[points.length - 1];
  const diff = last.y - first.y;

  return (
    <View onLayout={e => setWidth(Math.max(200, e.nativeEvent.layout.width))}>
      <Svg width={W} height={H} accessibilityLabel={`Vývoj od ${fmtNum(first.y)} do ${fmtNum(last.y)} ${unit}`}>
        <Line x1={L} y1={H - B} x2={W - R} y2={H - B} stroke={colors.line} strokeWidth={1} />
        <SvgText fontFamily={font} x={L - 6} y={sy(max) + 4} fill={colors.muted} fontSize={11} textAnchor="end">{fmtNum(max)}</SvgText>
        <SvgText fontFamily={font} x={L - 6} y={sy(min) + 4} fill={colors.muted} fontSize={11} textAnchor="end">{fmtNum(min)}</SvgText>
        <Path d={d} fill="none" stroke={colors.accent} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
        {points.map((p, i) => <Circle key={i} cx={sx(i)} cy={sy(p.y)} r={3.5} fill={colors.accent} />)}
        <SvgText fontFamily={font} x={sx(points.length - 1)} y={sy(last.y) - 9} fill={colors.text} fontSize={12} fontWeight="700" textAnchor="end">
          {`${fmtNum(last.y)} ${unit}`}
        </SvgText>
        <SvgText fontFamily={font} x={L} y={H - 8} fill={colors.muted} fontSize={11}>{fmtShort(first.x)}</SvgText>
        <SvgText fontFamily={font} x={W - R} y={H - 8} fill={colors.muted} fontSize={11} textAnchor="end">{fmtShort(last.x)}</SvgText>
      </Svg>
      <Text style={{ color: colors.text, fontSize: 13, marginTop: 6 }}>
        Změna: <Text style={{ fontWeight: '800' }}>{diff > 0 ? '+' : ''}{fmtNum(diff)} {unit}</Text>
        {` za ${points.length} ${plural(points.length, 'záznam', 'záznamy', 'záznamů')}`}
      </Text>
    </View>
  );
}
