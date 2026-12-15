import Ionicons from '@expo/vector-icons/Ionicons';
import { router, Tabs, useSegments } from 'expo-router';
import { useMemo, type ComponentProps } from 'react';
import { PanResponder, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMe } from '@/lib/auth';
import { colors, fonts, shadow } from '@/theme';
import { tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';
import { useAdmin } from '@/lib/admin';
import { useMessages } from '@/lib/messages';
import { tabSwipeBlocked } from '@/lib/swipeGuard';

type IconName = ComponentProps<typeof Ionicons>['name'];

/**
 * Ikona záložky: neaktivní bílý obrys (tlumeně), aktivní plná černá ikona v oranžové „pilulce“.
 * Název záložky čte čtečka obrazovky.
 */
const icon = (name: IconName) => {
  const outline = `${name}-outline` as IconName;
  const TabIcon = ({ focused }: { focused: boolean }) => (
    <View style={{
      width: 56, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center',
      backgroundColor: focused ? colors.accent : 'transparent',
    }}>
      <Ionicons name={focused ? name : outline} size={23} color={focused ? colors.onAccent : colors.onBar} style={{ opacity: focused ? 1 : 0.72 }} />
    </View>
  );
  TabIcon.displayName = `TabIcon(${name})`;
  return TabIcon;
};

/** Pořadí viditelných záložek (stejné jako na liště) – pro posouvání prstem */
const ORDER = {
  trainer: ['index', 'clients', 'challenges', 'calendar', 'settings', 'admin'],
  gym: ['index', 'reception', 'schedule', 'settings', 'admin'],
  client: ['index', 'workouts', 'community', 'progress', 'food', 'calendar', 'trainers', 'settings', 'admin'],
} as const;

/**
 * Tmavá spodní lišta (v obou režimech) jen s ikonami; aktivní záložka má oranžovou pilulku (návrh C Pro).
 * Mezi záložkami jde přecházet i tažením prstem doleva / doprava (svislé posouvání obsahu má přednost).
 * Gesto je přes PanResponder z React Native (bez nativní knihovny) – funguje v APK i v Expo Go.
 */
export default function TabsLayout() {
  const me = useMe();
  const admin = useAdmin();
  // Režim Posilovna: vlastní sada záložek (Přehled posilovny, Členové, Rozvrh); jinak sportovec nebo trenér
  const gym = admin.mode === 'gym';
  const trainer = me.role === 'trainer';
  const athlete = !trainer && !gym;
  const { on } = useModules();
  const { unread } = useMessages();
  const insets = useSafeAreaInsets();
  // záložky vypnutých modulů: termíny a trenéři (trenéři), výzvy (gamifikace)
  const hidden = useMemo(() => new Set([
    ...(on.trainers ? [] : ['calendar', 'trainers']),
    ...(on.gamification ? [] : ['challenges']),
    ...(on.social ? [] : ['community']),
    ...(admin.active ? [] : ['admin']),
  ]), [on.trainers, on.gamification, on.social, admin.active]);
  const segments = useSegments();
  const last = segments[segments.length - 1] as string | undefined;
  const current = !last || last === '(tabs)' ? 'index' : last;

  // gesto se vytvoří znovu při změně záložky (pořadí a aktuální záložka jsou v něm „zapečené“)
  const swipe = useMemo(() => {
    const order: readonly string[] = ORDER[gym ? 'gym' : trainer ? 'trainer' : 'client'].filter(n => !hidden.has(n));
    const go = (dir: 1 | -1) => {
      const i = order.indexOf(current);
      const next = i < 0 ? undefined : order[i + dir];
      if (next) router.navigate((next === 'index' ? '/' : `/${next}`) as never);
    };
    return PanResponder.create({
      // jen zřetelně vodorovný tah (svislý pohyb nechá posouvání seznamu); zachytí se dřív než vnořené prvky
      // ne nad vodorovnými seznamy (čipy, záložky, barvy jídla) – ty se posouvají samy
      onMoveShouldSetPanResponderCapture: (_e, g) => !tabSwipeBlocked() && Math.abs(g.dx) > 35 && Math.abs(g.dx) > Math.abs(g.dy) * 2.5,
      onPanResponderTerminationRequest: () => true,
      onPanResponderRelease: (_e, g) => {
        if (Math.abs(g.dx) < 70 && Math.abs(g.vx) < 0.5) return;
        go(g.dx < 0 ? 1 : -1);
      },
    });
  }, [current, trainer, gym, hidden]);

  return (
    <View style={{ flex: 1 }} collapsable={false} {...swipe.panHandlers}>
    <Tabs
      screenOptions={{
        headerShown: false,
        animation: 'shift',
        tabBarShowLabel: false,
        tabBarActiveTintColor: colors.onAccent,
        tabBarInactiveTintColor: colors.onBar,
        tabBarStyle: {
          backgroundColor: colors.bar, borderTopWidth: 0, height: 64 + insets.bottom,
          paddingTop: 6, paddingBottom: insets.bottom + 6, ...shadow.bar,
        },
        tabBarItemStyle: { justifyContent: 'center', alignItems: 'center' },
        tabBarIconStyle: { width: 56, height: 36 },
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: tx('Přehled'), tabBarAccessibilityLabel: tx('Přehled'), tabBarIcon: icon('home') }} />
      <Tabs.Screen name="clients" options={{ title: tx('Klienti'), tabBarAccessibilityLabel: tx('Klienti'), tabBarIcon: icon('people'), href: trainer && !gym ? undefined : null }} />
      <Tabs.Screen name="reception" options={{ title: tx('Členové'), tabBarAccessibilityLabel: tx('Členové'), tabBarIcon: icon('id-card'), href: gym ? undefined : null }} />
      <Tabs.Screen name="schedule" options={{ title: tx('Rozvrh'), tabBarAccessibilityLabel: tx('Rozvrh'), tabBarIcon: icon('calendar-number'), href: gym ? undefined : null }} />
      <Tabs.Screen name="workouts" options={{ title: tx('Tréninky'), tabBarAccessibilityLabel: tx('Tréninky'), tabBarIcon: icon('barbell'), href: athlete ? undefined : null }} />
      <Tabs.Screen name="community" options={{ title: tx('Komunita'), tabBarAccessibilityLabel: tx('Komunita'), tabBarIcon: icon('people'), href: !athlete || hidden.has('community') ? null : undefined,
        tabBarBadge: unread > 0 ? (unread > 99 ? '99+' : unread) : undefined,
        tabBarBadgeStyle: { backgroundColor: colors.accent, color: colors.onAccent, fontFamily: fonts.bodySemi, fontSize: 11, borderWidth: 2, borderColor: colors.bar, minWidth: 18, height: 18, lineHeight: 15 } }} />
      <Tabs.Screen name="progress" options={{ title: tx('Pokrok'), tabBarAccessibilityLabel: tx('Pokrok'), tabBarIcon: icon('trending-up'), href: athlete ? undefined : null }} />
      <Tabs.Screen name="food" options={{ title: tx('Jídlo'), tabBarAccessibilityLabel: tx('Jídlo'), tabBarIcon: icon('restaurant'), href: athlete ? undefined : null }} />
      <Tabs.Screen name="challenges" options={{ title: tx('Výzvy'), tabBarAccessibilityLabel: tx('Výzvy'), tabBarIcon: icon('trophy'), href: trainer && !hidden.has('challenges') ? undefined : null }} />
      <Tabs.Screen name="calendar" options={{ title: tx('Termíny'), tabBarAccessibilityLabel: tx('Termíny'), tabBarIcon: icon('calendar'), href: gym || hidden.has('calendar') ? null : undefined }} />
      <Tabs.Screen name="trainers" options={{ title: tx('Trenéři'), tabBarAccessibilityLabel: tx('Trenéři'), tabBarIcon: icon('search'), href: !athlete || hidden.has('trainers') ? null : undefined }} />
      <Tabs.Screen name="settings" options={{
        title: trainer ? tx('Profil') : tx('Nastavení'),
        tabBarAccessibilityLabel: trainer ? tx('Profil') : tx('Nastavení'),
        tabBarIcon: icon(trainer ? 'person' : 'settings'),
      }} />
      <Tabs.Screen name="admin" options={{ title: tx('Admin'), tabBarAccessibilityLabel: tx('Admin'), tabBarIcon: icon('shield-checkmark'), href: hidden.has('admin') ? null : undefined }} />
    </Tabs>
    </View>
  );
}
