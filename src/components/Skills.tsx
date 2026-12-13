import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { P } from '@/components/ui';
import { useLoad } from '@/lib/data';
import { tn, tx } from '@/lib/i18n';
import { BRANCHES, branchLevel, ON_BRANCH, canUnlockSomething, mySkills, skillLevels, type Branch } from '@/lib/skills';
import { box, colors, fonts, radius } from '@/theme';

/** Malý znak větve s číslem úrovně */
export function BranchBadge({ b, level, size = 34 }: { b: Branch; level: number; size?: number }) {
  const def = BRANCHES.find(x => x.key === b)!;
  return (
    <View accessibilityLabel={`${def.name} ${level}`} style={{ alignItems: 'center', gap: 2 }}>
      <View style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center',
        backgroundColor: level ? def.color : colors.surface2, opacity: level ? 1 : 0.6 }}>
        <Ionicons name={def.icon} size={size * 0.55} color={level ? ON_BRANCH : colors.ink} />
      </View>
      <Text style={{ fontFamily: fonts.displayBold, fontSize: 13, color: colors.ink }}>{level}/5</Text>
    </View>
  );
}

/** Řádek pod postavou (Přehled, Odznaky): strom dovedností + volné body → obrazovka Strom */
/** inline = dlaždice uvnitř karty hry na Přehledu (bez vlastního rámečku) */
export function SkillStrip({ inline }: { inline?: boolean } = {}) {
  const { data } = useLoad(mySkills, []);
  if (!data) return null;
  const ready = data.free > 0 && canUnlockSomething(data);
  const label = tx('Strom dovedností');
  const sub = data.free > 0 ? tn(data.free, '{n} volný bod|{n} volné body|{n} volných bodů') : tx('další bod za {n} XP', { n: data.next_in });
  return (
    <Pressable onPress={() => router.push('/skills')} accessibilityRole="button" accessibilityLabel={`${label}, ${sub}`}
      style={({ pressed }) => [inline ? { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12 }
        : { ...box, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14, marginBottom: 8 },
        ready && { backgroundColor: colors.accentSoft, borderColor: colors.accentLine }, pressed && { opacity: 0.75 }]}>
      <View style={{ flexDirection: 'row', gap: 3 }}>
        {BRANCHES.map(b => {
          const lv = branchLevel(data.owned, b.key);
          return <View key={b.key} style={{ width: inline ? 6 : 7, height: inline ? 34 : 40, borderRadius: radius.pill, overflow: 'hidden', backgroundColor: colors.surface2, justifyContent: 'flex-end' }}>
            <View style={{ height: `${lv * 20}%`, backgroundColor: b.color, borderRadius: radius.pill }} />
          </View>;
        })}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ fontFamily: fonts.displayBold, fontSize: inline ? 16 : 18, color: colors.ink }}>{inline ? tx('Strom') : label}</Text>
        <P small bold={ready} numberOfLines={inline ? 1 : undefined} style={ready ? { color: colors.accentInk } : { color: colors.muted }}>{sub}{ready && !inline ? ` · ${tx('můžeš odemknout')}` : ''}</P>
      </View>
      {!inline && <Ionicons name="chevron-forward" size={18} color={ready ? colors.accentInk : colors.faint} />}
    </Pressable>
  );
}

/** Na profilu člověka: kam dal body (stejné soukromí jako úroveň) */
export function PersonSkills({ id }: { id: string }) {
  const { data } = useLoad(() => skillLevels(id), [id]);
  if (!data || !Object.values(data).some(Boolean)) return null;
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginVertical: 8 }}>
      {BRANCHES.map(b => <BranchBadge key={b.key} b={b.key} level={data[b.key] ?? 0} />)}
    </View>
  );
}
