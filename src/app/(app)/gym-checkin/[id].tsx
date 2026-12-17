import { CameraView, useCameraPermissions } from 'expo-camera';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { PersonLine } from '@/components/Members';
import { ModuleOff } from '@/components/ModuleOff';
import { Button, Field, H2, Loading, P, Screen } from '@/components/ui';
import { gymCheckin, gymVisitsToday, parseMemberQr, type CheckinResult } from '@/lib/clubs';
import { useLoad } from '@/lib/data';
import { fmtDate, fmtTime } from '@/lib/format';
import { tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';
import { errorText } from '@/lib/supabase';
import { card, colors, fonts } from '@/theme';
import { MemberRewardsBox } from '@/components/Rewards';

/** Recepce: načtení členské karty fotoaparátem → kdo to je a jakou má permanentku (vstup se zapíše a odečte) */
export default function GymCheckinScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { on } = useModules();
  const [permission, requestPermission] = useCameraPermissions();
  const visits = useLoad(() => gymVisitsToday(id), [id]);
  const [res, setRes] = useState<CheckinResult | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [manual, setManual] = useState('');
  const handling = useRef(false);
  if (!on.social || !on.clubs) return <ModuleOff text={tx('Účty posiloven teď nejsou zapnuté.')} />;

  async function check(raw: string) {
    const token = parseMemberQr(raw) ?? (/^[0-9a-f]{32}$/.test(raw.trim()) ? raw.trim() : null);
    if (!token) { setErr(tx('Tohle není členská karta z Posilky.')); setRes(null); return; }
    setBusy(true); setErr(null);
    try { setRes(await gymCheckin(id, { token })); visits.reload(); }
    catch (e) { setErr(errorText(e)); setRes(null); }
    finally { setBusy(false); }
  }
  function onScanned({ data }: { data: string }) {
    if (handling.current) return;
    handling.current = true;
    check(data).finally(() => setTimeout(() => { handling.current = false; }, 2500));
  }
  const tone = res ? (res.result === 'ok' ? colors.ok : res.result === 'again' ? colors.accent : colors.bad) : colors.line;

  return (
    <Screen edges={['bottom']} onRefresh={visits.reload}>
      <Button small title={tx('Kiosk u vstupu (čtečka bez obsluhy)')} style={{ alignSelf: 'flex-start', marginBottom: 10 }}
        onPress={() => router.push({ pathname: '/gym-kiosk/[id]', params: { id } })} />
      {!permission ? <Loading /> : !permission.granted ? (
        <View style={{ ...card, padding: 16, gap: 10 }}>
          <P bold>{tx('Posilka potřebuje přístup k fotoaparátu.')}</P>
          <Button kind="primary" title={tx('Povolit fotoaparát')} onPress={requestPermission} />
        </View>
      ) : (
        <View style={{ ...card, aspectRatio: 1.3, overflow: 'hidden', backgroundColor: colors.ink }}>
          <CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={busy ? undefined : onScanned} />
        </View>
      )}

      {(res || err) && (
        <View testID="checkin-result" style={{ ...card, padding: 14, marginTop: 12, borderWidth: 3, borderColor: tone }}>
          {res ? <>
            <Text style={{ fontFamily: fonts.displayBold, fontSize: 22, color: tone, marginBottom: 8 }}>
              {res.result === 'ok' ? tx('Vstup OK ✓') : res.result === 'again' ? tx('Už je dnes zapsaný (před chvílí)') : tx('Bez platné permanentky')}
            </Text>
            <PersonLine m={res} />
            <MemberRewardsBox key={`${res.id}${res.last_visit ?? ''}`} gymId={id} userId={res.id} />
            {res.pass && <P style={{ marginTop: 8 }}>
              {res.pass.title} · {res.pass.kind === 'entries' ? tx('zbývá {n} vstupů', { n: res.pass.entries_left ?? 0 }) : tx('platí do {d}', { d: fmtDate(res.pass.valid_until!) })}
              {res.pass.from_gym ? ` · ${tx('z pobočky {name}', { name: res.pass.from_gym })}` : ''}
            </P>}
          </> : <P bold style={{ color: colors.bad }}>{err}</P>}
        </View>
      )}

      <H2>{tx('Kód z karty ručně')}</H2>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
        <Field label={tx('Kód pod QR (32 znaků)')} value={manual} onChangeText={setManual} autoCapitalize="none" style={{ flex: 1, marginBottom: 0 }} />
        <Button title={tx('Načíst')} loading={busy} onPress={() => check(manual)} />
      </View>
      <P small muted style={{ marginTop: 4 }}>{tx('Bez telefonu člena: najdi ho v Členech a dej Zapsat vstup.')}</P>

      <H2>{tx('Dnes přišli')}</H2>
      {(visits.data ?? []).map(v => (
        <View key={`${v.id}${v.at}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 }} testID="visit-today">
          <P small style={{ width: 44 }}>{fmtTime(v.at)}</P>
          <View style={{ flex: 1 }}><PersonLine m={v} sub={v.pass ?? tx('bez permanentky')} /></View>
        </View>
      ))}
      {visits.data && !visits.data.length && <P small muted>{tx('Zatím nikdo.')}</P>}
    </Screen>
  );
}
