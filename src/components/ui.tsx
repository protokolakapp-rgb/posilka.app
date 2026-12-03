import type { ReactNode } from 'react';
import {
  ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View,
  type StyleProp, type TextInputProps, type TextStyle, type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, radius } from '@/theme';
import { initials } from '@/lib/format';
import { errorText } from '@/lib/supabase';

// ---------- rozvržení ----------

export function Screen({ children, onRefresh, refreshing = false, edges = ['top'] }: {
  children: ReactNode;
  onRefresh?: () => void;
  refreshing?: boolean;
  edges?: ('top' | 'bottom')[];
}) {
  return (
    <SafeAreaView style={s.safe} edges={edges}>
      <ScrollView
        contentContainerStyle={s.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} /> : undefined}
      >
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export const H1 = ({ children }: { children: ReactNode }) => <Text style={s.h1}>{children}</Text>;
export const H2 = ({ children }: { children: ReactNode }) => <Text style={s.h2}>{children}</Text>;
export const H3 = ({ children }: { children: ReactNode }) => <Text style={s.h3}>{children}</Text>;
export const P = ({ children, muted, small, style }: { children: ReactNode; muted?: boolean; small?: boolean; style?: StyleProp<TextStyle> }) => (
  <Text style={[s.p, muted && s.muted, small && s.small, style]}>{children}</Text>
);

export const Row = ({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) => (
  <View style={[s.row, style]}>{children}</View>
);

export function Card({ children, onPress, style }: { children: ReactNode; onPress?: () => void; style?: StyleProp<ViewStyle> }) {
  if (onPress) {
    return (
      <Pressable onPress={onPress} style={({ pressed }) => [s.card, pressed && { backgroundColor: colors.surface2 }, style]}>
        {children}
      </Pressable>
    );
  }
  return <View style={[s.card, style]}>{children}</View>;
}

export const Stat = ({ value, label }: { value: ReactNode; label: string }) => (
  <View style={s.stat}>
    <Text style={s.statNum}>{value}</Text>
    <Text style={s.statLbl}>{label}</Text>
  </View>
);

export const Grid2 = ({ children }: { children: ReactNode }) => <View style={s.grid2}>{children}</View>;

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
      <Text style={{ color: colors.bad }}>{errorText(error)}</Text>
      {onRetry && <Button small title="Zkusit znovu" onPress={onRetry} style={{ marginTop: 8, alignSelf: 'flex-start' }} />}
    </View>
  );
}

export function Flash({ text, kind = 'ok' }: { text: string | null; kind?: 'ok' | 'warn' | 'bad' }) {
  if (!text) return null;
  const st = kind === 'ok' ? s.flashOk : kind === 'bad' ? s.flashBad : s.flashWarn;
  const color = kind === 'ok' ? colors.ok : kind === 'bad' ? colors.bad : colors.warn;
  return <View style={[s.flash, st]}><Text style={{ color }}>{text}</Text></View>;
}

// ---------- ovládací prvky ----------

type BtnKind = 'default' | 'primary' | 'ok' | 'bad';

export function Button({ title, onPress, kind = 'default', small, block, disabled, loading, style }: {
  title: string; onPress: () => void; kind?: BtnKind; small?: boolean; block?: boolean;
  disabled?: boolean; loading?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const bg = { default: colors.surface2, primary: colors.accent, ok: colors.okSoft, bad: colors.badSoft }[kind];
  const fg = { default: colors.text, primary: colors.onAccent, ok: colors.ok, bad: colors.bad }[kind];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      style={({ pressed }) => [
        s.btn, { backgroundColor: bg, borderColor: kind === 'default' ? colors.line : bg },
        small && s.btnSmall, block && { alignSelf: 'stretch' },
        (pressed || disabled) && { opacity: 0.7 }, style,
      ]}
    >
      {loading ? <ActivityIndicator color={fg} /> : <Text style={[s.btnText, { color: fg }, small && { fontSize: 14 }]}>{title}</Text>}
    </Pressable>
  );
}

export const Buttons = ({ children }: { children: ReactNode }) => <View style={s.btns}>{children}</View>;

export function Field({ label, style, ...props }: TextInputProps & { label?: string; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ marginBottom: 12 }, style]}>
      {label ? <Text style={s.label}>{label}</Text> : null}
      <TextInput
        placeholderTextColor={colors.muted}
        {...props}
        style={[s.input, props.multiline && { minHeight: 90, textAlignVertical: 'top' }]}
      />
    </View>
  );
}

/** Vodorovná řada volitelných „čipů“ */
export function Chips<T extends string | number>({ options, value, onChange, label }: {
  options: { value: T; label: string }[]; value: T | null; onChange: (v: T) => void; label?: string;
}) {
  return (
    <View style={{ marginBottom: 12 }}>
      {label ? <Text style={s.label}>{label}</Text> : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {options.map(o => {
          const on = o.value === value;
          return (
            <Pressable key={String(o.value)} onPress={() => onChange(o.value)} style={[s.chip, on && s.chipOn]}>
              <Text style={[s.chipText, on && s.chipTextOn]}>{o.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

export function Badge({ kind, children }: { kind: 'proposed' | 'confirmed' | 'declined' | 'cancelled' | 'done' | 'pr'; children: ReactNode }) {
  const map = {
    proposed: [colors.warnSoft, colors.warn],
    confirmed: [colors.okSoft, colors.ok],
    declined: [colors.badSoft, colors.bad],
    cancelled: [colors.badSoft, colors.bad],
    done: [colors.surface2, colors.muted],
    pr: [colors.accentSoft, colors.accent],
  } as const;
  const [bg, fg] = map[kind];
  return <View style={[s.badge, { backgroundColor: bg }]}><Text style={[s.badgeText, { color: fg }]}>{children}</Text></View>;
}

export const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, paddingBottom: 40, width: '100%', maxWidth: 720, alignSelf: 'center' },
  h1: { color: colors.text, fontSize: 26, fontWeight: '800', marginTop: 4, marginBottom: 16 },
  h2: { color: colors.text, fontSize: 18, fontWeight: '700', marginTop: 22, marginBottom: 10 },
  h3: { color: colors.text, fontSize: 16, fontWeight: '700', marginBottom: 4 },
  p: { color: colors.text, fontSize: 16, lineHeight: 22 },
  muted: { color: colors.muted },
  small: { fontSize: 13, lineHeight: 18 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  card: { backgroundColor: colors.surface, borderColor: colors.line, borderWidth: 1, borderRadius: radius, padding: 14, marginBottom: 10 },
  grid2: { flexDirection: 'row', gap: 10, marginBottom: 10 },
  stat: { flex: 1, backgroundColor: colors.surface, borderColor: colors.line, borderWidth: 1, borderRadius: radius, padding: 12 },
  statNum: { color: colors.text, fontSize: 24, fontWeight: '800' },
  statLbl: { color: colors.muted, fontSize: 12 },
  empty: { color: colors.muted, textAlign: 'center', paddingVertical: 20 },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: colors.accent, fontWeight: '800' },
  btn: { minHeight: 46, paddingHorizontal: 16, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  btnSmall: { minHeight: 36, paddingHorizontal: 12 },
  btnText: { fontSize: 16, fontWeight: '700' },
  btns: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  label: { color: colors.muted, fontSize: 13, marginBottom: 4 },
  input: {
    minHeight: 46, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 10, borderWidth: 1,
    borderColor: colors.line, backgroundColor: colors.bg, color: colors.text, fontSize: 16,
  },
  chip: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface },
  chipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { color: colors.text, fontSize: 14 },
  chipTextOn: { color: colors.onAccent, fontWeight: '700' },
  badge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  badgeText: { fontSize: 12, fontWeight: '700' },
  flash: { borderRadius: 12, padding: 12, marginBottom: 12 },
  flashOk: { backgroundColor: colors.okSoft },
  flashWarn: { backgroundColor: colors.warnSoft },
  flashBad: { backgroundColor: colors.badSoft },
});
