import { useState, type ReactNode } from 'react';
import {
  ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View,
  type StyleProp, type TextInputProps, type TextStyle, type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, fonts, radius, shadow } from '@/theme';
import { initials } from '@/lib/format';
import { errorText } from '@/lib/supabase';
import { tx } from '@/lib/i18n';
import { noTabSwipe } from '@/lib/swipeGuard';

// ---------- rozvržení ----------

export function Screen({ children, onRefresh, refreshing = false, edges = ['top'], footer }: {
  children: ReactNode;
  onRefresh?: () => void;
  refreshing?: boolean;
  edges?: ('top' | 'bottom')[];
  /** pevná patička pod obsahem (např. tlačítko Uložit), neposouvá se s obsahem */
  footer?: ReactNode;
}) {
  return (
    <SafeAreaView style={s.safe} edges={edges}>
      <ScrollView
        contentContainerStyle={s.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} colors={[colors.accent]} /> : undefined}
      >
        {children}
      </ScrollView>
      {footer ? <View style={s.footer}>{footer}</View> : null}
    </SafeAreaView>
  );
}

/** Velký nadpis obrazovky verzálkami */
export const H1 = ({ children }: { children: ReactNode }) => <Text style={s.h1}>{children}</Text>;
/** Nadpis sekce verzálkami */
export const H2 = ({ children }: { children: ReactNode }) => <Text style={s.h2}>{children}</Text>;
export const H3 = ({ children }: { children: ReactNode }) => <Text style={s.h3}>{children}</Text>;
/** Malý popisek verzálkami s prostrkáním (datum, „Maximální váha“…) */
export const Kicker = ({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) => (
  <Text style={[s.kicker, style]}>{children}</Text>
);
export const P = ({ children, muted, small, bold, style, numberOfLines }: {
  children: ReactNode; muted?: boolean; small?: boolean; bold?: boolean; style?: StyleProp<TextStyle>; numberOfLines?: number;
}) => (
  <Text style={[s.p, muted && s.muted, small && s.small, bold && s.bold, style]} numberOfLines={numberOfLines}>{children}</Text>
);

export const Row = ({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) => (
  <View style={[s.row, style]}>{children}</View>
);

/**
 * Položka seznamu: bílá karta se zaoblením a jemnou linkou.
 * `panel` = zvýrazněný oranžový blok (věci, které čekají na reakci).
 */
export function Card({ children, onPress, style, panel }: {
  children: ReactNode; onPress?: () => void; style?: StyleProp<ViewStyle>; panel?: boolean;
}) {
  const base = panel ? s.panel : s.item;
  if (onPress) {
    return (
      <Pressable onPress={onPress} style={({ pressed }) => [base, pressed && { backgroundColor: panel ? colors.accentSoftPress : colors.surface2 }, style]}>
        {children}
      </Pressable>
    );
  }
  return <View style={[base, style]}>{children}</View>;
}

/**
 * Skupina řádků v jedné bílé kartě (rekordy, makra, přepínače…).
 * Řádky uvnitř mají horní linku; ta první se schová pod okraj karty.
 */
export function ListCard({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[s.listCard, style]}><View style={{ marginTop: -1 }}>{children}</View></View>;
}

/** Konec seznamu – mezera pod poslední kartou */
export const ListEnd = () => <View style={{ height: 6 }} />;

/** Řada velkých čísel v jedné kartě, oddělená jemnými linkami */
export function Stats({ items }: { items: { value: ReactNode; label: string }[] }) {
  return (
    <View style={s.stats}>
      {items.map((it, i) => (
        <View key={it.label} style={[s.stat, i > 0 && s.statDivider]}>
          <Text style={s.statNum}>{it.value}</Text>
          <Text style={s.statLbl}>{it.label}</Text>
        </View>
      ))}
    </View>
  );
}

export const Empty = ({ children }: { children: ReactNode }) => <Text style={s.empty}>{children}</Text>;

export const Avatar = ({ name }: { name: string }) => (
  <View style={s.avatar}><Text style={s.avatarText}>{initials(name)}</Text></View>
);

export function Loading() {
  return <View style={{ padding: 32 }}><ActivityIndicator color={colors.accent} /></View>;
}

export function ErrorBox({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <View style={[s.flash, s.flashBad]}>
      <Text style={[s.flashText, { color: colors.bad }]}>{errorText(error)}</Text>
      {onRetry && <Button small title={tx('Zkusit znovu')} onPress={onRetry} style={{ marginTop: 8, alignSelf: 'flex-start' }} />}
    </View>
  );
}

export function Flash({ text, kind = 'ok' }: { text: string | null; kind?: 'ok' | 'warn' | 'bad' }) {
  if (!text) return null;
  const st = kind === 'ok' ? s.flashOk : kind === 'bad' ? s.flashBad : s.flashWarn;
  const color = kind === 'ok' ? colors.inverse : kind === 'bad' ? colors.bad : colors.ink;
  return <View style={[s.flash, st]}><Text style={[s.flashText, { color }]}>{text}</Text></View>;
}

// ---------- ovládací prvky ----------

type BtnKind = 'default' | 'primary' | 'ok' | 'bad';

/**
 * Tlačítko se zaoblením.
 * primary/ok = černé plné, default = bílé s jemným obrysem, bad = bílé s červeným textem.
 */
export function Button({ title, onPress, kind = 'default', small, block, disabled, loading, style }: {
  title: string; onPress: () => void; kind?: BtnKind; small?: boolean; block?: boolean;
  disabled?: boolean; loading?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const filled = kind === 'primary' || kind === 'ok';
  const fg = filled ? colors.inverse : kind === 'bad' ? colors.bad : colors.ink;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={({ pressed }) => [
        s.btn,
        filled ? s.btnFilled : kind === 'bad' ? s.btnBad : s.btnOutline,
        small && s.btnSmall, block && { alignSelf: 'stretch' },
        pressed && (filled ? { backgroundColor: colors.inkPress } : { backgroundColor: colors.surface2 }),
        disabled && { opacity: 0.45 }, style,
      ]}
    >
      {loading ? <ActivityIndicator color={fg} /> : <Text style={[s.btnText, { color: fg }, small && { fontSize: 14 }]} numberOfLines={2}>{title}</Text>}
    </Pressable>
  );
}

export const Buttons = ({ children }: { children: ReactNode }) => <View style={s.btns}>{children}</View>;

export function Field({ label, style, ...props }: TextInputProps & { label?: string; style?: StyleProp<ViewStyle> }) {
  const [focus, setFocus] = useState(false);
  return (
    <View style={[{ marginBottom: 14 }, style]}>
      {label ? <Text style={s.label}>{label}</Text> : null}
      <TextInput
        placeholderTextColor={colors.faint}
        selectionColor={colors.accent}
        cursorColor={colors.accent}
        accessibilityLabel={label}
        {...props}
        onFocus={e => { setFocus(true); props.onFocus?.(e); }}
        onBlur={e => { setFocus(false); props.onBlur?.(e); }}
        style={[s.input, focus && s.inputFocus, props.multiline && { minHeight: 96, textAlignVertical: 'top', paddingTop: 12 }]}
      />
    </View>
  );
}

/** Vodorovná řada volitelných „čipů“ (výběr dne, času, klienta…) */
export function Chips<T extends string | number>({ options, value, onChange, label }: {
  options: { value: T; label: string }[]; value: T | null; onChange: (v: T) => void; label?: string;
}) {
  return (
    <View style={{ marginBottom: 14 }}>
      {label ? <Text style={s.label}>{label}</Text> : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }} {...noTabSwipe}>
        {options.map(o => {
          const on = o.value === value;
          return (
            <Pressable key={String(o.value)} onPress={() => onChange(o.value)} style={({ pressed }) => [s.chip, pressed && !on && { backgroundColor: colors.surface2 }, on && s.chipOn]}
              accessibilityRole="button" accessibilityState={{ selected: on }}>
              <Text style={[s.chipText, on && s.chipTextOn]}>{o.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

/** Více volitelných čipů najednou (zaměření trenéra), zalomené do řádků */
export function MultiChips({ options, value, onChange, label, labels }: {
  options: string[]; value: string[]; onChange: (v: string[]) => void; label?: string;
  /** zobrazené texty k options (stejné pořadí); bez nich se ukáže hodnota */
  labels?: string[];
}) {
  return (
    <View style={{ marginBottom: 14 }}>
      {label ? <Text style={s.label}>{label}</Text> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {options.map((o, i) => {
          const on = value.includes(o);
          return (
            <Pressable key={o} onPress={() => onChange(on ? value.filter(x => x !== o) : [...value, o])}
              style={[s.chip, on && s.chipOn]} accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
              <Text style={[s.chipText, on && s.chipTextOn]}>{on ? '✓ ' : ''}{labels?.[i] ?? o}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Přepínač ano/ne jako řádek: popis vlevo, vypínač vpravo */
export function Toggle({ label, hint, value, onChange }: {
  label: string; hint?: string; value: boolean; onChange: (v: boolean) => void;
}) {
  return (
    <Pressable onPress={() => onChange(!value)} accessibilityRole="switch" accessibilityState={{ checked: value }} aria-checked={value}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, borderTopWidth: 1, borderColor: colors.line }}>
      <View style={{ flex: 1 }}>
        <Text style={[s.p, s.bold]}>{label}</Text>
        {hint ? <Text style={[s.p, s.small, s.muted]}>{hint}</Text> : null}
      </View>
      <View style={[s.switch, value && s.switchOn]}>
        <View style={[s.knob, value && s.knobOn]} />
      </View>
    </Pressable>
  );
}

/** Štítek (zaměření, online…) */
export const Tag = ({ children, strong }: { children: ReactNode; strong?: boolean }) => (
  <View style={{ borderRadius: radius.pill, backgroundColor: strong ? colors.accentSoft : colors.surface2, paddingHorizontal: 9, paddingVertical: 3 }}>
    <Text style={{ fontFamily: fonts.bodySemi, fontSize: 12, letterSpacing: 0.2, color: strong ? colors.accentInk : colors.ink }}>{children}</Text>
  </View>
);

/** Záložky s podtržením (cviky v pokroku, sekce detailu klienta) */
export function Tabs<T extends string>({ options, value, onChange }: {
  options: { value: T; label: string }[]; value: T | null; onChange: (v: T) => void;
}) {
  return (
    <View style={s.tabsWrap}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 22 }} {...noTabSwipe}>
        {options.map(o => {
          const on = o.value === value;
          return (
            <Pressable key={o.value} onPress={() => onChange(o.value)} style={[s.tab, on && s.tabOn]}
              accessibilityRole="tab" accessibilityState={{ selected: on }}>
              <Text style={[s.tabText, !on && { color: colors.muted }]}>{o.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

export function Badge({ kind, children }: { kind: 'proposed' | 'confirmed' | 'declined' | 'cancelled' | 'done' | 'pr'; children: ReactNode }) {
  const map = {
    proposed: [colors.accentSoft, colors.accentInk, colors.accentSoft],
    confirmed: [colors.ink, colors.inverse, colors.ink],
    declined: [colors.badSoft, colors.bad, colors.badSoft],
    cancelled: [colors.badSoft, colors.bad, colors.badSoft],
    done: [colors.surface2, colors.muted, colors.surface2],
    pr: [colors.accent, colors.ink, colors.accent],
  } as const;
  const [bg, fg, border] = map[kind];
  return (
    <View style={[s.badge, { backgroundColor: bg, borderColor: border }]}>
      <Text style={[s.badgeText, { color: fg }]}>{children}</Text>
    </View>
  );
}

const makeStyles = () => StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: 48, width: '100%', maxWidth: 720, alignSelf: 'center' },
  footer: { borderTopWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 14, ...shadow.bar },
  h1: { color: colors.ink, fontFamily: fonts.display, fontSize: 36, lineHeight: 38, letterSpacing: 0.2, textTransform: 'uppercase', marginTop: 6, marginBottom: 18 },
  h2: { color: colors.ink, fontFamily: fonts.displayBold, fontSize: 22, lineHeight: 26, letterSpacing: 0.1, marginTop: 28, marginBottom: 10 },
  h3: { color: colors.ink, fontFamily: fonts.bodySemi, fontSize: 16, lineHeight: 21 },
  kicker: { color: colors.muted, fontFamily: fonts.bodySemi, fontSize: 12, lineHeight: 16, letterSpacing: 1.1, textTransform: 'uppercase' },
  p: { color: colors.ink, fontFamily: fonts.body, fontSize: 16, lineHeight: 22 },
  muted: { color: colors.muted },
  small: { fontSize: 13.5, lineHeight: 19 },
  bold: { fontFamily: fonts.bodySemi },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  item: {
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md,
    paddingVertical: 14, paddingHorizontal: 16, marginBottom: 8, ...shadow.card,
  },
  listCard: {
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md,
    paddingHorizontal: 16, overflow: 'hidden', marginBottom: 8, ...shadow.card,
  },
  panel: {
    backgroundColor: colors.accentSoft, borderWidth: 1, borderColor: colors.accentLine, borderRadius: radius.lg,
    padding: 18, marginBottom: 12,
  },
  stats: {
    flexDirection: 'row', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: radius.lg,
    marginBottom: 10, ...shadow.card,
  },
  stat: { flex: 1, paddingVertical: 14, paddingHorizontal: 14 },
  statDivider: { borderLeftWidth: 1, borderColor: colors.line },
  statNum: { color: colors.ink, fontFamily: fonts.display, fontSize: 36, lineHeight: 40 },
  statLbl: { color: colors.muted, fontFamily: fonts.bodySemi, fontSize: 11, letterSpacing: 0.8, textTransform: 'uppercase', marginTop: 2 },
  empty: { color: colors.muted, fontFamily: fonts.body, fontSize: 15, lineHeight: 21, paddingVertical: 18, paddingHorizontal: 16, textAlign: 'center',
    borderWidth: 1, borderStyle: 'dashed', borderColor: colors.lineStrong, borderRadius: radius.md, marginBottom: 8 },
  avatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: colors.accentInk, fontFamily: fonts.displayBold, fontSize: 17 },
  btn: { minHeight: 48, paddingHorizontal: 20, borderRadius: radius.sm + 2, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  btnFilled: { backgroundColor: colors.ink, borderColor: colors.ink },
  btnOutline: { backgroundColor: colors.surface, borderColor: colors.lineStrong },
  btnBad: { backgroundColor: colors.surface, borderColor: colors.badLine },
  btnSmall: { minHeight: 38, paddingHorizontal: 14, borderRadius: radius.sm },
  btnText: { fontFamily: fonts.bodySemi, fontSize: 15.5, letterSpacing: 0.1, textAlign: 'center' },
  btns: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  label: { color: colors.muted, fontFamily: fonts.bodySemi, fontSize: 13, letterSpacing: 0.1, marginBottom: 6 },
  input: {
    minHeight: 50, paddingHorizontal: 14, paddingVertical: 11, borderWidth: 1, borderRadius: radius.sm + 2,
    borderColor: colors.lineStrong, backgroundColor: colors.surface, color: colors.ink, fontFamily: fonts.bodyMedium, fontSize: 16,
  },
  inputFocus: { borderColor: colors.ink, boxShadow: '0px 0px 0px 3px rgba(255,90,31,0.18)' },
  chip: { minHeight: 36, justifyContent: 'center', paddingHorizontal: 14, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: colors.surface },
  chipOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  chipText: { color: colors.ink, fontFamily: fonts.bodySemi, fontSize: 14 },
  chipTextOn: { color: colors.inverse },
  switch: { width: 46, height: 28, borderRadius: 14, backgroundColor: colors.lineStrong, padding: 3, justifyContent: 'center' },
  switchOn: { backgroundColor: colors.accent },
  knob: { width: 22, height: 22, borderRadius: 11, backgroundColor: colors.surface, boxShadow: '0px 1px 3px rgba(0,0,0,0.25)' },
  knobOn: { alignSelf: 'flex-end' },
  tabsWrap: { borderBottomWidth: 1, borderColor: colors.line, marginBottom: 16 },
  tab: { height: 44, justifyContent: 'center', borderBottomWidth: 2.5, borderColor: 'transparent', marginBottom: -1 },
  tabOn: { borderColor: colors.accent },
  tabText: { color: colors.ink, fontFamily: fonts.bodySemi, fontSize: 15 },
  badge: { paddingHorizontal: 8, paddingVertical: 2, borderWidth: 1, borderRadius: radius.pill },
  badgeText: { fontFamily: fonts.bodySemi, fontSize: 11.5, letterSpacing: 0.4, textTransform: 'uppercase' },
  flash: { paddingVertical: 12, paddingHorizontal: 14, marginBottom: 12, borderRadius: radius.md },
  flashText: { fontFamily: fonts.bodySemi, fontSize: 15, lineHeight: 20 },
  flashOk: { backgroundColor: colors.ink },
  flashWarn: { backgroundColor: colors.accentSoft, borderWidth: 1, borderColor: colors.accentLine },
  flashBad: { backgroundColor: colors.badSoft, borderWidth: 1, borderColor: colors.badLine },
});

/** Styly závisí na písmech (latinka × azbuka) – po změně jazyka se vytvoří znovu */
export let s = makeStyles();
export function rebuildStyles() { s = makeStyles(); }
