import {
  Barlow_400Regular, Barlow_500Medium, Barlow_600SemiBold,
} from '@expo-google-fonts/barlow';
import {
  BarlowCondensed_600SemiBold, BarlowCondensed_700Bold, BarlowCondensed_800ExtraBold, useFonts,
} from '@expo-google-fonts/barlow-condensed';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '@/lib/auth';
import { supabaseMissing } from '@/lib/supabase';
import { useStartupUpdate } from '@/lib/updates';
import { colors, fonts } from '@/theme';

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    BarlowCondensed_600SemiBold, BarlowCondensed_700Bold, BarlowCondensed_800ExtraBold,
    Barlow_400Regular, Barlow_500Medium, Barlow_600SemiBold,
  });

  useEffect(() => {
    // pozadí pod aplikací (při přechodech a otáčení) ve světlé barvě návrhu C
    SystemUI.setBackgroundColorAsync(colors.bg).catch(() => {});
  }, []);

  return (
    <SafeAreaProvider>
      <AuthProvider>
        <StatusBar style="dark" />
        {/* bez písem by se na chvíli ukázalo systémové; při chybě načtení jede aplikace dál se systémovým */}
        {fontsLoaded || fontError ? <Gate /> : <View style={{ flex: 1, backgroundColor: colors.bg }} />}
      </AuthProvider>
    </SafeAreaProvider>
  );
}

function Logo() {
  return (
    <Text style={{ color: colors.ink, fontFamily: fonts.display, fontSize: 56, lineHeight: 56, textTransform: 'uppercase' }}>
      Posil<Text style={{ color: colors.accent }}>ka</Text>
    </Text>
  );
}

function Gate() {
  const { initializing, session, profile, profileLoading } = useAuth();
  const update = useStartupUpdate();

  if (supabaseMissing) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, justifyContent: 'center', padding: 24 }}>
        <Text style={{ color: colors.ink, fontFamily: fonts.display, fontSize: 28, textTransform: 'uppercase', marginBottom: 8 }}>
          Chybí napojení na Supabase
        </Text>
        <Text style={{ color: colors.muted, fontFamily: fonts.body, fontSize: 15, lineHeight: 22 }}>
          Vytvoř soubor .env.local podle .env.example a doplň EXPO_PUBLIC_SUPABASE_URL a
          EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY. Pak spusť znovu „npx expo start --clear“.
        </Text>
      </View>
    );
  }

  if (update === 'downloading' || initializing || (session && !profile && profileLoading)) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', gap: 16 }}>
        <Logo />
        <ActivityIndicator color={colors.accent} />
        {update === 'downloading' && (
          <Text style={{ color: colors.muted, fontFamily: fonts.displayBold, fontSize: 15, letterSpacing: 1.5, textTransform: 'uppercase' }}>
            Stahuji novou verzi…
          </Text>
        )}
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
