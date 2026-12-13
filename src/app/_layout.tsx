import {
  Barlow_400Regular, Barlow_500Medium, Barlow_600SemiBold,
} from '@expo-google-fonts/barlow';
import {
  BarlowCondensed_600SemiBold, BarlowCondensed_700Bold, BarlowCondensed_800ExtraBold, useFonts,
} from '@expo-google-fonts/barlow-condensed';
import { Roboto_400Regular } from '@expo-google-fonts/roboto/400Regular';
import { Roboto_500Medium } from '@expo-google-fonts/roboto/500Medium';
import { Roboto_600SemiBold } from '@expo-google-fonts/roboto/600SemiBold';
import { RobotoCondensed_600SemiBold } from '@expo-google-fonts/roboto-condensed/600SemiBold';
import { RobotoCondensed_700Bold } from '@expo-google-fonts/roboto-condensed/700Bold';
import { RobotoCondensed_800ExtraBold } from '@expo-google-fonts/roboto-condensed/800ExtraBold';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect, useState } from 'react';
import * as Updates from 'expo-updates';
import Constants from 'expo-constants';
import { checkPreviousRun } from '@/lib/nativeGuard';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '@/lib/auth';
import { supabaseMissing } from '@/lib/supabase';
import { saveMyLang } from '@/lib/data';
import { useStartupUpdate, versionLabel } from '@/lib/updates';
import { reportError } from '@/crashlog';
import type { ErrorBoundaryProps } from 'expo-router';
import { colors, fonts, isDark, setCyrillicFonts, setDarkColors } from '@/theme';
import { effectiveDark, getTheme, loadTheme, onSystemSchemeChange, onThemeChange, type Theme } from '@/lib/appearance';
import { rebuildStyles } from '@/components/ui';
import { getLang, loadLang, onLangChange, tx, type Lang } from '@/lib/i18n';
import { ModulesProvider } from '@/lib/modules';
import { AdminProvider } from '@/lib/admin';
import { loadSoundPrefs } from '@/lib/sound';

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    BarlowCondensed_600SemiBold, BarlowCondensed_700Bold, BarlowCondensed_800ExtraBold,
    Barlow_400Regular, Barlow_500Medium, Barlow_600SemiBold,
    Roboto_400Regular, Roboto_500Medium, Roboto_600SemiBold,
    RobotoCondensed_600SemiBold, RobotoCondensed_700Bold, RobotoCondensed_800ExtraBold,
  });
  // jazyk (uložený, jinak podle telefonu) a vzhled (světlý / tmavý); změna kteréhokoli překreslí celou aplikaci (key)
  const [lang, setLangState] = useState<Lang | null>(null);
  // klíč kořene: zvolený vzhled + skutečný režim (u „podle telefonu“ se mění se systémem)
  const [theme, setThemeState] = useState<string | null>(null);
  useEffect(() => {
    const applyLang = (l: Lang) => { setCyrillicFonts(l === 'uk' || l === 'ru'); rebuildStyles(); setLangState(l); };
    const applyTheme = (t: Theme) => {
      const dark = effectiveDark(t);
      setDarkColors(dark); rebuildStyles(); setThemeState(`${t}:${dark ? 'dark' : 'light'}`);
      // pozadí pod aplikací (při přechodech a otáčení)
      SystemUI.setBackgroundColorAsync(colors.bg).catch(() => {});
    };
    loadSoundPrefs().catch(() => {});
    // vzhled dřív než jazyk, ať se první obrazovka nevykreslí ve špatných barvách
    loadTheme().then(applyTheme, () => applyTheme('light'))
      .then(() => loadLang()).then(applyLang, () => applyLang(getLang()));
    const off1 = onLangChange(applyLang); const off2 = onThemeChange(applyTheme);
    const off3 = onSystemSchemeChange(() => applyTheme(getTheme()));
    return () => { off1(); off2(); off3(); };
  }, []);

  return (
    <SafeAreaProvider>
      <AuthProvider>
        <StatusBar style={isDark() ? 'light' : 'dark'} />
        {/* bez písem by se na chvíli ukázalo systémové; při chybě načtení jede aplikace dál se systémovým */}
        <ModulesProvider>
          <AdminProvider>
            {(fontsLoaded || fontError) && lang && theme ? <Gate key={`${lang}-${theme}`} /> : <View style={{ flex: 1, backgroundColor: colors.bg }} />}
          </AdminProvider>
        </ModulesProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}

function Logo() {
  return (
    <Text style={{ color: colors.ink, fontFamily: fonts.display, fontSize: 56, lineHeight: 56, textTransform: 'uppercase' }}>Posil<Text style={{ color: colors.accent }}>ka</Text>
    </Text>
  );
}

function Gate() {
  const { initializing, session, profile, profileLoading, loadError } = useAuth();
  // jazyk do profilu (upozornění z databáze přijdou v jazyce příjemce)
  useEffect(() => {
    if (profile && profile.lang !== getLang()) saveMyLang(profile.id, getLang());
  }, [profile]);
  const update = useStartupUpdate();

  if (supabaseMissing) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, justifyContent: 'center', padding: 24 }}>
        <Text style={{ color: colors.ink, fontFamily: fonts.display, fontSize: 28, textTransform: 'uppercase', marginBottom: 8 }}>{tx('Chybí napojení na Supabase')}</Text>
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
          <Text style={{ color: colors.muted, fontFamily: fonts.bodySemi, fontSize: 13, letterSpacing: 1.1, textTransform: 'uppercase' }}>{tx('Stahuji novou verzi…')}</Text>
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
        <Text style={{ color: colors.ink, fontFamily: fonts.display, fontSize: 26, textTransform: 'uppercase' }}>{tx('Nepodařilo se načíst profil')}</Text>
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
      {/* zásady jdou otevřít i bez přihlášení (registrace) */}
      <Stack.Screen name="privacy" options={{
        headerShown: true, headerStyle: { backgroundColor: colors.bg }, headerTintColor: colors.ink,
        headerTitleStyle: { fontFamily: fonts.displayBold, fontSize: 19 }, headerShadowVisible: false, title: tx('OCHRANA ÚDAJŮ'),
      }} />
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
  const what = update === 'downloading' ? tx('stahuji novou verzi aplikace')
    : stage === 'session' ? tx('načítám přihlášení') : stage === 'profile' ? tx('načítám profil') : tx('spouštím aplikaci');
  return (
    <View style={{ alignSelf: 'stretch', gap: 8, marginTop: 12 }}>
      <Text style={{ color: colors.ink, fontFamily: fonts.bodySemi, fontSize: 15, textAlign: 'center' }}>{tx('Načítání trvá nějak dlouho ({what}).', { what })}
      </Text>
      {loadError && <Text style={{ color: colors.bad, fontFamily: fonts.body, fontSize: 14, textAlign: 'center' }}>{loadError}</Text>}
      <Text style={{ color: colors.muted, fontFamily: fonts.body, fontSize: 13, textAlign: 'center' }}>{tx('Zkontroluj připojení k internetu. Verze: {v}', { v: versionLabel() })}
      </Text>
      <RescueButtons />
    </View>
  );
}

function RescueButtons() {
  const { resetLocal, retry } = useAuth();
  const btn = { borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: colors.surface, borderRadius: 12, minHeight: 48, justifyContent: 'center' as const, alignItems: 'center' as const };
  const label = { fontFamily: fonts.bodySemi, fontSize: 15.5, color: colors.ink };
  return (
    <View style={{ gap: 8, marginTop: 4 }}>
      <Pressable style={btn} accessibilityRole="button" onPress={retry}>
        <Text style={label}>{tx('Zkusit znovu')}</Text>
      </Pressable>
      <Pressable style={btn} accessibilityRole="button" onPress={() => { resetLocal(); }}>
        <Text style={label}>{tx('Odhlásit se a přihlásit znovu')}</Text>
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
      <Text style={{ color: colors.ink, fontSize: 28, fontWeight: '800' }}>{tx('Něco se pokazilo')}</Text>
      <Text style={{ color: colors.muted, fontSize: 15, lineHeight: 22 }}>{error.name}: {error.message}</Text>
      <Text style={{ color: colors.muted, fontSize: 13 }}>{tx('Chyba se odeslala k opravě. Verze: {v}', { v: versionLabel() })}</Text>
      <Pressable onPress={retry} accessibilityRole="button" style={{ backgroundColor: colors.ink, borderRadius: 12, minHeight: 48, justifyContent: 'center', alignItems: 'center' }}>
        <Text style={{ color: colors.inverse, fontSize: 16, fontWeight: '600' }}>{tx('ZKUSIT ZNOVU')}</Text>
      </Pressable>
    </View>
  );
}
