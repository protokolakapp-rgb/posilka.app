import Ionicons from '@expo/vector-icons/Ionicons';
import { router, Tabs, useSegments } from 'expo-router';
import { useCallback, useMemo, type ComponentProps } from 'react';
import { View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useMe } from '@/lib/auth';
import { colors } from '@/theme';

type IconName = ComponentProps<typeof Ionicons>['name'];

/** Ikona záložky: bílá, na aktivní (oranžové) záložce černá. Název záložky čte čtečka obrazovky. */
const icon = (name: IconName) => {
  const TabIcon = ({ focused }: { focused: boolean }) => <Ionicons name={name} size={27} color={focused ? colors.ink : colors.inverse} />;
  TabIcon.displayName = `TabIcon(${name})`;
  return TabIcon;
};

/** Pořadí viditelných záložek (stejné jako na liště) – pro posouvání prstem */
const ORDER = {
  trainer: ['index', 'clients', 'challenges', 'calendar', 'settings'],
  client: ['index', 'workouts', 'progress', 'food', 'calendar', 'trainers', 'settings'],
} as const;

/**
 * Černá spodní lišta jen s ikonami; aktivní záložka má oranžové pozadí (návrh C).
 * Mezi záložkami jde přecházet i tažením prstem doleva / doprava (svislé posouvání obsahu má přednost).
 */
export default function TabsLayout() {
  const me = useMe();
  const trainer = me.role === 'trainer';
  const segments = useSegments();
  const last = segments[segments.length - 1] as string | undefined;
  const current = !last || last === '(tabs)' ? 'index' : last;

  const go = useCallback((dir: 1 | -1) => {
    const order: readonly string[] = ORDER[trainer ? 'trainer' : 'client'];
    const i = order.indexOf(current);
    const next = i < 0 ? undefined : order[i + dir];
    if (!next) return;
    router.navigate((next === 'index' ? '/' : `/${next}`) as never);
  }, [current, trainer]);

  const swipe = useMemo(() => Gesture.Pan()
    .runOnJS(true)
    .activeOffsetX([-30, 30])   // vodorovně až po 30 px…
    .failOffsetY([-15, 15])     // …a svislý pohyb gesto zruší (posouvání seznamu)
    .onEnd(e => {
      if (Math.abs(e.translationX) < 70 && Math.abs(e.velocityX) < 500) return;
      go(e.translationX < 0 ? 1 : -1);
    }), [go]);

  return (
    <GestureDetector gesture={swipe}>
    <View style={{ flex: 1 }} collapsable={false}>
    <Tabs
      screenOptions={{
        headerShown: false,
        animation: 'shift',
        tabBarShowLabel: false,
        tabBarActiveTintColor: colors.ink,
        tabBarInactiveTintColor: colors.inverse,
        tabBarActiveBackgroundColor: colors.accent,
        tabBarStyle: { backgroundColor: colors.ink, borderTopWidth: 0, height: 60 },
        tabBarItemStyle: { justifyContent: 'center' },
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Přehled', tabBarAccessibilityLabel: 'Přehled', tabBarIcon: icon('home') }} />
      <Tabs.Screen name="clients" options={{ title: 'Klienti', tabBarAccessibilityLabel: 'Klienti', tabBarIcon: icon('people'), href: trainer ? undefined : null }} />
      <Tabs.Screen name="workouts" options={{ title: 'Tréninky', tabBarAccessibilityLabel: 'Tréninky', tabBarIcon: icon('barbell'), href: trainer ? null : undefined }} />
      <Tabs.Screen name="progress" options={{ title: 'Pokrok', tabBarAccessibilityLabel: 'Pokrok', tabBarIcon: icon('trending-up'), href: trainer ? null : undefined }} />
      <Tabs.Screen name="food" options={{ title: 'Jídlo', tabBarAccessibilityLabel: 'Jídlo', tabBarIcon: icon('restaurant'), href: trainer ? null : undefined }} />
      <Tabs.Screen name="challenges" options={{ title: 'Výzvy', tabBarAccessibilityLabel: 'Výzvy', tabBarIcon: icon('trophy'), href: trainer ? undefined : null }} />
      <Tabs.Screen name="calendar" options={{ title: 'Termíny', tabBarAccessibilityLabel: 'Termíny', tabBarIcon: icon('calendar') }} />
      <Tabs.Screen name="trainers" options={{ title: 'Trenéři', tabBarAccessibilityLabel: 'Trenéři', tabBarIcon: icon('search'), href: trainer ? null : undefined }} />
      <Tabs.Screen name="settings" options={{
        title: trainer ? 'Profil' : 'Nastavení',
        tabBarAccessibilityLabel: trainer ? 'Profil' : 'Nastavení',
        tabBarIcon: icon(trainer ? 'person' : 'settings-sharp'),
      }} />
    </Tabs>
    </View>
    </GestureDetector>
  );
}
