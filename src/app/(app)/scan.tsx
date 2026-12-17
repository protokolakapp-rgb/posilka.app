import { CameraView, useCameraPermissions } from 'expo-camera';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Field, Flash, H2, Loading, P, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { joinTrainer, parseTrainerCode } from '@/lib/data';
import { flashNext } from '@/lib/flash';
import { errorText } from '@/lib/supabase';
import { card, colors, fonts } from '@/theme';
import { tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';
import { parseFriendCode, personByCode } from '@/lib/social';
import { parseDoorQr, parseGymJoin } from '@/lib/clubs';

/** QR kód: přítel (posilka://pritel/…) → jeho profil; trenér (posilka://trener/…) → připojení. Kód jde i opsat. */
export default function Scan() {
  const [permission, requestPermission] = useCameraPermissions();
  const { refreshProfile } = useAuth();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const handling = useRef(false);
  const { on } = useModules();

  async function join(raw: string) {
    const door = on.clubs && on.social ? parseDoorQr(raw) : null;
    if (door) { router.replace({ pathname: '/gym-door-checkin', params: door }); return true; }
    const gc = on.clubs && on.social ? parseGymJoin(raw) : null;
    if (gc) { router.replace({ pathname: '/gym-join', params: { code: gc } }); return true; }
    const fc = on.social ? parseFriendCode(raw) : null;
    if (fc) {
      setBusy(true); setMsg(null);
      try {
        const id = await personByCode(fc);
        router.replace({ pathname: '/person/[id]', params: { id } });
        return true;
      } catch (e) { setMsg(errorText(e)); return false; }
      finally { setBusy(false); }
    }
    const c = on.trainers ? parseTrainerCode(raw) : null;
    if (!c) { setMsg(on.trainers ? tx('Tohle není QR kód z Posilky.') : tx('Tohle není QR kód přítele z Posilky.')); return false; }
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
      <P muted style={{ marginBottom: 12 }}>
        {on.social ? tx('Namiř fotoaparát na QR kód, který ti kamarád ukáže ve své Posilce (Přátelé → Můj profil).')
          : tx('Namiř fotoaparát na QR kód, který ti ukáže trenér ve své Posilce (Profil nebo Klienti).')}
      </P>
      <Flash text={msg} kind="bad" />

      {!permission ? <Loading /> : !permission.granted ? (
        <View style={{ ...card, padding: 16, gap: 10 }}>
          <P bold>{tx('Posilka potřebuje přístup k fotoaparátu.')}</P>
          <Button kind="primary" title={tx('Povolit fotoaparát')} onPress={requestPermission} />
          {!permission.canAskAgain && <P small muted>{tx('Přístup je zakázaný. Povol ho v Nastavení telefonu → Aplikace → Posilka → Oprávnění.')}</P>}
        </View>
      ) : (
        <View style={{ ...card, aspectRatio: 1, overflow: 'hidden', backgroundColor: colors.ink }}>
          <CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={busy ? undefined : onScanned} />
          {busy && (
            <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: colors.accent, padding: 10 }}>
              <Text style={{ fontFamily: fonts.displayBold, fontSize: 18, color: colors.ink }}>{on.social ? tx('Hledám…') : tx('Připojuji…')}</Text>
            </View>
          )}
        </View>
      )}

      <H2>{tx('Nebo opiš kód')}</H2>
      <Field value={code} onChangeText={t => setCode(t.toUpperCase())} autoCapitalize="characters" maxLength={on.social ? 8 : 6}
        placeholder={on.social ? tx('např. K7Q2MPXA') : tx('např. K7Q2MP')} />
      <Button title={on.social ? tx('Najít') : tx('Připojit')} onPress={() => join(code)} loading={busy} block />
    </Screen>
  );
}
