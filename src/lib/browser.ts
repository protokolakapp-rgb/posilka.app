/**
 * Prohlížeč uvnitř aplikace (Chrome Custom Tab / SFSafariViewController přes expo-web-browser, APK ≥ 0.6.1).
 * Stránka vyjede přes aplikaci, nahoře ✕, po zavření je člověk zpět tam, kde byl. Uložená přihlášení, vyplnění karty
 * i ověření platby v bankovní aplikaci fungují (výchozí createTask: prohlížeč přežije přepnutí do banky).
 * Když modul v nainstalovaném APK chybí (starší APK), otevře se odkaz v prohlížeči telefonu jako dřív.
 */
import * as Linking from 'expo-linking';
import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';
import { colors } from '@/theme';

const hasNative = Platform.OS === 'web' || !!requireOptionalNativeModule('ExpoWebBrowser');

export async function openInApp(url: string) {
  if (!hasNative) return Linking.openURL(url);
  try {
    const WebBrowser = await import('expo-web-browser');
    await WebBrowser.openBrowserAsync(url, {
      toolbarColor: colors.bar,
      controlsColor: colors.accent,
      secondaryToolbarColor: colors.bar,
      showTitle: true,
      enableBarCollapsing: true,
      enableDefaultShareMenuItem: false,
    });
  } catch {
    await Linking.openURL(url);
  }
}
