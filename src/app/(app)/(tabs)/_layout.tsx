import { Tabs } from 'expo-router';
import { Text } from 'react-native';
import { useMe } from '@/lib/auth';
import { colors } from '@/theme';

function TabIcon({ emoji, focused }: { emoji: string; focused: boolean }) {
  return <Text style={{ fontSize: 20, opacity: focused ? 1 : 0.6 }}>{emoji}</Text>;
}

const icon = (emoji: string) => {
  const Icon = ({ focused }: { focused: boolean }) => <TabIcon emoji={emoji} focused={focused} />;
  Icon.displayName = `TabIcon(${emoji})`;
  return Icon;
};

export default function TabsLayout() {
  const me = useMe();
  const trainer = me.role === 'trainer';
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.line },
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Přehled', tabBarIcon: icon('🏠') }} />
      <Tabs.Screen name="clients" options={{ title: 'Klienti', tabBarIcon: icon('👥'), href: trainer ? undefined : null }} />
      <Tabs.Screen name="workouts" options={{ title: 'Tréninky', tabBarIcon: icon('🏋️'), href: trainer ? null : undefined }} />
      <Tabs.Screen name="progress" options={{ title: 'Pokrok', tabBarIcon: icon('📈'), href: trainer ? null : undefined }} />
      <Tabs.Screen name="calendar" options={{ title: 'Termíny', tabBarIcon: icon('📅') }} />
      <Tabs.Screen name="settings" options={{ title: 'Nastavení', tabBarIcon: icon('⚙️') }} />
    </Tabs>
  );
}
