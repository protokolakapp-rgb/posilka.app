import { useState } from 'react';
import { Button, Card, Chips, Field, Flash, H1, P, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { createProfile, joinTrainer } from '@/lib/data';
import { errorText } from '@/lib/supabase';
import type { Role } from '@/lib/types';

export default function Onboarding() {
  const { session, refreshProfile, signOut } = useAuth();
  const [role, setRole] = useState<Role | null>(null);
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [goal, setGoal] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!session) return;
    if (!role) { setError('Vyber, jestli jsi trenér, nebo klient.'); return; }
    if (!name.trim()) { setError('Vyplň jméno.'); return; }
    setBusy(true); setError(null);
    try {
      await createProfile({
        id: session.user.id, role, name: name.trim(),
        contact: contact.trim() || undefined,
        goal: role === 'client' ? goal.trim() || undefined : undefined,
      });
      if (role === 'client' && code.trim()) {
        try { await joinTrainer(code); }
        catch (e) { setError(`Profil je vytvořený, ale připojení k trenérovi selhalo: ${errorText(e)} Kód můžeš zadat později v Nastavení.`); }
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
      <H1>Vítej v Posilce 👋</H1>
      <P muted style={{ marginBottom: 16 }}>Ještě pár údajů a můžeš začít.</P>
      <Chips
        label="Jsem"
        options={[{ value: 'trainer' as Role, label: '🏋️ Trenér' }, { value: 'client' as Role, label: '💪 Klient' }]}
        value={role}
        onChange={setRole}
      />
      <Flash text={error} kind="bad" />
      <Field label="Jméno a příjmení" value={name} onChangeText={setName} autoComplete="name" />
      <Field label="Kontakt (telefon / e-mail) – nepovinné" value={contact} onChangeText={setContact} />
      {role === 'client' && (
        <Card>
          <Field label="Tvůj cíl" value={goal} onChangeText={setGoal} placeholder="např. Shodit 5 kg, dřep 100 kg" />
          <Field label="Kód trenéra" value={code} onChangeText={t => setCode(t.toUpperCase())} autoCapitalize="characters"
            placeholder="např. K7Q2MP" maxLength={6} />
          <P muted small>Kód ti dá trenér. Když ho zatím nemáš, zadáš ho později v Nastavení.</P>
        </Card>
      )}
      <Button kind="primary" block title="Pokračovat" onPress={submit} loading={busy} style={{ marginTop: 8 }} />
      <Button block title="Odhlásit se" onPress={signOut} style={{ marginTop: 10 }} />
    </Screen>
  );
}
