import { Stack } from 'expo-router';
import { AchievementsProvider } from '@/components/Badges';
import { NotificationsBridge } from '@/components/Notifications';
import { colors, fonts } from '@/theme';

export default function AppLayout() {
  return (
    <AchievementsProvider>
    <NotificationsBridge />
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.ink,
        headerTitleStyle: { fontFamily: fonts.display, fontSize: 20 },
        headerShadowVisible: false,
        headerBackTitle: 'Zpět',
        contentStyle: { backgroundColor: colors.bg },
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="client/[id]" options={{ title: 'KLIENT' }} />
      <Stack.Screen name="workout-new" options={{ title: 'ZAPSAT TRÉNINK', presentation: 'modal' }} />
      <Stack.Screen name="session-new" options={{ title: 'TERMÍN', presentation: 'modal' }} />
      <Stack.Screen name="trainer/[id]" options={{ title: '' }} />
      <Stack.Screen name="profile-edit" options={{ title: 'VEŘEJNÝ PROFIL' }} />
      <Stack.Screen name="food-add" options={{ title: 'PŘIDAT JÍDLO', presentation: 'modal' }} />
      <Stack.Screen name="nutrition-goals" options={{ title: 'DENNÍ CÍLE', presentation: 'modal' }} />
      <Stack.Screen name="body" options={{ title: 'TĚLO A CÍL' }} />
      <Stack.Screen name="scan" options={{ title: 'QR KÓD TRENÉRA', presentation: 'modal' }} />
      <Stack.Screen name="badges" options={{ title: 'ODZNAKY' }} />
      <Stack.Screen name="leaderboard" options={{ title: 'ŽEBŘÍČEK' }} />
      <Stack.Screen name="activity" options={{ title: 'AKTIVITA' }} />
      <Stack.Screen name="challenge-new" options={{ title: 'NOVÁ VÝZVA', presentation: 'modal' }} />
    </Stack>
    </AchievementsProvider>
  );
}
