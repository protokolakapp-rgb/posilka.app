import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { PersonAvatar } from '@/components/Media';
import { P } from '@/components/ui';
import { useMe } from '@/lib/auth';
import { ironText, myWallet, useLook } from '@/lib/avatar';
import { useLoad } from '@/lib/data';
import { tx } from '@/lib/i18n';
import { box, colors, fonts } from '@/theme';

/** Řádek pod úrovní: moje postava + kolik mám železa → Moje postava */
/** inline = dlaždice uvnitř karty hry na Přehledu (bez vlastního rámečku) */
export function AvatarStrip({ inline }: { inline?: boolean } = {}) {
  const me = useMe();
  const { data } = useLoad(myWallet, []);
  const look = useLook(me.id);
  if (!data) return null;
  const label = look ? tx('Moje postava') : tx('Vytvoř si postavu');
  return (
    <Pressable onPress={() => router.push('/avatar')} accessibilityRole="button" accessibilityLabel={`${label}, ${ironText(data.iron)}`}
      style={({ pressed }) => [inline ? { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12 }
        : { ...box, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14, marginBottom: 8 }, pressed && { backgroundColor: colors.surface2 }]}>
      <PersonAvatar name={me.name} id={me.id} size={inline ? 38 : 44} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ fontFamily: fonts.displayBold, fontSize: inline ? 16 : 18, color: colors.ink }}>{label}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Ionicons name="barbell" size={14} color={colors.muted} />
          <P small muted numberOfLines={1}>{ironText(data.iron)}{look || inline ? '' : ` · ${tx('vlasy, oblečení, doplňky')}`}</P>
        </View>
      </View>
      {!inline && <Ionicons name="chevron-forward" size={18} color={colors.faint} />}
    </Pressable>
  );
}
