import { useState } from 'react';
import { Button, Card, Chips, Field, Flash, H1, P, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { createProfile, joinTrainer } from '@/lib/data';
import { errorText } from '@/lib/supabase';
import type { Role } from '@/lib/types';
import { tx } from '@/lib/i18n';
import { LanguagePicker } from '@/components/Language';
import { useModules } from '@/lib/modules';

export default function Onboarding() {
  const { session, refreshProfile, signOut } = useAuth();
  const { on } = useModules();
  const [picked, setRole] = useState<Role | null>(null);
  // vypnutí trenéři: každý nový účet je sportovec, bez volby role a kódu trenéra
  const role: Role | null = on.trainers ? picked : 'client';
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [goal, setGoal] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!session) return;
    if (!role) { setError(tx('Vyber, jestli jsi trenér, nebo klient.')); return; }
    if (!name.trim()) { setError(tx('Vyplň jméno.')); return; }
    setBusy(true); setError(null);
    try {
      await createProfile({
        id: session.user.id, role, name: name.trim(),
        contact: contact.trim() || undefined,
        goal: role === 'client' ? goal.trim() || undefined : undefined,
      });
      if (on.trainers && role === 'client' && code.trim()) {
        try { await joinTrainer(code); }
        catch (e) { setError(tx('Profil je vytvořený, ale připojení k trenérovi selhalo: {p0} Kód můžeš zadat později v Nastavení.', { p0: errorText(e) })); }
      }
      await refreshProfile();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <H1>{tx('Vítej v Posilce 👋')}</H1>
      <P muted style={{ marginBottom: 16 }}>{tx('Ještě pár údajů a můžeš začít.')}</P>
      <LanguagePicker />
      {on.trainers && <Chips
        label={tx('Jsem')}
        options={[{ value: 'trainer' as Role, label: tx('🏋️ Trenér') }, { value: 'client' as Role, label: tx('💪 Klient') }]}
        value={role}
        onChange={setRole}
      />}
      <Flash text={error} kind="bad" />
      <Field label={tx('Jméno a příjmení')} value={name} onChangeText={setName} autoComplete="name" />
      <Field label={tx('Kontakt (telefon / e-mail) – nepovinné')} value={contact} onChangeText={setContact} />
      {role === 'client' && (
        <Card>
          <Field label={tx('Tvůj cíl')} value={goal} onChangeText={setGoal} placeholder={tx('např. Shodit 5 kg, dřep 100 kg')} />
          {on.trainers && <>
            <Field label={tx('Kód trenéra')} value={code} onChangeText={t => setCode(t.toUpperCase())} autoCapitalize="characters"
              placeholder={tx('např. K7Q2MP')} maxLength={6} />
            <P muted small>{tx('Kód ti dá trenér. Když ho zatím nemáš, zadáš ho později v Nastavení.')}</P>
          </>}
        </Card>
      )}
      <Button kind="primary" block title={tx('Pokračovat')} onPress={submit} loading={busy} style={{ marginTop: 8 }} />
      <Button block title={tx('Odhlásit se')} onPress={signOut} style={{ marginTop: 10 }} />
    </Screen>
  );
}
