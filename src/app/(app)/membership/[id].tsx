import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { MemberCard, MemberConsent, PassList, VisitList } from '@/components/Members';
import { TrialGymRow } from '@/components/Trial';
import { ModuleOff } from '@/components/ModuleOff';
import { Button, Card, ErrorBox, Field, Flash, H1, H2, Loading, P, Screen } from '@/components/ui';
import { useMe } from '@/lib/auth';
import { gymMemberLeave, gymMemberRequest, gymMembership, memberQr } from '@/lib/clubs';
import { useLoad } from '@/lib/data';
import { gymDetail } from '@/lib/gyms';
import { tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';
import { errorText } from '@/lib/supabase';
import { MyRewards } from '@/components/Rewards';
import { DoorScanButton } from '@/components/Door';
import { BranchesRow } from '@/components/Network';

/** Členství v posilovně: přidat se (žádost / kód), čekající žádost, nebo členská karta s permanentkami a návštěvami */
export default function MembershipScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useMe();
  const { on } = useModules();
  const { data, error, reload } = useLoad(async () => {
    const [g, m] = await Promise.all([gymDetail(id), gymMembership(id)]);
    return { g, m };
  }, [id]);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const [msg, setMsg] = useState<{ text: string; kind: 'ok' | 'bad' } | null>(null);
  if (!on.social || !on.clubs) return <ModuleOff text={tx('Účty posiloven teď nejsou zapnuté.')} />;
  if (error) return <Screen edges={['bottom']}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!data) return <Screen edges={['bottom']}><Loading /></Screen>;
  const { g, m } = data;
  async function run(key: string, fn: () => Promise<unknown>, ok?: string) {
    setBusy(key); setMsg(null);
    try { await fn(); if (ok) setMsg({ text: ok, kind: 'ok' }); reload(); } catch (e) { setMsg({ text: errorText(e), kind: 'bad' }); } finally { setBusy(null); }
  }

  if (!m) return <Screen edges={['bottom']}><H1>{g.name}</H1><P muted>{tx('Tahle posilovna zatím členství v Posilce nemá.')}</P></Screen>;

  if (m.status === 'active') {
    return (
      <Screen edges={['bottom']} onRefresh={reload}>
        <MemberCard value={memberQr(m.token!)} name={me.name} gym={g.name} />
        <DoorScanButton gymId={id} />
        <H2>{tx('Permanentky')}</H2>
        <PassList passes={m.passes ?? []} />
        <P small muted>{tx('Permanentky prodává a zapisuje recepce posilovny.')}</P>
        {(m.passes ?? []).some(p => p.network && p.active) && <BranchesRow gymId={id} note={tx('Permanentka do všech poboček platí i tam.')} />}
        <MyRewards gymId={id} />
        <H2>{tx('Návštěvy')}</H2>
        <VisitList visits={m.visits ?? []} />
        <Flash text={msg?.text ?? null} kind={msg?.kind} />
        <Button kind={sure ? 'bad' : 'default'} title={sure ? tx('Opravdu ukončit členství?') : tx('Ukončit členství')} loading={busy === 'leave'}
          style={{ alignSelf: 'flex-start', marginTop: 16 }}
          onPress={() => { if (!sure) { setSure(true); return; } run('leave', () => gymMemberLeave(id), tx('Členství ukončené.')); }} />
      </Screen>
    );
  }

  return (
    <Screen edges={['bottom']} onRefresh={reload}>
      <H1>{g.name}</H1>
      {m.status === 'pending' ? <>
        <Card panel style={{ marginTop: 10 }}>
          <P bold>{tx('Žádost o členství čeká')}</P>
          <P small>{tx('Až ji posilovna přijme, dostaneš upozornění a tady bude tvoje členská karta.')}</P>
        </Card>
        <Button title={tx('Zrušit žádost')} loading={busy === 'leave'} onPress={() => run('leave', () => gymMemberLeave(id))} style={{ alignSelf: 'flex-start', marginTop: 10 }} />
      </> : <>
        <View style={{ marginTop: 8 }}><TrialGymRow gymId={id} /></View>
        <P>{tx('S členstvím máš v telefonu členskou kartu pro vstup, přehled permanentek a návštěv.')}</P>
        <MemberConsent />
        <Button kind="primary" block title={tx('Požádat o členství')} loading={busy === 'req'} style={{ marginTop: 12 }}
          onPress={() => run('req', () => gymMemberRequest(id), tx('Žádost odeslaná. Posilovna ji schválí.'))} />
        <H2>{tx('Mám kód od posilovny')}</H2>
        <P small muted>{tx('S kódem nebo QR z recepce jsi členem hned, bez čekání.')}</P>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
          <Field label={tx('Kód posilovny')} value={code} onChangeText={t => setCode(t.toUpperCase())} autoCapitalize="characters" maxLength={9}
            style={{ flex: 1, marginBottom: 0 }} />
          <Button title={tx('Dál')} disabled={code.replace(/\s/g, '').length < 8} onPress={() => router.push({ pathname: '/gym-join', params: { code: code.replace(/\s/g, '') } })} />
        </View>
        <Button title={tx('Naskenovat QR')} onPress={() => router.push('/scan')} style={{ alignSelf: 'flex-start', marginTop: 10 }} />
      </>}
      <Flash text={msg?.text ?? null} kind={msg?.kind} />
    </Screen>
  );
}
