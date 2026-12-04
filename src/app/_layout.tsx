import {
  Barlow_400Regular, Barlow_500Medium, Barlow_600SemiBold,
} from '@expo-google-fonts/barlow';
import {
  BarlowCondensed_600SemiBold, BarlowCondensed_700Bold, BarlowCondensed_800ExtraBold, useFonts,
} from '@expo-google-fonts/barlow-condensed';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect, useState } from 'react';
import * as Updates from 'expo-updates';
import Constants from 'expo-constants';
import { checkPreviousRun } from '@/lib/nativeGuard';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '@/lib/auth';
import { supabaseMissing } from '@/lib/supabase';
import { useStartupUpdate, versionLabel } from '@/lib/updates';
import { reportError } from '@/crashlog';
import type { ErrorBoundaryProps } from 'expo-router';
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
    <GestureHandlerRootView style={{ flex: 1 }}>
    <SafeAreaProvider>
      <AuthProvider>
        <StatusBar style="dark" />
        {/* bez písem by se na chvíli ukázalo systémové; při chybě načtení jede aplikace dál se systémovým */}
        {fontsLoaded || fontError ? <Gate /> : <View style={{ flex: 1, backgroundColor: colors.bg }} />}
      </AuthProvider>
    </SafeAreaProvider>
    </GestureHandlerRootView>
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
  const { initializing, session, profile, profileLoading, loadError } = useAuth();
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
      <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 }}>
        <Logo />
        <ActivityIndicator color={colors.accent} />
        {update === 'downloading' && (
          <Text style={{ color: colors.muted, fontFamily: fonts.displayBold, fontSize: 15, letterSpacing: 1.5, textTransform: 'uppercase' }}>
            Stahuji novou verzi…
          </Text>
        )}
        <SlowStart update={update} />
      </View>
    );
  }

  // přihlášený, ale profil se nepodařilo načíst (síť, server) → ne onboarding, ale chyba s možností zkusit znovu
  if (session && !profile && loadError) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, justifyContent: 'center', padding: 24, gap: 12 }}>
        <Logo />
        <Text style={{ color: colors.ink, fontFamily: fonts.display, fontSize: 26, textTransform: 'uppercase' }}>Nepodařilo se načíst profil</Text>
        <Text style={{ color: colors.muted, fontFamily: fonts.body, fontSize: 15, lineHeight: 22 }}>{loadError}</Text>
        <RescueButtons />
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

/** Po 10 s načítání: co se načítá, verze a záchranná tlačítka (místo nekonečného kolečka) */
function SlowStart({ update }: { update: 'idle' | 'downloading' }) {
  const { stage, loadError } = useAuth();
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 10_000);
    return () => clearTimeout(t);
  }, []);
  if (!slow) return null;
  const what = update === 'downloading' ? 'stahuji novou verzi aplikace'
    : stage === 'session' ? 'načítám přihlášení' : stage === 'profile' ? 'načítám profil' : 'spouštím aplikaci';
  return (
    <View style={{ alignSelf: 'stretch', gap: 8, marginTop: 12 }}>
      <Text style={{ color: colors.ink, fontFamily: fonts.bodySemi, fontSize: 15, textAlign: 'center' }}>
        Načítání trvá nějak dlouho ({what}).
      </Text>
      {loadError && <Text style={{ color: colors.bad, fontFamily: fonts.body, fontSize: 14, textAlign: 'center' }}>{loadError}</Text>}
      <Text style={{ color: colors.muted, fontFamily: fonts.body, fontSize: 13, textAlign: 'center' }}>
        Zkontroluj připojení k internetu. Verze: {versionLabel()}
      </Text>
      <RescueButtons />
    </View>
  );
}

function RescueButtons() {
  const { resetLocal, retry } = useAuth();
  const btn = { borderWidth: 2, borderColor: colors.ink, paddingVertical: 12, alignItems: 'center' as const };
  const label = { fontFamily: fonts.display, fontSize: 18, textTransform: 'uppercase' as const, color: colors.ink };
  return (
    <View style={{ gap: 8, marginTop: 4 }}>
      <Pressable style={btn} accessibilityRole="button" onPress={retry}>
        <Text style={label}>Zkusit znovu</Text>
      </Pressable>
      <Pressable style={btn} accessibilityRole="button" onPress={() => { resetLocal(); }}>
        <Text style={label}>Odhlásit se a přihlásit znovu</Text>
      </Pressable>
    </View>
  );
}

// pojistka nativních částí: pád z minulého spuštění nahlásit a tu část v telefonu vypnout
checkPreviousRun(`${Constants.expoConfig?.version ?? '?'}-${Updates.updateId ?? 'embedded'}`);

/** Chyba při vykreslení kdekoli v aplikaci: ukázat ji (a nahlásit) místo prázdné obrazovky */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => { reportError(error, true, 'render'); }, [error]);
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, justifyContent: 'center', padding: 24, gap: 12 }}>
      <Text style={{ color: colors.ink, fontSize: 28, fontWeight: '800' }}>Něco se pokazilo</Text>
      <Text style={{ color: colors.muted, fontSize: 15, lineHeight: 22 }}>{error.name}: {error.message}</Text>
      <Text style={{ color: colors.muted, fontSize: 13 }}>Chyba se odeslala k opravě. Verze: {versionLabel()}</Text>
      <Pressable onPress={retry} accessibilityRole="button" style={{ borderWidth: 2, borderColor: colors.ink, paddingVertical: 12, alignItems: 'center' }}>
        <Text style={{ color: colors.ink, fontSize: 18, fontWeight: '700' }}>ZKUSIT ZNOVU</Text>
      </Pressable>
    </View>
  );
}
