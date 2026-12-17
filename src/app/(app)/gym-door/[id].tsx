import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ExitButton, useKeepAwake } from '@/components/Door';
import { ModuleOff } from '@/components/ModuleOff';
import { ErrorBox, Loading } from '@/components/ui';
import { gymDoorCode } from '@/lib/clubs';
import { useLoad } from '@/lib/data';
import { gymDetail } from '@/lib/gyms';
import { tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';
import { colors, fonts } from '@/theme';

/** Tablet u dveří: QR, který se mění každých 30 s; člen ho naskenuje v Posilce (Skenovat). */
export default function GymDoorScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { on } = useModules();
  const gym = useLoad(() => gymDetail(id), [id]);
  const [tick, setTick] = useState(0);
  const code = useLoad(() => gymDoorCode(id), [id, tick]);
  useKeepAwake('gymDoor');
  // nový kód hned, jak ten starý přestane platit (+ malá rezerva na hodiny serveru)
  useEffect(() => {
    if (!code.data) return;
    const t = setTimeout(() => setTick(x => x + 1), (code.data.valid_s + 1) * 1000);
    return () => clearTimeout(t);
  }, [code.data]);
  if (!on.social || !on.clubs) return <ModuleOff text={tx('Účty posiloven teď nejsou zapnuté.')} />;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bar }} testID="door">
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16 }}>
        <Text style={{ color: colors.onBar, fontFamily: fonts.displayBold, fontSize: 24, flex: 1 }} numberOfLines={1}>{gym.data?.name ?? ''}</Text>
        <ExitButton label={tx('Ukončit kód u dveří')} />
      </View>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16, gap: 18 }}>
        <Text style={{ color: colors.onBar, fontFamily: fonts.displayBold, fontSize: 32, textAlign: 'center' }}>{tx('Naskenuj a jdi cvičit')}</Text>
        {code.error && !code.data ? <ErrorBox error={code.error} onRetry={() => setTick(x => x + 1)} />
          : !code.data ? <Loading />
          : (
            <View style={{ backgroundColor: '#FFFFFF', padding: 20, borderRadius: 24 }} testID="door-qr" accessibilityLabel={code.data.url}>
              <QRCode value={code.data.url} size={280} color="#15171A" backgroundColor="#FFFFFF" />
            </View>
          )}
        <Text style={{ color: colors.onBar, fontFamily: fonts.body, fontSize: 18, textAlign: 'center' }}>
          {tx('V Posilce: Karta → Naskenovat kód u vstupu. Kód se každých 30 s mění.')}
        </Text>
      </View>
    </SafeAreaView>
  );
}
