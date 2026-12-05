import { CameraView, useCameraPermissions } from 'expo-camera';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Field, Flash, H2, Loading, P, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { joinTrainer, parseTrainerCode } from '@/lib/data';
import { flashNext } from '@/lib/flash';
import { errorText } from '@/lib/supabase';
import { colors, fonts } from '@/theme';
import { tx } from '@/lib/i18n';

/** Připojení k trenérovi naskenováním jeho QR kódu (nebo opsáním kódu). */
export default function Scan() {
  const [permission, requestPermission] = useCameraPermissions();
  const { refreshProfile } = useAuth();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const handling = useRef(false);

  async function join(raw: string) {
    const c = parseTrainerCode(raw);
    if (!c) { setMsg(tx('Tohle není QR kód trenéra z Posilky.')); return false; }
    setBusy(true); setMsg(null);
    try {
      const name = await joinTrainer(c);
      await refreshProfile();
      flashNext(tx('Připojeno k trenérovi {name} ✓', { name: name }));
      router.back();
      return true;
    } catch (e) {
      setMsg(errorText(e));
      return false;
    } finally { setBusy(false); }
  }

  function onScanned({ data }: { data: string }) {
    if (handling.current) return;
    handling.current = true;
    join(data).then(ok => {
      // po chybě chvíli počkat, ať se stejný kód nenačítá pořád dokola
      if (!ok) setTimeout(() => { handling.current = false; }, 2500);
    });
  }

  return (
    <Screen edges={['bottom']}>
      <P muted style={{ marginBottom: 12 }}>{tx('Namiř fotoaparát na QR kód, který ti ukáže trenér ve své Posilce (Profil nebo Klienti).')}</P>
      <Flash text={msg} kind="bad" />

      {!permission ? <Loading /> : !permission.granted ? (
        <View style={{ borderWidth: 3, borderColor: colors.ink, padding: 16, gap: 10 }}>
          <P bold>{tx('Posilka potřebuje přístup k fotoaparátu.')}</P>
          <Button kind="primary" title={tx('Povolit fotoaparát')} onPress={requestPermission} />
          {!permission.canAskAgain && <P small muted>{tx('Přístup je zakázaný. Povol ho v Nastavení telefonu → Aplikace → Posilka → Oprávnění.')}</P>}
        </View>
      ) : (
        <View style={{ borderWidth: 3, borderColor: colors.ink, aspectRatio: 1, overflow: 'hidden', backgroundColor: colors.ink }}>
          <CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={busy ? undefined : onScanned} />
          {busy && (
            <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: colors.accent, padding: 10 }}>
              <Text style={{ fontFamily: fonts.display, fontSize: 18, color: colors.ink, textTransform: 'uppercase' }}>{tx('Připojuji…')}</Text>
            </View>
          )}
        </View>
      )}

      <H2>{tx('Nebo opiš kód')}</H2>
      <Field value={code} onChangeText={t => setCode(t.toUpperCase())} autoCapitalize="characters" maxLength={6} placeholder={tx('např. K7Q2MP')} />
      <Button title={tx('Připojit')} onPress={() => join(code)} loading={busy} block />
    </Screen>
  );
}
