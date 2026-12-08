import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { Modal, Pressable, Share, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Card, P } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import {
  ACHIEVEMENTS, achIcon, achName, badgeXp, getTiers, isSpecial, markSeen, progressText, refreshAchievements, shareText, SPECIAL, specialTier,
  tierStyle, type AchKey, type AnyKey, type BadgeState, type Earned, type Tier,
TIER_NAME, } from '@/lib/achievements';
import { RarityLine } from '@/components/Titles';
import type { RarityRow } from '@/lib/titles';
import { colors, fonts } from '@/theme';
import { tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';

// ---------- odznak ----------

const TIER_COLORS: Record<Tier, { bg: string; fg: string }> = {
  bronze: { bg: colors.surface, fg: colors.ink },
  silver: { bg: colors.ink, fg: colors.inverse },
  gold: { bg: colors.accent, fg: colors.ink },
};

/** Čtverec s tlustým rámem a ikonou. Nezískaný = přerušovaný obrys, šedá ikona. */
export function BadgeIcon({ badgeKey, tier, size = 64 }: { badgeKey: AnyKey; tier: Tier | null; size?: number }) {
  const c = tier ? TIER_COLORS[tier] : null;
  return (
    <View style={{
      width: size, height: size, alignItems: 'center', justifyContent: 'center',
      borderWidth: Math.max(2, Math.round(size / 20)), borderColor: tier ? colors.ink : colors.lineSoft,
      borderStyle: tier ? 'solid' : 'dashed', backgroundColor: c?.bg ?? 'transparent',
    }}>
      <Ionicons name={achIcon(badgeKey)} size={Math.round(size * 0.5)} color={c?.fg ?? 'rgba(17,17,17,0.3)'} />
    </View>
  );
}

/** Dlaždice v mřížce: odznak, název, získaná úroveň a postup k další */
export function BadgeTile({ state, onPress, selected }: { state: BadgeState; onPress?: () => void; selected?: boolean }) {
  const { def, level, thresholds } = state;
  const tier = level > 0 ? tierStyle(level, thresholds.length) : null;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={def.name}
      style={({ pressed }) => [{ width: '33.33%', padding: 6, alignItems: 'center' }, (pressed || selected) && { backgroundColor: colors.surface2 }]}>
      <BadgeIcon badgeKey={def.key} tier={tier} />
      <Text numberOfLines={2} style={{ fontFamily: fonts.displayBold, fontSize: 15, lineHeight: 16, textTransform: 'uppercase', color: colors.ink, textAlign: 'center', marginTop: 6 }}>
        {def.name}
      </Text>
      {level > 0 && thresholds.length > 1 && (
        <Text style={{ fontFamily: fonts.bodySemi, fontSize: 12, color: colors.ink, textAlign: 'center' }}>{def.amount(thresholds[level - 1])}</Text>
      )}
      {state.next !== null && (
        <Text style={{ fontFamily: fonts.body, fontSize: 12, color: colors.muted, textAlign: 'center' }}>{progressText(state)}</Text>
      )}
    </Pressable>
  );
}

/** Podrobnosti odznaku: pravidlo a všechny úrovně */
export function BadgeDetail({ state, own, rarity }: { state: BadgeState; own: boolean; rarity?: RarityRow[] }) {
  const { def, thresholds, level, value } = state;
  return (
    <View style={{ borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.surface, padding: 12, marginVertical: 8 }}>
      <Text style={{ fontFamily: fonts.display, fontSize: 22, textTransform: 'uppercase', color: colors.ink }}>{def.name}</Text>
      <P small style={{ marginTop: 2 }}>{def.rule}</P>
      {value === 0 && def.needs && own ? <P small bold style={{ marginTop: 6 }}>{def.needs}</P> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
        {thresholds.map((t, i) => {
          const done = i < level;
          const st = tierStyle(i + 1, thresholds.length);
          return (
            <View key={t} style={{
              flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4,
              borderWidth: 1.5, borderColor: done ? colors.ink : colors.lineSoft,
              backgroundColor: done ? TIER_COLORS[st].bg : 'transparent',
            }}>
              {done && <Ionicons name="checkmark" size={14} color={TIER_COLORS[st].fg} />}
              <Text style={{ fontFamily: fonts.bodySemi, fontSize: 13, color: done ? TIER_COLORS[st].fg : colors.muted }}>
                {thresholds.length > 1 ? def.amount(t) : tx('splněno')}
              </Text>
            </View>
          );
        })}
      </View>
      {state.next !== null && <P small muted style={{ marginTop: 8 }}>{tx('Teď: {v}', { v: def.amount(value) })}</P>}
      {rarity && <RarityLine rows={rarity} tier={Math.max(level, 1)} />}
      {own && level > 0 && (
        <Pressable onPress={() => share(shareText({ key: def.key, tier: level }, thresholds))} accessibilityRole="button" accessibilityLabel={tx('Sdílet odznak')}
          style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginTop: 10, borderWidth: 2, borderColor: colors.ink, paddingHorizontal: 10, paddingVertical: 6 }, pressed && { opacity: 0.6 }]}>
          <Ionicons name="share-social" size={18} color={colors.ink} />
          <Text style={{ fontFamily: fonts.displayBold, fontSize: 15, textTransform: 'uppercase', color: colors.ink }}>{tx('Sdílet')}</Text>
        </Pressable>
      )}
    </View>
  );
}

/** Karta „Další odznak“ na přehledu klienta */
export function NextBadgeCard({ state, onPress }: { state: BadgeState; onPress: () => void }) {
  const { def, next, value, thresholds, level } = state;
  if (next === null) return null;
  const tier = tierStyle(level + 1, thresholds.length);
  const left = Math.max(0, next - value);
  const title = thresholds.length > 1 ? `${def.name} · ${def.amount(next)}` : def.name;
  return (
    <Card onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <BadgeIcon badgeKey={def.key} tier={null} size={52} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: fonts.displaySemi, fontSize: 13, letterSpacing: 1.5, textTransform: 'uppercase', color: colors.muted }}>{tx('Další odznak · {tier}', { tier: TIER_NAME[tier].toLowerCase() })}
        </Text>
        <Text style={{ fontFamily: fonts.display, fontSize: 20, lineHeight: 22, textTransform: 'uppercase', color: colors.ink }}>{title}</Text>
        <View style={{ height: 6, backgroundColor: colors.surface2, marginTop: 6 }}>
          <View style={{ height: 6, width: `${Math.round(state.ratio * 100)}%`, backgroundColor: colors.accent }} />
        </View>
        <P small muted style={{ marginTop: 4 }}>
          {next === 1 && def.key === 'first_workout' ? def.rule : tx('{p0} · zbývá {p1}', { p0: progressText(state), p1: def.amount(left) })}
        </P>
      </View>
      <Ionicons name="chevron-forward" size={20} color={colors.ink} />
    </Card>
  );
}

// ---------- oslava ----------

type Ctx = { check: () => void };
const AchContext = createContext<Ctx>({ check: () => {} });

/** check() přepočítá odznaky a ukáže oslavu nově získaných. Volá se po uložení a na přehledu. */
export const useAchievements = () => useContext(AchContext);

export function AchievementsProvider({ children }: { children: ReactNode }) {
  const { profile } = useAuth();
  const { on } = useModules();
  // oslava i pro trenérské odznaky; s vypnutou gamifikací nic
  const isClient = on.gamification && (profile?.role === 'client' || (profile?.role === 'trainer' && on.trainers));
  const [queue, setQueue] = useState<Earned[]>([]);
  const [tiers, setTiers] = useState<Partial<Record<AchKey, number[]>>>({});
  const running = useRef(false);

  const check = useCallback(() => {
    if (!isClient || running.current) return;
    running.current = true;
    (async () => {
      try {
        const fresh = await refreshAchievements();
        if (!fresh.length) return;
        setTiers(await getTiers());
        setQueue(q => [...q, ...fresh.filter(f => !q.some(x => x.id === f.id))]);
      } catch {
        // odznaky nesmí rozbít aplikaci – zkusí se příště
      } finally {
        running.current = false;
      }
    })();
  }, [isClient]);

  const current = queue[0];
  const rest = queue.length - 1;

  function next() {
    if (!current) return;
    markSeen([current.id]).catch(() => {});
    setQueue(q => q.slice(1));
  }

  function showAll() {
    markSeen(queue.map(q => q.id)).catch(() => {});
    setQueue([]);
    router.push('/badges');
  }

  return (
    <AchContext.Provider value={{ check }}>
      {children}
      <Modal visible={!!current} animationType="fade" statusBarTranslucent onRequestClose={next}>
        {current && (
          <Celebration earned={current} thresholds={isSpecial(current.key) ? [] : tiers[current.key] ?? []}
            xp={profile?.role === 'trainer' ? 0 : badgeXp(current, tiers)} rest={rest} onNext={next} onAll={showAll} />
        )}
      </Modal>
    </AchContext.Provider>
  );
}

function Celebration({ earned, thresholds, xp, rest, onNext, onAll }: {
  earned: Earned; thresholds: number[]; xp: number; rest: number; onNext: () => void; onAll: () => void;
}) {
  const special = isSpecial(earned.key);
  const tier: Tier = isSpecial(earned.key) ? specialTier(earned.key) : tierStyle(earned.tier, Math.max(thresholds.length, earned.tier));
  const def = isSpecial(earned.key) ? null : ACHIEVEMENTS[earned.key];
  const kicker = special ? achName(earned.key) : tx('Nový odznak · {tier}', { tier: TIER_NAME[tier].toLowerCase() });
  const title = special ? (earned.label || achName(earned.key)) : achName(earned.key);
  const level = def && thresholds.length > 1 ? def.amount(thresholds[earned.tier - 1] ?? 0) : null;
  const text = special ? (earned.note || (isSpecial(earned.key) ? SPECIAL[earned.key].rule : '')) : def?.rule;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.accent }}>
      <View style={{ flex: 1, padding: 24, justifyContent: 'center' }}>
        <Text style={{ fontFamily: fonts.displaySemi, fontSize: 16, letterSpacing: 3, textTransform: 'uppercase', color: colors.ink }}>
          {kicker}
        </Text>
        <View style={{ marginVertical: 24, alignSelf: 'flex-start', backgroundColor: colors.surface, padding: 10, borderWidth: 3, borderColor: colors.ink }}>
          <BadgeIcon badgeKey={earned.key} tier={tier} size={120} />
        </View>
        <Text accessibilityRole="header" style={{ fontFamily: fonts.display, fontSize: special ? 44 : 56, lineHeight: special ? 44 : 54, textTransform: 'uppercase', color: colors.ink }}>
          {title}
        </Text>
        {level && <Text style={{ fontFamily: fonts.display, fontSize: 32, lineHeight: 34, textTransform: 'uppercase', color: colors.ink }}>{level}</Text>}
        {text ? <Text style={{ fontFamily: special && earned.note ? fonts.bodySemi : fonts.body, fontSize: 17, color: colors.ink, marginTop: 12 }}>
          {special && earned.note ? `„${earned.note}“` : text}
        </Text> : null}
        {xp > 0 && (
          <Text style={{ fontFamily: fonts.display, fontSize: 28, color: colors.ink, marginTop: 14 }}>+{xp} XP</Text>
        )}
      </View>
      <View style={{ padding: 24, gap: 10 }}>
        <Pressable onPress={onNext} accessibilityRole="button" accessibilityLabel={tx('Pokračovat')}
          style={({ pressed }) => [{ backgroundColor: colors.ink, paddingVertical: 16, alignItems: 'center' }, pressed && { opacity: 0.7 }]}>
          <Text style={{ fontFamily: fonts.display, fontSize: 22, textTransform: 'uppercase', color: colors.inverse }}>
            {rest > 0 ? tx('Další ({rest})', { rest: rest }) : tx('Pokračovat')}
          </Text>
        </Pressable>
        <Pressable onPress={() => share(shareText(earned, thresholds))} accessibilityRole="button" accessibilityLabel={tx('Sdílet odznak')}
          style={({ pressed }) => [{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, borderWidth: 2, borderColor: colors.ink, paddingVertical: 13 }, pressed && { opacity: 0.7 }]}>
          <Ionicons name="share-social" size={20} color={colors.ink} />
          <Text style={{ fontFamily: fonts.display, fontSize: 18, textTransform: 'uppercase', color: colors.ink }}>{tx('Sdílet')}</Text>
        </Pressable>
        {rest > 0 && (
          <Pressable onPress={onAll} accessibilityRole="button" accessibilityLabel={tx('Zobrazit všechny odznaky')}
            style={({ pressed }) => [{ borderWidth: 2, borderColor: colors.ink, paddingVertical: 13, alignItems: 'center' }, pressed && { opacity: 0.7 }]}>
            <Text style={{ fontFamily: fonts.display, fontSize: 18, textTransform: 'uppercase', color: colors.ink }}>{tx('Zobrazit všechny')}</Text>
          </Pressable>
        )}
      </View>
    </SafeAreaView>
  );
}

/** Systémové sdílení (WhatsApp, Instagram, SMS…); na webu sdílení nebo kopie do schránky */
function share(message: string) {
  Share.share({ message }).catch(() => {});
}
