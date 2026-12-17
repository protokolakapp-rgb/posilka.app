import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { requireOptionalNativeModule } from 'expo';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Button, Card, Flash, P, Toggle } from '@/components/ui';
import { gymDoorSet, gymDoorSettings, gymSelfCheckinOn, type CheckinResult } from '@/lib/clubs';
import { useLoad } from '@/lib/data';
import { fmtDate } from '@/lib/format';
import { tn, tx } from '@/lib/i18n';
import { errorText } from '@/lib/supabase';
import { colors, fonts } from '@/theme';

const keepAwake = requireOptionalNativeModule<{ activate(tag: string): Promise<void>; deactivate(tag: string): Promise<void> }>('ExpoKeepAwake');
/** Displej u vstupu nezhasne, dokud je obrazovka otevřená */
export function useKeepAwake(tag: string) {
  useEffect(() => {
    try { void keepAwake?.activate(tag)?.catch(() => {}); } catch { /* web */ }
    return () => { try { void keepAwake?.deactivate(tag)?.catch(() => {}); } catch { /* web */ } };
  }, [tag]);
}

/** Ukončit celoobrazovkový režim: první klepnutí se zeptá, druhé zavře */
export function ExitButton({ label }: { label: string }) {
  const [sure, setSure] = useState(false);
  useEffect(() => { if (!sure) return; const t = setTimeout(() => setSure(false), 4000); return () => clearTimeout(t); }, [sure]);
  return (
    <Pressable onPress={() => (sure ? (router.canGoBack() ? router.back() : router.replace('/')) : setSure(true))} accessibilityRole="button"
      accessibilityLabel={label} testID="door-exit" hitSlop={8}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 20,
        backgroundColor: sure ? colors.bad : 'rgba(0,0,0,0.35)' }}>
      <Ionicons name="close" size={20} color="#FFFFFF" />
      {sure && <Text style={{ color: '#FFFFFF', fontFamily: fonts.bodySemi, fontSize: 14 }}>{tx('Klepni znovu pro ukončení')}</Text>}
    </Pressable>
  );
}

/** Velký výsledek vstupu pro samoobsluhu (kiosk i telefon člena): jen křestní jméno, permanentka, co dělat */
export function SelfResult({ r }: { r: CheckinResult }) {
  const ok = r.result === 'ok', again = r.result === 'again';
  const bg = ok ? colors.ok : again ? colors.accent : colors.bad;
  const first = (r.name ?? '').split(' ')[0];
  const pass = r.pass;
  return (
    <View testID="self-result" style={{ backgroundColor: bg, borderRadius: 24, padding: 24, alignItems: 'center', gap: 8 }}>
      <Ionicons name={ok ? 'checkmark-circle' : again ? 'time' : 'alert-circle'} size={72} color="#FFFFFF" />
      <Text style={{ color: '#FFFFFF', fontFamily: fonts.displayBold, fontSize: 34, textAlign: 'center' }}>
        {ok ? tx('Vítej, {name}!', { name: first }) : again ? tx('Už jsi zapsaný/á ✓') : tx('Zastav se na recepci')}
      </Text>
      <Text style={{ color: '#FFFFFF', fontFamily: fonts.body, fontSize: 17, textAlign: 'center' }}>
        {ok && pass ? (pass.kind === 'entries'
            ? tn(pass.entries_left ?? 0, 'Zbývá {n} vstup|Zbývají {n} vstupy|Zbývá {n} vstupů')
            : tx('Permanentka platí do {d}', { d: pass.valid_until ? fmtDate(pass.valid_until) : '–' }))
          : again ? tx('Vstup se počítá jednou za 10 minut.')
          : tx('Nemáš platnou permanentku, vstup se nezapsal.')}
      </Text>
    </View>
  );
}

/** Moje posilovna → Členové: samoobslužný vstup (kiosk s čtečkou karet, kód u dveří) */
export function DoorCard({ gymId }: { gymId: string }) {
  const { data, reload } = useLoad(() => gymDoorSettings(gymId).catch(() => null), [gymId]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!data) return null;
  return (
    <Card style={{ marginTop: 12 }}>
      <View testID="door-card">
        <P bold>{tx('Samoobslužný vstup')}</P>
        <P small muted style={{ marginBottom: 8 }}>{tx('Tablet nebo starý telefon u vstupu, přihlášený někým z týmu. Vstup se zapíše jen s platnou permanentkou, jinak člověk uvidí „Zastav se na recepci“.')}</P>
        <Button title={tx('Kiosk: čtečka členských karet')} onPress={() => router.push({ pathname: '/gym-kiosk/[id]', params: { id: gymId } })}
          style={{ alignSelf: 'flex-start', marginBottom: 10 }} />
        {data.can_edit
          ? <Toggle label={tx('Vstup kódem u dveří')} hint={tx('Tablet ukazuje QR, který se mění každých 30 s. Člen ho naskenuje svým telefonem v Posilce.')}
              value={data.self_checkin} onChange={async v => { setBusy(true); setErr(null); try { await gymDoorSet(gymId, v); reload(); } catch (e) { setErr(errorText(e)); } finally { setBusy(false); } }} />
          : <P small>{data.self_checkin ? tx('Vstup kódem u dveří je zapnutý.') : tx('Vstup kódem u dveří zapíná majitel nebo správce.')}</P>}
        {data.self_checkin && <>
          <Button kind="primary" title={tx('Ukázat kód na tabletu')} disabled={busy} style={{ alignSelf: 'flex-start', marginTop: 4 }}
            onPress={() => router.push({ pathname: '/gym-door/[id]', params: { id: gymId } })} />
          <P small muted style={{ marginTop: 6 }}>{tn(data.today_self, 'Dnes se sám odbavil {n} člověk.|Dnes se sami odbavili {n} lidé.|Dnes se samo odbavilo {n} lidí.')}</P>
        </>}
        <Flash text={err} kind="bad" />
      </View>
    </Card>
  );
}

/** Členská karta: když má posilovna kód u dveří, tlačítko rovnou na skener */
export function DoorScanButton({ gymId }: { gymId: string }) {
  const { data } = useLoad(() => gymSelfCheckinOn(gymId).catch(() => false), [gymId]);
  if (!data) return null;
  return <View testID="door-scan" style={{ marginTop: 10 }}><Button kind="primary" block title={tx('Naskenovat kód u vstupu')}
    onPress={() => router.push('/scan')} /></View>;
}
