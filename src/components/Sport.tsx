import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { P } from '@/components/ui';
import { fmtNum } from '@/lib/format';
import { tx } from '@/lib/i18n';
import { loadText, rpeLabel, SPORT_GROUPS, SPORTS, sportOf, workoutLoad } from '@/lib/sports';
import { colors, fonts, radius } from '@/theme';

/** Náročnost 1–10 jako řada čísel; pod ní slovně, co číslo znamená. `optional` = jde zrušit (u posilování). */
export function RpeChips({ value, onChange, optional }: { value: number | null; onChange: (v: number | null) => void; optional?: boolean }) {
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={{ fontFamily: fonts.bodySemi, fontSize: 12, letterSpacing: 0.9, color: colors.muted, textTransform: 'uppercase', marginBottom: 6 }}>
        {optional ? tx('Jak náročné to bylo? (nepovinné)') : tx('Jak náročné to bylo?')}
      </Text>
      <View style={{ flexDirection: 'row', gap: 4 }}>
        {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => {
          const on = value === n;
          return (
            <Pressable key={n} onPress={() => onChange(on && optional ? null : n)} accessibilityRole="button" accessibilityState={{ selected: on }}
              accessibilityLabel={tx('Náročnost {n} z 10 – {w}', { n, w: rpeLabel(n) })}
              style={{ flex: 1, height: 40, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', borderWidth: 1,
                borderColor: on ? colors.accent : colors.lineStrong, backgroundColor: on ? colors.accent : colors.surface }}>
              <Text style={{ fontFamily: fonts.display, fontSize: 18, color: on ? colors.onAccent : colors.ink }}>{n}</Text>
            </Pressable>
          );
        })}
      </View>
      <P small muted style={{ marginTop: 4 }}>{value ? `${value} – ${rpeLabel(value)}` : tx('1 = procházka, 5 = zapotíš se, 10 = víc už nešlo')}</P>
    </View>
  );
}

/**
 * Výběr sportu: po výběru (nebo když už nějaký je) jen zvolený + naposledy použité a „Všechny sporty“;
 * rozbalený po skupinách (bojové, vytrvalost, týmové, ostatní).
 */
export function SportPicker({ value, onChange, recent = [] }: { value: string | null; onChange: (key: string) => void; recent?: string[] }) {
  const [open, setOpen] = useState(!value);
  const chip = (key: string) => {
    const s = sportOf(key)!;
    const on = value === key;
    return (
      <Pressable key={key} onPress={() => { onChange(key); setOpen(false); }} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={s.label}
        style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 38, borderRadius: radius.pill,
          borderWidth: 1, borderColor: on ? colors.ink : colors.lineStrong, backgroundColor: on ? colors.ink : colors.surface }, pressed && !on && { backgroundColor: colors.surface2 }]}>
        <Ionicons name={s.icon} size={16} color={on ? colors.inverse : colors.ink} />
        <Text style={{ fontFamily: fonts.bodySemi, fontSize: 14, color: on ? colors.inverse : colors.ink }}>{s.label}</Text>
      </Pressable>
    );
  };
  const label = (t: string) => (
    <Text style={{ fontFamily: fonts.bodySemi, fontSize: 12, letterSpacing: 0.9, color: colors.muted, textTransform: 'uppercase', marginBottom: 4 }}>{t}</Text>
  );
  if (!open && value) {
    const keys = [...new Set([value, ...recent])].slice(0, 5);
    return (
      <View style={{ marginBottom: 14 }}>
        {label(tx('Sport'))}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {keys.map(chip)}
          <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={tx('Všechny sporty')}
            style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 38, borderRadius: radius.pill,
              borderWidth: 1, borderStyle: 'dashed', borderColor: colors.lineStrong }, pressed && { backgroundColor: colors.surface2 }]}>
            <Ionicons name="grid-outline" size={16} color={colors.ink} />
            <Text style={{ fontFamily: fonts.bodySemi, fontSize: 14, color: colors.ink }}>{tx('Všechny sporty')}</Text>
          </Pressable>
        </View>
      </View>
    );
  }
  return (
    <View style={{ marginBottom: 10 }}>
      {SPORT_GROUPS.map(g => (
        <View key={g.key} style={{ marginBottom: 8 }}>
          {label(g.label)}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{SPORTS.filter(s => s.group === g.key).map(s => chip(s.key))}</View>
        </View>
      ))}
    </View>
  );
}

/** Jeden řádek o sportovním tréninku: „Box · 60 min · těžké (8) · zátěž 480“ (+ vzdálenost) */
export function sportLine(w: { sport?: string | null; duration_min?: number | null; duration?: number | null; rpe?: number | null; distance_km?: number | null; distance?: number | null }) {
  const minutes = w.duration_min ?? w.duration ?? null;
  const dist = w.distance_km ?? w.distance ?? null;
  return [
    sportOf(w.sport)?.label,
    minutes ? `${minutes} min` : null,
    dist ? `${fmtNum(Number(dist))} km` : null,
    w.rpe ? `${rpeLabel(w.rpe)} (${w.rpe})` : null,
    loadText(workoutLoad({ duration_min: minutes, rpe: w.rpe })),
  ].filter(Boolean).join(' · ');
}

export const sportIcon = (key: string | null | undefined) => sportOf(key)?.icon ?? 'barbell';
