import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Button, Chips, Field, Flash, Kicker, P, Screen } from '@/components/ui';
import { LanguagePicker } from '@/components/Language';
import { flashNext } from '@/lib/flash';
import { tx } from '@/lib/i18n';
import { errorText, supabase } from '@/lib/supabase';
import { colors, fonts } from '@/theme';

/**
 * in = přihlášení, up = nový účet, confirm = kód z e-mailu po registraci (když je zapnuté potvrzení e-mailu),
 * reset = zapomenuté heslo (e-mail → kód z e-mailu → nové heslo).
 * Kódy místo odkazů: e-mail jde otevřít kdekoli (i v počítači) a nic se nemusí vracet do aplikace odkazem.
 * Šablony e-mailů v Supabase musí obsahovat {{ .Token }} (návod v README).
 */
type Mode = 'in' | 'up' | 'confirm' | 'reset';

const MIN_PASSWORD = 6;

export default function SignIn() {
  const [mode, setMode] = useState<Mode>('in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);   // reset: kód už odešel
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; kind: 'ok' | 'bad' } | null>(null);

  const e = email.trim().toLowerCase();
  const go = (m: Mode) => { setMode(m); setMsg(null); setCode(''); setSent(false); setPassword2(''); };

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key); setMsg(null);
    try { await fn(); } catch (err) { setMsg({ text: errorText(err), kind: 'bad' }); } finally { setBusy(null); }
  }

  const submit = () => run('submit', async () => {
    if (!e || !password) { setMsg({ text: tx('Vyplň e-mail a heslo.'), kind: 'bad' }); return; }
    if (mode === 'in') {
      const { error } = await supabase.auth.signInWithPassword({ email: e, password });
      if (error && /not confirmed/i.test(error.message)) {
        // účet existuje, jen chybí potvrzení e-mailu → rovnou nabídnout kód
        await supabase.auth.resend({ type: 'signup', email: e });
        setMode('confirm'); setMsg({ text: tx('E-mail ještě není potvrzený. Poslali jsme ti nový kód.'), kind: 'ok' });
        return;
      }
      if (error) throw error;
    } else {
      if (password.length < MIN_PASSWORD) { setMsg({ text: tx('Heslo musí mít aspoň 6 znaků.'), kind: 'bad' }); return; }
      const { data, error } = await supabase.auth.signUp({ email: e, password });
      if (error) throw error;
      if (!data.session) { setMode('confirm'); setMsg({ text: tx('Účet je vytvořený. Poslali jsme ti e-mail s kódem.'), kind: 'ok' }); }
    }
  });

  const confirm = () => run('confirm', async () => {
    if (code.trim().length < 6) { setMsg({ text: tx('Opiš kód z e-mailu.'), kind: 'bad' }); return; }
    const { error } = await supabase.auth.verifyOtp({ email: e, token: code.trim(), type: 'signup' });
    if (error) throw error;
    // přihlášení proběhne samo (Gate přepne do aplikace)
  });

  const sendReset = () => run('send', async () => {
    if (!e) { setMsg({ text: tx('Vyplň e-mail.'), kind: 'bad' }); return; }
    const { error } = await supabase.auth.resetPasswordForEmail(e);
    if (error) throw error;
    setSent(true);
    setMsg({ text: tx('Když u nás účet s tímhle e-mailem je, přijde ti na něj kód.'), kind: 'ok' });
  });

  const setNew = () => run('set', async () => {
    if (code.trim().length < 6) { setMsg({ text: tx('Opiš kód z e-mailu.'), kind: 'bad' }); return; }
    if (password.length < MIN_PASSWORD) { setMsg({ text: tx('Heslo musí mít aspoň 6 znaků.'), kind: 'bad' }); return; }
    if (password !== password2) { setMsg({ text: tx('Hesla se neshodují.'), kind: 'bad' }); return; }
    const { error } = await supabase.auth.verifyOtp({ email: e, token: code.trim(), type: 'recovery' });
    if (error) throw error;
    const { error: e2 } = await supabase.auth.updateUser({ password });
    if (e2) throw e2;
    flashNext(tx('Heslo je změněné ✓'));
  });

  const resend = () => run('resend', async () => {
    const { error } = mode === 'confirm'
      ? await supabase.auth.resend({ type: 'signup', email: e })
      : await supabase.auth.resetPasswordForEmail(e);
    if (error) throw error;
    setMsg({ text: tx('Poslali jsme nový kód.'), kind: 'ok' });
  });

  const link = (label: string, onPress: () => void) => (
    <Pressable onPress={onPress} accessibilityRole="link" hitSlop={8} style={{ alignSelf: 'flex-start', marginTop: 14 }}>
      <Text style={{ fontFamily: fonts.bodySemi, fontSize: 14, color: colors.ink, textDecorationLine: 'underline' }}>{label}</Text>
    </Pressable>
  );
  const codeField = (
    <Field label={tx('Kód z e-mailu')} value={code} onChangeText={t => setCode(t.replace(/\D/g, '').slice(0, 10))} keyboardType="number-pad"
      inputMode="numeric" autoComplete="one-time-code" textContentType="oneTimeCode" placeholder="123456" />
  );

  return (
    <Screen>
      <View style={{ width: 56, height: 56, borderRadius: 16, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center', marginTop: 36, marginBottom: 20 }}>
        <Text style={{ fontFamily: fonts.display, fontSize: 30, lineHeight: 34, color: colors.accent }}>P</Text>
      </View>
      <Text style={{ color: colors.ink, fontFamily: fonts.display, fontSize: 56, lineHeight: 56 }}>POSIL<Text style={{ color: colors.accent }}>KA</Text>
      </Text>
      <Kicker style={{ marginTop: 6 }}>{tx('Sportovní deník')}</Kicker>
      <P muted style={{ marginTop: 12, marginBottom: 28 }}>{tx('Tréninky, jídlo a pokrok na jednom místě – a postava, která roste s tebou.')}</P>

      {mode === 'in' || mode === 'up' ? <>
        <Chips
          options={[{ value: 'in' as Mode, label: tx('Přihlášení') }, { value: 'up' as Mode, label: tx('Nový účet') }]}
          value={mode}
          onChange={go}
        />
        <Flash text={msg?.text ?? null} kind={msg?.kind} />
        <Field label={tx('E-mail')} value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" inputMode="email" />
        <Field label={tx('Heslo')} value={password} onChangeText={setPassword} secureTextEntry autoComplete={mode === 'in' ? 'current-password' : 'new-password'}
          placeholder={mode === 'up' ? tx('aspoň 6 znaků') : undefined} onSubmitEditing={submit} />
        <Button kind="primary" block title={mode === 'in' ? tx('Přihlásit se') : tx('Vytvořit účet')} onPress={submit} loading={busy === 'submit'} />
        {mode === 'in' && link(tx('Zapomenuté heslo?'), () => go('reset'))}
        {mode === 'up' && (
          <P small muted style={{ marginTop: 12 }}>
            {tx('Vytvořením účtu bereš na vědomí, jak zacházíme s tvými údaji:')}{' '}
            <Text onPress={() => router.push('/privacy')} accessibilityRole="link" style={{ textDecorationLine: 'underline', color: colors.ink }}>{tx('Ochrana osobních údajů')}</Text>
          </P>
        )}
      </> : mode === 'confirm' ? <>
        <Text style={{ fontFamily: fonts.displayBold, fontSize: 24, color: colors.ink, marginBottom: 6 }}>{tx('Potvrď e-mail')}</Text>
        <P small muted style={{ marginBottom: 12 }}>{tx('Na {email} jsme poslali kód. Opiš ho sem – e-mail můžeš otevřít třeba v počítači.', { email: e })}</P>
        <Flash text={msg?.text ?? null} kind={msg?.kind} />
        {codeField}
        <Button kind="primary" block title={tx('Potvrdit')} onPress={confirm} loading={busy === 'confirm'} />
        {link(tx('Poslat kód znovu'), resend)}
        {link(tx('Zpět na přihlášení'), () => go('in'))}
      </> : <>
        <Text style={{ fontFamily: fonts.displayBold, fontSize: 24, color: colors.ink, marginBottom: 6 }}>{tx('Nové heslo')}</Text>
        <P small muted style={{ marginBottom: 12 }}>
          {sent ? tx('Opiš kód z e-mailu a zvol si nové heslo.') : tx('Napiš e-mail, se kterým se přihlašuješ. Pošleme ti na něj kód.')}
        </P>
        <Flash text={msg?.text ?? null} kind={msg?.kind} />
        <Field label={tx('E-mail')} value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" inputMode="email" />
        {!sent ? <Button kind="primary" block title={tx('Poslat kód')} onPress={sendReset} loading={busy === 'send'} /> : <>
          {codeField}
          <Field label={tx('Nové heslo')} value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" placeholder={tx('aspoň 6 znaků')} />
          <Field label={tx('Nové heslo znovu')} value={password2} onChangeText={setPassword2} secureTextEntry autoComplete="new-password" onSubmitEditing={setNew} />
          <Button kind="primary" block title={tx('Uložit nové heslo')} onPress={setNew} loading={busy === 'set'} />
          {link(tx('Poslat kód znovu'), resend)}
        </>}
        {link(tx('Zpět na přihlášení'), () => go('in'))}
      </>}
      <View style={{ marginTop: 28 }}><LanguagePicker /></View>
    </Screen>
  );
}
