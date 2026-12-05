import { useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Chips, Field, Flash, Kicker, P, Screen } from '@/components/ui';
import { errorText, supabase } from '@/lib/supabase';
import { colors, fonts } from '@/theme';
import { tx } from '@/lib/i18n';
import { LanguagePicker } from '@/components/Language';

type Mode = 'in' | 'up';

export default function SignIn() {
  const [mode, setMode] = useState<Mode>('in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; kind: 'ok' | 'bad' } | null>(null);

  async function submit() {
    const e = email.trim();
    if (!e || !password) { setMsg({ text: tx('Vyplň e-mail a heslo.'), kind: 'bad' }); return; }
    setBusy(true); setMsg(null);
    try {
      if (mode === 'in') {
        const { error } = await supabase.auth.signInWithPassword({ email: e, password });
        if (error) throw error;
      } else {
        const { data, error } = await supabase.auth.signUp({ email: e, password });
        if (error) throw error;
        if (!data.session) {
          setMsg({ text: tx('Účet vytvořen. Potvrď e-mail kliknutím na odkaz, který ti přišel, a pak se přihlas.'), kind: 'ok' });
          setMode('in');
        }
      }
    } catch (err) {
      setMsg({ text: errorText(err), kind: 'bad' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Text style={{ color: colors.ink, fontFamily: fonts.display, fontSize: 64, lineHeight: 62, marginTop: 40 }}>POSIL<Text style={{ color: colors.accent }}>KA</Text>
      </Text>
      <Kicker style={{ marginTop: 4 }}>{tx('Sportovní deník trenéra a klienta')}</Kicker>
      <P muted style={{ marginTop: 10, marginBottom: 24 }}>{tx('Tréninky, pokrok a termíny na jednom místě – pro trenéry i jejich klienty.')}</P>

      <Chips
        options={[{ value: 'in' as Mode, label: tx('Přihlášení') }, { value: 'up' as Mode, label: tx('Nový účet') }]}
        value={mode}
        onChange={m => { setMode(m); setMsg(null); }}
      />
      <Flash text={msg?.text ?? null} kind={msg?.kind} />
      <Field label={tx('E-mail')} value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" inputMode="email" />
      <Field label={tx('Heslo')} value={password} onChangeText={setPassword} secureTextEntry autoComplete={mode === 'in' ? 'current-password' : 'new-password'}
        placeholder={mode === 'up' ? tx('aspoň 6 znaků') : undefined} onSubmitEditing={submit} />
      <Button kind="primary" block title={mode === 'in' ? tx('Přihlásit se') : tx('Vytvořit účet')} onPress={submit} loading={busy} />
      <View style={{ marginTop: 28 }}><LanguagePicker /></View>
    </Screen>
  );
}
