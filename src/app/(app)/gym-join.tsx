import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { MemberConsent } from '@/components/Members';
import { ModuleOff } from '@/components/ModuleOff';
import { Button, Flash, H1, P, Screen } from '@/components/ui';
import { gymMemberJoinCode } from '@/lib/clubs';
import { tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';
import { errorText } from '@/lib/supabase';

/** Kód nebo QR posilovny → souhlas → členem hned (pak členská karta) */
export default function GymJoinScreen() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const { on } = useModules();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!on.social || !on.clubs) return <ModuleOff text={tx('Účty posiloven teď nejsou zapnuté.')} />;
  async function join() {
    setBusy(true); setErr(null);
    try { const gym = await gymMemberJoinCode(code); router.replace({ pathname: '/membership/[id]', params: { id: gym } }); }
    catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
  }
  return (
    <Screen edges={['bottom']}>
      <H1>{tx('Stát se členem')}</H1>
      <P muted>{tx('Kód posilovny {code}', { code })}</P>
      <MemberConsent />
      <Flash text={err} kind="bad" />
      <Button kind="primary" block title={tx('Souhlasím, chci být členem')} loading={busy} onPress={join} style={{ marginTop: 12 }} />
    </Screen>
  );
}
