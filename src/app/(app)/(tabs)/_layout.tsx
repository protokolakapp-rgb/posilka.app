import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import type { ComponentProps } from 'react';
import { useMe } from '@/lib/auth';
import { colors } from '@/theme';

type IconName = ComponentProps<typeof Ionicons>['name'];

/** Ikona záložky: bílá, na aktivní (oranžové) záložce černá. Název záložky čte čtečka obrazovky. */
const icon = (name: IconName) => {
  const TabIcon = ({ focused }: { focused: boolean }) => <Ionicons name={name} size={27} color={focused ? colors.ink : colors.inverse} />;
  TabIcon.displayName = `TabIcon(${name})`;
  return TabIcon;
};

/** Černá spodní lišta jen s ikonami; aktivní záložka má oranžové pozadí (návrh C). */
export default function TabsLayout() {
  const me = useMe();
  const trainer = me.role === 'trainer';
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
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
  );
}
