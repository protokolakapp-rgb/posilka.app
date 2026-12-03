import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '@/lib/auth';
import { supabaseMissing } from '@/lib/supabase';
import { useStartupUpdate } from '@/lib/updates';
import { colors } from '@/theme';

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <StatusBar style="light" />
        <Gate />
      </AuthProvider>
    </SafeAreaProvider>
  );
}

function Gate() {
  const { initializing, session, profile, profileLoading } = useAuth();
  const update = useStartupUpdate();

  if (supabaseMissing) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, justifyContent: 'center', padding: 24 }}>
        <Text style={{ color: colors.text, fontSize: 22, fontWeight: '800', marginBottom: 8 }}>Chybí napojení na Supabase</Text>
        <Text style={{ color: colors.muted, fontSize: 15, lineHeight: 22 }}>
          Vytvoř soubor .env.local podle .env.example a doplň EXPO_PUBLIC_SUPABASE_URL a
          EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY. Pak spusť znovu „npx expo start --clear“.
        </Text>
      </View>
    );
  }

  if (update === 'downloading' || initializing || (session && !profile && profileLoading)) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: colors.text, fontSize: 32, fontWeight: '900', marginBottom: 16 }}>
          POSIL<Text style={{ color: colors.accent }}>KA</Text>
        </Text>
        <ActivityIndicator color={colors.accent} />
        {update === 'downloading' && <Text style={{ color: colors.muted, marginTop: 12 }}>Stahuji novou verzi…</Text>}
      </View>
    );
  }

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
      <Stack.Protected guard={!session}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
      <Stack.Protected guard={!!session && !profile}>
        <Stack.Screen name="onboarding" />
      </Stack.Protected>
      <Stack.Protected guard={!!session && !!profile}>
        <Stack.Screen name="(app)" />
      </Stack.Protected>
    </Stack>
  );
}
