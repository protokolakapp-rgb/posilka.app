import { Tabs } from 'expo-router';
import { useMe } from '@/lib/auth';
import { colors, fonts } from '@/theme';

/** Černá spodní lišta s nápisy verzálkami; aktivní záložka má oranžové pozadí (návrh C). */
export default function TabsLayout() {
  const me = useMe();
  const trainer = me.role === 'trainer';
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.ink,
        tabBarInactiveTintColor: colors.inverse,
        tabBarActiveBackgroundColor: colors.accent,
        tabBarStyle: { backgroundColor: colors.ink, borderTopWidth: 0, height: 64 },
        tabBarItemStyle: { justifyContent: 'center' },
        tabBarIcon: () => null,
        tabBarIconStyle: { display: 'none' },
        tabBarLabelStyle: { fontFamily: fonts.displayBold, fontSize: 14, letterSpacing: 1, textTransform: 'uppercase' },
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Přehled' }} />
      <Tabs.Screen name="clients" options={{ title: 'Klienti', href: trainer ? undefined : null }} />
      <Tabs.Screen name="workouts" options={{ title: 'Tréninky', href: trainer ? null : undefined }} />
      <Tabs.Screen name="progress" options={{ title: 'Pokrok', href: trainer ? null : undefined }} />
      <Tabs.Screen name="calendar" options={{ title: 'Termíny' }} />
      <Tabs.Screen name="settings" options={{ title: trainer ? 'Profil' : 'Nastavení' }} />
    </Tabs>
  );
}
