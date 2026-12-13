import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { P } from '@/components/ui';
import { useLoad } from '@/lib/data';
import { fmtNum } from '@/lib/format';
import { tx } from '@/lib/i18n';
import { getLocal, setLocal } from '@/lib/local';
import { useModules } from '@/lib/modules';
import { BELT_ARTS, beltHex, beltText, combatText, loadText, myBelts, personBelts, rpeLabel, SPORT_GROUPS, SPORTS, sportOf, workoutLoad, type Belt } from '@/lib/sports';
import type { Combat } from '@/lib/types';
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
export function sportLine(w: { sport?: string | null; duration_min?: number | null; duration?: number | null; rpe?: number | null; distance_km?: number | null; distance?: number | null; combat?: Combat | null }) {
  const minutes = w.duration_min ?? w.duration ?? null;
  const dist = w.distance_km ?? w.distance ?? null;
  return [
    sportOf(w.sport)?.label,
    minutes ? `${minutes} min` : null,
    dist ? `${fmtNum(Number(dist))} km` : null,
    combatText(w.combat),
    w.rpe ? `${rpeLabel(w.rpe)} (${w.rpe})` : null,
    loadText(workoutLoad({ duration_min: minutes, rpe: w.rpe })),
  ].filter(Boolean).join(' · ');
}

export const sportIcon = (key: string | null | undefined) => sportOf(key)?.icon ?? 'barbell';

/** Pásek jako obdélník v barvě pásku s proužky (BJJ) / černým koncem */
export function BeltSwatch({ b, width = 44 }: { b: Belt; width?: number }) {
  const kind = BELT_ARTS.find(a => a.art === b.art)!;
  const stripes = kind.degree === 'stripes' ? b.degree : 0;
  return (
    <View style={{ width, height: 14, borderRadius: 3, backgroundColor: beltHex(b.belt), borderWidth: 1, borderColor: colors.lineStrong, flexDirection: 'row', justifyContent: 'flex-end', overflow: 'hidden' }}>
      <View style={{ width: width * 0.32, backgroundColor: b.belt === 'black' ? beltHex('red') : beltHex('black'), flexDirection: 'row', gap: 2, paddingHorizontal: 2, alignItems: 'center' }}>
        {Array.from({ length: stripes }, (_, i) => <View key={i} style={{ width: 2, height: 10, backgroundColor: beltHex('white') }} />)}
      </View>
    </View>
  );
}

/** Pásky na profilu (svém i cizím) – jen se zapnutým modulem Sporty; cizí podle soukromí tréninků */
export function PersonBelts({ id }: { id: string }) {
  const { on } = useModules();
  const { data } = useLoad(() => (on.sports ? personBelts(id) : Promise.resolve([] as Belt[])), [id, on.sports]);
  if (!data?.length) return null;
  return (
    <View style={{ marginTop: 8, gap: 6 }}>
      {data.map(b => (
        <View key={b.art} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }} accessibilityLabel={`${sportOf(BELT_ARTS.find(a => a.art === b.art)!.sport)!.label}: ${beltText(b)}`}>
          <BeltSwatch b={b} />
          <P small><Text style={{ fontFamily: fonts.bodySemi, color: colors.ink }}>{sportOf(BELT_ARTS.find(a => a.art === b.art)!.sport)!.label}</Text>{` · ${beltText(b)}`}</P>
        </View>
      ))}
    </View>
  );
}

/**
 * Tréninky: po bojovém tréninku v umění s pásky (BJJ, judo, karate, taekwondo), když ještě pásek nemáš → „Přidej si pásek“.
 * Zavřít ✕ = už nenabízet pro tohle umění.
 */
export function BeltPrompt({ lastSport }: { lastSport: string | null }) {
  const { on } = useModules();
  const art = BELT_ARTS.find(a => a.sport === lastSport)?.art ?? null;
  const { data, reload } = useLoad(async () => {
    if (!on.sports || !art) return null;
    const [belts, dismissed] = await Promise.all([myBelts(), getLocal(`beltPrompt:${art}`)]);
    return dismissed || belts.some(b => b.art === art) ? null : art;
  }, [on.sports, art]);
  if (!data) return null;
  const label = sportOf(lastSport)!.label;
  return (
    <View style={{ borderWidth: 1, borderColor: colors.accentLine, backgroundColor: colors.accentSoft, borderRadius: radius.md, padding: 12, marginBottom: 12, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <BeltSwatch b={{ art: data, belt: 'blue', degree: 0, since: null }} width={36} />
      <Pressable style={{ flex: 1 }} onPress={() => router.push({ pathname: '/belts', params: { art: data } })} accessibilityRole="button">
        <P bold>{tx('{s}: jaký máš pásek?', { s: label })}</P>
        <P small muted>{tx('Přidej si ho na profil – uvidí ho přátelé (podle soukromí tréninků).')}</P>
      </Pressable>
      <Pressable onPress={async () => { await setLocal(`beltPrompt:${data}`, '1'); reload(); }} accessibilityRole="button" accessibilityLabel={tx('Už nenabízet')} hitSlop={8}>
        <Ionicons name="close" size={20} color={colors.muted} />
      </Pressable>
    </View>
  );
}
