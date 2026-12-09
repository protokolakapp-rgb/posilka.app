import type { ReactNode } from 'react';
import {
  ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View,
  type StyleProp, type TextInputProps, type TextStyle, type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, fonts } from '@/theme';
import { initials } from '@/lib/format';
import { errorText } from '@/lib/supabase';
import { tx } from '@/lib/i18n';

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
 * Položka seznamu. V návrhu C nejsou karty – položky odděluje černá linka.
 * `panel` = výrazný oranžový blok (věci, které čekají na reakci).
 */
export function Card({ children, onPress, style, panel }: {
  children: ReactNode; onPress?: () => void; style?: StyleProp<ViewStyle>; panel?: boolean;
}) {
  const base = panel ? s.panel : s.item;
  if (onPress) {
    return (
      <Pressable onPress={onPress} style={({ pressed }) => [base, pressed && { backgroundColor: panel ? '#FF7A45' : colors.surface2 }, style]}>
        {children}
      </Pressable>
    );
  }
  return <View style={[base, style]}>{children}</View>;
}

/** Konec seznamu – spodní linka pod poslední položkou */
export const ListEnd = () => <View style={{ height: 1, backgroundColor: colors.line, marginBottom: 10 }} />;

/** Řada velkých čísel oddělená linkami (tučná linka nahoře, tenká dole) */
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
 * Tlačítko: hranaté, úzké písmo verzálkami.
 * primary/ok = černé plné, default = černý obrys, bad = obrys s červeným textem.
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
        filled ? { backgroundColor: colors.ink, borderColor: colors.ink } : { backgroundColor: 'transparent', borderColor: colors.ink },
        small && s.btnSmall, block && { alignSelf: 'stretch' },
        (pressed || disabled) && { opacity: 0.6 }, style,
      ]}
    >
      {loading ? <ActivityIndicator color={fg} /> : <Text style={[s.btnText, { color: fg }, small && { fontSize: 15 }]}>{title}</Text>}
    </Pressable>
  );
}

export const Buttons = ({ children }: { children: ReactNode }) => <View style={s.btns}>{children}</View>;

export function Field({ label, style, ...props }: TextInputProps & { label?: string; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ marginBottom: 12 }, style]}>
      {label ? <Text style={s.label}>{label}</Text> : null}
      <TextInput
        placeholderTextColor="#8A8D91"
        selectionColor={colors.accent}
        accessibilityLabel={label}
        {...props}
        style={[s.input, props.multiline && { minHeight: 96, textAlignVertical: 'top' }]}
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
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {options.map(o => {
          const on = o.value === value;
          return (
            <Pressable key={String(o.value)} onPress={() => onChange(o.value)} style={[s.chip, on && s.chipOn]}
              accessibilityRole="button" accessibilityState={{ selected: on }}>
              <Text style={s.chipText}>{o.label}</Text>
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
              <Text style={s.chipText}>{on ? '✓ ' : ''}{labels?.[i] ?? o}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Přepínač ano/ne jako řádek: popis vlevo, čtverec se ✓ vpravo */
export function Toggle({ label, hint, value, onChange }: {
  label: string; hint?: string; value: boolean; onChange: (v: boolean) => void;
}) {
  return (
    <Pressable onPress={() => onChange(!value)} accessibilityRole="switch" accessibilityState={{ checked: value }}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderTopWidth: 1, borderColor: colors.line }}>
      <View style={{ flex: 1 }}>
        <Text style={[s.p, s.bold]}>{label}</Text>
        {hint ? <Text style={[s.p, s.small, s.muted]}>{hint}</Text> : null}
      </View>
      <View style={{ width: 30, height: 30, borderWidth: 2, borderColor: colors.ink, backgroundColor: value ? colors.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
        {value ? <Text style={{ fontFamily: fonts.display, fontSize: 18, color: colors.ink }}>✓</Text> : null}
      </View>
    </Pressable>
  );
}

/** Štítek (zaměření, online…) */
export const Tag = ({ children, strong }: { children: ReactNode; strong?: boolean }) => (
  <View style={{ borderWidth: 1.5, borderColor: colors.ink, backgroundColor: strong ? colors.accent : 'transparent', paddingHorizontal: 6, paddingVertical: 1 }}>
    <Text style={{ fontFamily: fonts.displayBold, fontSize: 13, letterSpacing: 0.5, color: colors.ink, textTransform: 'uppercase' }}>{children}</Text>
  </View>
);

/** Záložky s podtržením (cviky v pokroku, sekce detailu klienta) */
export function Tabs<T extends string>({ options, value, onChange }: {
  options: { value: T; label: string }[]; value: T | null; onChange: (v: T) => void;
}) {
  return (
    <View style={s.tabsWrap}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 20 }}>
        {options.map(o => {
          const on = o.value === value;
          return (
            <Pressable key={o.value} onPress={() => onChange(o.value)} style={[s.tab, on && s.tabOn]}
              accessibilityRole="tab" accessibilityState={{ selected: on }}>
              <Text style={[s.tabText, !on && { color: colors.muted, fontFamily: fonts.displayBold }]}>{o.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

export function Badge({ kind, children }: { kind: 'proposed' | 'confirmed' | 'declined' | 'cancelled' | 'done' | 'pr'; children: ReactNode }) {
  const map = {
    proposed: [colors.accent, colors.ink, colors.accent],
    confirmed: [colors.ink, colors.inverse, colors.ink],
    declined: ['transparent', colors.bad, colors.bad],
    cancelled: ['transparent', colors.bad, colors.bad],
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
  content: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 40, width: '100%', maxWidth: 720, alignSelf: 'center' },
  footer: { borderTopWidth: 3, borderColor: colors.line, backgroundColor: colors.bg, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 12 },
  h1: { color: colors.ink, fontFamily: fonts.display, fontSize: 42, lineHeight: 42, textTransform: 'uppercase', marginTop: 4, marginBottom: 16 },
  h2: { color: colors.ink, fontFamily: fonts.display, fontSize: 22, lineHeight: 26, textTransform: 'uppercase', marginTop: 24, marginBottom: 6 },
  h3: { color: colors.ink, fontFamily: fonts.bodySemi, fontSize: 16, lineHeight: 21 },
  kicker: { color: colors.muted, fontFamily: fonts.displayBold, fontSize: 15, letterSpacing: 1.8, textTransform: 'uppercase' },
  p: { color: colors.ink, fontFamily: fonts.body, fontSize: 16, lineHeight: 22 },
  muted: { color: colors.muted },
  small: { fontSize: 13, lineHeight: 18 },
  bold: { fontFamily: fonts.bodySemi },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  item: { borderTopWidth: 1, borderColor: colors.line, paddingVertical: 12 },
  panel: { backgroundColor: colors.accent, padding: 16, marginBottom: 12 },
  stats: { flexDirection: 'row', borderTopWidth: 3, borderBottomWidth: 1, borderColor: colors.line, marginBottom: 6 },
  stat: { flex: 1, paddingVertical: 10 },
  statDivider: { borderLeftWidth: 1, borderColor: colors.line, paddingLeft: 12 },
  statNum: { color: colors.ink, fontFamily: fonts.display, fontSize: 44, lineHeight: 46 },
  statLbl: { color: colors.ink, fontFamily: fonts.bodySemi, fontSize: 12, letterSpacing: 0.7, textTransform: 'uppercase' },
  empty: { color: colors.muted, fontFamily: fonts.body, fontSize: 15, paddingVertical: 16, borderTopWidth: 1, borderColor: colors.lineSoft },
  avatar: { width: 42, height: 42, backgroundColor: colors.accent, borderWidth: 2, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: colors.ink, fontFamily: fonts.display, fontSize: 18 },
  btn: { minHeight: 46, paddingHorizontal: 18, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  btnSmall: { minHeight: 38, paddingHorizontal: 12 },
  btnText: { fontFamily: fonts.displayBold, fontSize: 17, letterSpacing: 1, textTransform: 'uppercase' },
  btns: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  label: { color: colors.muted, fontFamily: fonts.displayBold, fontSize: 14, letterSpacing: 1.2, textTransform: 'uppercase', marginBottom: 4 },
  input: {
    minHeight: 48, paddingHorizontal: 12, paddingVertical: 10, borderWidth: 2,
    borderColor: colors.ink, backgroundColor: colors.surface, color: colors.ink, fontFamily: fonts.bodyMedium, fontSize: 16,
  },
  chip: { paddingHorizontal: 14, paddingVertical: 9, borderWidth: 2, borderColor: colors.ink, backgroundColor: 'transparent' },
  chipOn: { backgroundColor: colors.accent },
  chipText: { color: colors.ink, fontFamily: fonts.displayBold, fontSize: 16, letterSpacing: 0.6, textTransform: 'uppercase' },
  tabsWrap: { borderBottomWidth: 1, borderColor: colors.line, marginBottom: 14 },
  tab: { height: 44, justifyContent: 'center', borderBottomWidth: 4, borderColor: 'transparent' },
  tabOn: { borderColor: colors.accent },
  tabText: { color: colors.ink, fontFamily: fonts.display, fontSize: 18, letterSpacing: 0.7, textTransform: 'uppercase' },
  badge: { paddingHorizontal: 7, paddingVertical: 2, borderWidth: 2 },
  badgeText: { fontFamily: fonts.displayBold, fontSize: 13, letterSpacing: 0.6, textTransform: 'uppercase' },
  flash: { padding: 12, marginBottom: 12 },
  flashText: { fontFamily: fonts.bodySemi, fontSize: 15, lineHeight: 20 },
  flashOk: { backgroundColor: colors.ink },
  flashWarn: { backgroundColor: colors.accent },
  flashBad: { backgroundColor: colors.badSoft, borderLeftWidth: 4, borderColor: colors.bad },
});

/** Styly závisí na písmech (latinka × azbuka) – po změně jazyka se vytvoří znovu */
export let s = makeStyles();
export function rebuildStyles() { s = makeStyles(); }
