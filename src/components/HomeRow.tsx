import Ionicons from '@expo/vector-icons/Ionicons';
import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { tx } from '@/lib/i18n';
import { box, colors, fonts, radius } from '@/theme';

type IconName = keyof typeof Ionicons.glyphMap;

/**
 * Jeden řádek na Přehledu (upozornění, nabídka, shrnutí): ikona, nadpis, jeden až dva řádky textu.
 * Klepnutí vede rovnou na místo (nebo rozbalí podrobnosti – `expanded`); ✕ = teď ne.
 * Všechny nabídky na Přehledu mají stejný tvar, aby nezabíraly půl obrazovky.
 */
export function HomeRow({ icon, title, sub, onPress, onDismiss, accent, expanded, children, testID }: {
  icon: IconName; title: string; sub?: string | null; onPress?: () => void; onDismiss?: () => void;
  accent?: boolean; expanded?: boolean; children?: ReactNode; testID?: string;
}) {
  const chevron: IconName = expanded === undefined ? 'chevron-forward' : expanded ? 'chevron-up' : 'chevron-down';
  return (
    <View testID={testID} style={{ ...box, marginBottom: 8, overflow: 'hidden', ...(accent ? { backgroundColor: colors.accentSoft, borderColor: colors.accentLine } : null) }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Pressable onPress={onPress} disabled={!onPress} accessibilityRole="button" accessibilityLabel={sub ? `${title}, ${sub}` : title}
          accessibilityState={expanded === undefined ? undefined : { expanded }}
          style={({ pressed }) => [{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, paddingLeft: 12, paddingRight: onDismiss ? 4 : 12 },
            pressed && { opacity: 0.7 }]}>
          <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: accent ? colors.accent : colors.surface2 }}>
            <Ionicons name={icon} size={19} color={accent ? colors.onAccent : colors.ink} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={{ fontFamily: fonts.displayBold, fontSize: 17, lineHeight: 21, color: colors.ink }}>{title}</Text>
            {sub ? <Text numberOfLines={2} style={{ fontFamily: fonts.body, fontSize: 13, lineHeight: 17, color: accent ? colors.ink : colors.muted }}>{sub}</Text> : null}
          </View>
          {onPress && !onDismiss ? <Ionicons name={chevron} size={18} color={colors.faint} /> : null}
        </Pressable>
        {onDismiss ? (
          <Pressable onPress={onDismiss} accessibilityRole="button" accessibilityLabel={tx('Teď ne')} hitSlop={6}
            style={({ pressed }) => [{ width: 40, height: 40, marginRight: 6, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' }, pressed && { backgroundColor: colors.surface2 }]}>
            <Ionicons name="close" size={20} color={colors.muted} />
          </Pressable>
        ) : null}
      </View>
      {expanded && children ? <View style={{ paddingHorizontal: 12, paddingBottom: 12 }}>{children}</View> : null}
    </View>
  );
}
