import { Text } from 'react-native';
import { useState } from 'react';
import { Button, Card, ErrorBox, Field, Flash, H1, H2, Loading, P, Screen } from '@/components/ui';
import { useAuth, useMe } from '@/lib/auth';
import { getPeople, joinTrainer, updateMyProfile, useLoad } from '@/lib/data';
import { errorText } from '@/lib/supabase';
import { versionLabel } from '@/lib/updates';
import { colors, fonts } from '@/theme';
import Constants from 'expo-constants';

export default function Settings() {
  const me = useMe();
  const { session, refreshProfile, signOut } = useAuth();
  const [name, setName] = useState(me.name);
  const [contact, setContact] = useState(me.contact ?? '');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<'profile' | 'join' | null>(null);
  const [msg, setMsg] = useState<{ text: string; kind: 'ok' | 'bad' } | null>(null);
  const { data: people, error, loading, reload } = useLoad(() => getPeople(), [me.id, me.trainer_id]);
  const trainer = me.trainer_id ? people?.[me.trainer_id] : null;

  async function saveProfile() {
    if (!name.trim()) { setMsg({ text: 'Jméno nesmí být prázdné.', kind: 'bad' }); return; }
    setBusy('profile'); setMsg(null);
    try {
      await updateMyProfile(me.id, { name: name.trim(), contact: contact.trim() || null });
      await refreshProfile();
      setMsg({ text: 'Profil uložen.', kind: 'ok' });
    } catch (e) { setMsg({ text: errorText(e), kind: 'bad' }); }
    finally { setBusy(null); }
  }

  async function join() {
    if (code.trim().length < 6) { setMsg({ text: 'Kód má 6 znaků.', kind: 'bad' }); return; }
    setBusy('join'); setMsg(null);
    try {
      const trainerName = await joinTrainer(code);
      await refreshProfile();
      setCode('');
      setMsg({ text: `Připojeno k trenérovi ${trainerName}.`, kind: 'ok' });
      reload();
    } catch (e) { setMsg({ text: errorText(e), kind: 'bad' }); }
    finally { setBusy(null); }
  }

  return (
    <Screen>
      <H1>Nastavení</H1>
      <Flash text={msg?.text ?? null} kind={msg?.kind} />

      {me.role === 'trainer' ? (
        <Card panel>
          <Text style={{ fontFamily: fonts.display, fontSize: 20, textTransform: 'uppercase', color: colors.ink }}>Tvůj kód trenéra</Text>
          <Text style={{ fontFamily: fonts.display, fontSize: 44, letterSpacing: 6, color: colors.ink, marginVertical: 4 }}>{me.trainer_code}</Text>
          <P small>Klient ho zadá při registraci nebo v Nastavení a pak se ti objeví v seznamu klientů.</P>
        </Card>
      ) : (
        <>
          <H2>Trenér</H2>
          {error ? <ErrorBox error={error} onRetry={reload} /> : null}
          {loading && !people ? <Loading /> : (
            <Card>
              {trainer ? <>
                <P bold>{trainer.name}</P>
                {trainer.contact ? <P muted small>{trainer.contact}</P> : null}
                <P muted small style={{ marginTop: 8 }}>Pro přechod k jinému trenérovi zadej jeho kód:</P>
              </> : <P muted small>Zatím nemáš trenéra. Zadej kód, který ti dal:</P>}
              <Field value={code} onChangeText={t => setCode(t.toUpperCase())} autoCapitalize="characters" maxLength={6}
                placeholder="např. K7Q2MP" style={{ marginTop: 8 }} />
              <Button title="Připojit k trenérovi" onPress={join} loading={busy === 'join'} block />
            </Card>
          )}
        </>
      )}

      <H2>Profil</H2>
      <Card>
        <Field label="Jméno" value={name} onChangeText={setName} />
        <Field label="Kontakt" value={contact} onChangeText={setContact} />
        <P muted small style={{ marginBottom: 10 }}>Přihlášen/a jako {session?.user.email} · {me.role === 'trainer' ? 'trenér' : 'klient'}</P>
        <Button title="Uložit profil" onPress={saveProfile} loading={busy === 'profile'} block />
      </Card>

      <Button kind="bad" title="Odhlásit se" onPress={signOut} block style={{ marginTop: 16 }} />
      <P muted small style={{ marginTop: 16 }}>Posilka {Constants.expoConfig?.version ?? ''} · {versionLabel()}</P>
    </Screen>
  );
}
