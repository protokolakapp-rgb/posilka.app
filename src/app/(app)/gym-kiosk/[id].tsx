import { CameraView, useCameraPermissions } from 'expo-camera';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ExitButton, SelfResult, useKeepAwake } from '@/components/Door';
import { ModuleOff } from '@/components/ModuleOff';
import { Button, Field, Loading, P } from '@/components/ui';
import { gymKioskCheckin, parseMemberQr, type CheckinResult } from '@/lib/clubs';
import { useLoad } from '@/lib/data';
import { gymDetail } from '@/lib/gyms';
import { tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';
import { errorText } from '@/lib/supabase';
import { colors, fonts } from '@/theme';

/** Kiosk u vstupu: trvale čte členské karty, výsledek na 4 s, pak zase čeká. Zařízení je přihlášené někým z týmu. */
export default function GymKioskScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { on } = useModules();
  const [permission, requestPermission] = useCameraPermissions();
  const gym = useLoad(() => gymDetail(id), [id]);
  const [res, setRes] = useState<CheckinResult | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [manual, setManual] = useState('');
  const handling = useRef(false);
  useKeepAwake('gymKiosk');
  useEffect(() => {
    if (!res && !err) return;
    const t = setTimeout(() => { setRes(null); setErr(null); handling.current = false; }, 4000);
    return () => clearTimeout(t);
  }, [res, err]);
  if (!on.social || !on.clubs) return <ModuleOff text={tx('Účty posiloven teď nejsou zapnuté.')} />;

  async function check(raw: string) {
    const token = parseMemberQr(raw) ?? (/^[0-9a-f]{32}$/.test(raw.trim()) ? raw.trim() : null);
    if (!token) { setErr(tx('Tohle není členská karta z Posilky.')); return; }
    try { setRes(await gymKioskCheckin(id, token)); } catch (e) { setErr(errorText(e)); }
  }
  function onScanned({ data }: { data: string }) {
    if (handling.current) return;
    handling.current = true;
    void check(data);
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bar }} testID="kiosk">
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16 }}>
        <Text style={{ color: colors.onBar, fontFamily: fonts.displayBold, fontSize: 24, flex: 1 }} numberOfLines={1}>{gym.data?.name ?? ''}</Text>
        <ExitButton label={tx('Ukončit kiosk')} />
      </View>
      <View style={{ flex: 1, padding: 16, gap: 16 }}>
        {res ? <SelfResult r={res} />
          : err ? (
            <View testID="kiosk-error" style={{ backgroundColor: colors.bad, borderRadius: 24, padding: 24 }}>
              <Text style={{ color: '#FFFFFF', fontFamily: fonts.displayBold, fontSize: 26, textAlign: 'center' }}>{err}</Text>
            </View>
          ) : <>
            <Text style={{ color: colors.onBar, fontFamily: fonts.displayBold, fontSize: 30, textAlign: 'center' }}>{tx('Přilož QR ze své členské karty')}</Text>
            <P style={{ color: colors.onBar, textAlign: 'center' }}>{tx('Posilka → Karta, jas na maximum, kód před kameru.')}</P>
            {!permission ? <Loading /> : !permission.granted ? (
              <Button kind="primary" title={tx('Povolit fotoaparát')} onPress={requestPermission} />
            ) : (
              <View style={{ flex: 1, minHeight: 260, borderRadius: 24, overflow: 'hidden', borderWidth: 3, borderColor: colors.accent }}>
                <CameraView style={{ flex: 1 }} facing="front" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={onScanned} />
              </View>
            )}
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
              <Field label={tx('Kód karty (když kamera nejde)')} value={manual} onChangeText={setManual} autoCapitalize="none" style={{ flex: 1 }} />
              <Button title={tx('Zapsat')} disabled={!manual.trim()} style={{ marginBottom: 14 }}
                onPress={() => { const v = manual; setManual(''); handling.current = true; void check(v); }} />
            </View>
          </>}
      </View>
    </SafeAreaView>
  );
}
