import { router } from 'expo-router';
import { useState } from 'react';
import { tx } from '@/lib/i18n';
import { errorText, supabase } from '@/lib/supabase';
import { Button, Buttons, Field, Flash } from './ui';

/** Nastavení → Účet: změna hesla (přihlášený uživatel, staré heslo Supabase nevyžaduje) a odkaz na zásady */
export function ChangePassword() {
  const [open, setOpen] = useState(false);
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; kind: 'ok' | 'bad' } | null>(null);

  async function save() {
    if (p1.length < 6) { setMsg({ text: tx('Heslo musí mít aspoň 6 znaků.'), kind: 'bad' }); return; }
    if (p1 !== p2) { setMsg({ text: tx('Hesla se neshodují.'), kind: 'bad' }); return; }
    setBusy(true); setMsg(null);
    try {
      const { error } = await supabase.auth.updateUser({ password: p1 });
      if (error) throw error;
      setP1(''); setP2(''); setOpen(false);
      setMsg({ text: tx('Heslo je změněné ✓'), kind: 'ok' });
    } catch (e) { setMsg({ text: errorText(e), kind: 'bad' }); } finally { setBusy(false); }
  }

  return <>
    <Flash text={msg?.text ?? null} kind={msg?.kind} />
    {open ? <>
      <Field label={tx('Nové heslo')} value={p1} onChangeText={setP1} secureTextEntry autoComplete="new-password" placeholder={tx('aspoň 6 znaků')} />
      <Field label={tx('Nové heslo znovu')} value={p2} onChangeText={setP2} secureTextEntry autoComplete="new-password" onSubmitEditing={save} />
      <Buttons>
        <Button kind="primary" title={tx('Uložit nové heslo')} onPress={save} loading={busy} />
        <Button title={tx('Zrušit')} onPress={() => { setOpen(false); setP1(''); setP2(''); setMsg(null); }} />
      </Buttons>
    </> : (
      <Buttons>
        <Button title={tx('Změnit heslo')} onPress={() => { setOpen(true); setMsg(null); }} />
        <Button title={tx('Ochrana osobních údajů')} onPress={() => router.push('/privacy')} />
      </Buttons>
    )}
  </>;
}
