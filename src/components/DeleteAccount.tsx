import { useState } from 'react';
import { View } from 'react-native';
import { Button, Card, Field, Flash, P } from '@/components/ui';
import { useAuth, useMe } from '@/lib/auth';
import { removeAllMyMedia } from '@/lib/media';
import { tx } from '@/lib/i18n';
import { deleteMyAccount } from '@/lib/social';
import { errorText, supabase } from '@/lib/supabase';

/** Smazání účtu natrvalo (Nastavení, úplně dole). Potvrzení opsáním slova. */
export function DeleteAccount() {
  const { signOut } = useAuth();
  const me = useMe();
  const [open, setOpen] = useState(false);
  const [word, setWord] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const confirmWord = tx('SMAZAT');
  const ok = word.trim().toUpperCase() === confirmWord;

  async function del() {
    setBusy(true); setErr(null);
    try {
      await removeAllMyMedia(me.id).catch(() => {});   // fotky z úložiště (databáze je smazat neumí)
      await deleteMyAccount();
      // účet už neexistuje → odhlásit (když server odmítne, aspoň v telefonu)
      await signOut().catch(() => supabase.auth.signOut({ scope: 'local' }));
    } catch (e) { setErr(errorText(e)); setBusy(false); }
  }

  if (!open) {
    return <Button small kind="bad" title={tx('Smazat účet')} onPress={() => setOpen(true)} style={{ marginTop: 24, alignSelf: 'flex-start' }} />;
  }
  return (
    <Card style={{ marginTop: 24 }}>
      <P bold>{tx('Smazat účet natrvalo?')}</P>
      <P small style={{ marginTop: 4 }}>
        {tx('Smažou se všechny tvoje tréninky, jídlo, váha, odznaky, úkoly, přátelé a profil v komunitě. Vrátit to nejde. Tréninky, které jsi zapsal/a někomu jinému, mu zůstanou.')}
      </P>
      <View style={{ height: 10 }} />
      <Field label={tx('Pro potvrzení napiš {word}', { word: confirmWord })} value={word} onChangeText={setWord} autoCapitalize="characters" autoCorrect={false} />
      <Flash text={err} kind="bad" />
      <Button kind="bad" block title={tx('Smazat účet natrvalo')} disabled={!ok} loading={busy} onPress={del} />
      <Button title={tx('Zrušit')} block onPress={() => { setOpen(false); setWord(''); }} style={{ marginTop: 8 }} />
    </Card>
  );
}
