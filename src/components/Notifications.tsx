import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Buttons, Card, Flash, P, Toggle } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { updateMyProfile, useLoad } from '@/lib/data';
import { getLocal, setLocal } from '@/lib/local';
import { addOpenListener, askPermission, notificationsSupported, openPhoneSettings, permissionState, registerToken } from '@/lib/notifications';
import { KIND_MODULE, NOTIFY_KINDS, prefOn, type NotifyKind } from '@/lib/notifications.types';
import { errorText } from '@/lib/supabase';
import type { Profile } from '@/lib/types';
import { colors, fonts } from '@/theme';
import { tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';

/** Po přihlášení zaregistruje telefon pro push a klepnutím na upozornění otevře správnou obrazovku. */
export function NotificationsBridge() {
  const { profile } = useAuth();
  const id = profile?.id;
  useEffect(() => {
    if (!id) return;
    registerToken();
    return addOpenListener(url => router.push(url as never));
  }, [id]);
  return null;
}

const PROMPT_KEY = 'notify-prompt-dismissed';

/**
 * Nabídka na přehledu, dokud se uživatel o upozorněních nerozhodl (spouštěč: první přehled po přihlášení).
 * Po „Teď ne“ zmizí; zapnout jde kdykoli v Profilu → Upozornění.
 */
export function NotifyPrompt({ role }: { role: 'trainer' | 'client' }) {
  const [hidden, setHidden] = useState(false);
  const [busy, setBusy] = useState(false);
  const { data } = useLoad(async () => ({ perm: await permissionState(), dismissed: (await getLocal(PROMPT_KEY)) === '1' }), []);
  if (!notificationsSupported || hidden || !data || data.dismissed || data.perm !== 'undetermined') return null;

  async function enable() {
    setBusy(true);
    await askPermission();
    setBusy(false);
    setHidden(true);
  }
  async function later() {
    await setLocal(PROMPT_KEY, '1');
    setHidden(true);
  }

  return (
    <Card panel style={{ marginTop: 12 }}>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        <Ionicons name="notifications" size={26} color={colors.ink} />
        <Text style={{ fontFamily: fonts.display, fontSize: 22, textTransform: 'uppercase', color: colors.ink, flex: 1 }}>{tx('Zapni upozornění')}</Text>
      </View>
      <P style={{ marginTop: 6 }}>
        {role === 'trainer'
          ? tx('Dozvíš se hned o nových žádostech, návrzích termínů a o tom, když klient splní výzvu.')
          : tx('Dozvíš se hned o návrzích termínů, pochvalách a nových výzvách od trenéra. V neděli ti připomeneme, když ti chybí trénink do série.')}
      </P>
      <Buttons>
        <Button kind="primary" title={tx('Zapnout')} onPress={enable} loading={busy} />
        <Button title={tx('Teď ne')} onPress={later} />
      </Buttons>
    </Card>
  );
}

/** Profil → Upozornění: povolení v telefonu a co chci dostávat. Volba, na které vše závisí (povolení), je nahoře. */
export function NotifySettings({ me }: { me: Profile }) {
  const { refreshProfile } = useAuth();
  const [prefs, setPrefs] = useState<Record<string, boolean>>(me.notify_prefs ?? {});
  const [err, setErr] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const { data: perm, reload } = useLoad(permissionState, []);
  const { on } = useModules();
  const kinds = NOTIFY_KINDS.filter(k => k.roles.includes(me.role === 'trainer' ? 'trainer' : 'client'))
    .filter(k => { const m = KIND_MODULE[k.key]; return !m || on[m]; })
    // výzvy zatím zakládá jen trenér
    .filter(k => k.key !== 'challenges' || on.trainers);

  async function toggle(k: NotifyKind, v: boolean) {
    const next = { ...prefs, [k]: v };
    setPrefs(next); setErr(null);
    try { await updateMyProfile(me.id, { notify_prefs: next }); await refreshProfile(); }
    catch (e) { setErr(errorText(e)); setPrefs(prefs); }
  }

  async function enable() {
    setAsking(true);
    await askPermission();
    setAsking(false);
    reload();
  }

  return <>
    {!notificationsSupported ? (
      <P small muted>{tx('Upozornění chodí do aplikace v telefonu. Tady si nastavíš, co chceš dostávat.')}</P>
    ) : perm === 'granted' ? (
      <P small bold>{tx('Upozornění jsou v tomto telefonu zapnutá ✓')}</P>
    ) : perm === 'denied' ? <>
      <P small>{tx('Upozornění máš v telefonu vypnutá. Zapni je v nastavení telefonu → Posilka → Oznámení.')}</P>
      <Buttons><Button kind="primary" title={tx('Otevřít nastavení telefonu')} onPress={openPhoneSettings} /></Buttons>
    </> : perm === 'undetermined' ? <>
      <P small>{tx('Upozornění zatím nejsou povolená.')}</P>
      <Buttons><Button kind="primary" title={tx('Zapnout upozornění')} onPress={enable} loading={asking} /></Buttons>
    </> : null}
    <View style={{ marginTop: 8 }}>
      {kinds.map(k => (
        <Toggle key={k.key} label={k.label} hint={k.key === 'badges' && !on.trainers ? tx('nový odznak') : k.hint}
          value={prefOn(prefs, k.key)} onChange={v => toggle(k.key, v)} />
      ))}
    </View>
    <Flash text={err} kind="bad" />
  </>;
}
