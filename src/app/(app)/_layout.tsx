import { Stack } from 'expo-router';
import { colors } from '@/theme';

export default function AppLayout() {
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.text,
        headerTitleStyle: { fontWeight: '700' },
        headerShadowVisible: false,
        headerBackTitle: 'Zpět',
        contentStyle: { backgroundColor: colors.bg },
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="client/[id]" options={{ title: 'Klient' }} />
      <Stack.Screen name="workout-new" options={{ title: 'Zapsat trénink', presentation: 'modal' }} />
      <Stack.Screen name="session-new" options={{ title: 'Termín', presentation: 'modal' }} />
    </Stack>
  );
}
