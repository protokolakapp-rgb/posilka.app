import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { P } from '@/components/ui';
import { useLoad } from '@/lib/data';
import { tn, tx } from '@/lib/i18n';
import { BRANCHES, branchLevel, canUnlockSomething, mySkills, skillLevels, type Branch } from '@/lib/skills';
import { colors, fonts } from '@/theme';

/** Malý znak větve s číslem úrovně */
export function BranchBadge({ b, level, size = 34 }: { b: Branch; level: number; size?: number }) {
  const def = BRANCHES.find(x => x.key === b)!;
  return (
    <View accessibilityLabel={`${def.name} ${level}`} style={{ alignItems: 'center', gap: 2 }}>
      <View style={{ width: size, height: size, borderWidth: 2, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center',
        backgroundColor: level ? def.color : 'transparent', opacity: level ? 1 : 0.4 }}>
        <Ionicons name={def.icon} size={size * 0.55} color={level ? '#FFFFFF' : colors.ink} />
      </View>
      <Text style={{ fontFamily: fonts.displayBold, fontSize: 13, color: colors.ink }}>{level}/5</Text>
    </View>
  );
}

/** Řádek pod postavou (Přehled, Odznaky): strom dovedností + volné body → obrazovka Strom */
export function SkillStrip() {
  const { data } = useLoad(mySkills, []);
  if (!data) return null;
  const ready = data.free > 0 && canUnlockSomething(data);
  const label = tx('Strom dovedností');
  const sub = data.free > 0 ? tn(data.free, '{n} volný bod|{n} volné body|{n} volných bodů') : tx('další bod za {n} XP', { n: data.next_in });
  return (
    <Pressable onPress={() => router.push('/skills')} accessibilityRole="button" accessibilityLabel={`${label}, ${sub}`}
      style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, paddingHorizontal: ready ? 8 : 0 },
        ready && { backgroundColor: colors.accent, borderWidth: 2, borderColor: colors.ink }, pressed && { opacity: 0.7 }]}>
      <View style={{ flexDirection: 'row', gap: 3 }}>
        {BRANCHES.map(b => {
          const lv = branchLevel(data.owned, b.key);
          return <View key={b.key} style={{ width: 8, height: 44, borderWidth: 1.5, borderColor: colors.ink, justifyContent: 'flex-end' }}>
            <View style={{ height: `${lv * 20}%`, backgroundColor: b.color }} />
          </View>;
        })}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: fonts.display, fontSize: 18, color: colors.ink, textTransform: 'uppercase' }}>{label}</Text>
        <P small bold={ready}>{sub}{ready ? ` · ${tx('můžeš odemknout')}` : ''}</P>
      </View>
      <Ionicons name="chevron-forward" size={20} color={colors.ink} />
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
