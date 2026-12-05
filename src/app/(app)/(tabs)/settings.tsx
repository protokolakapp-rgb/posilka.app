import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useState } from 'react';
import { NotifySettings } from '@/components/Notifications';
import { TrainerQr } from '@/components/Trainers';
import { WatchPanel } from '@/components/Watch';
import { Button, Buttons, Card, ErrorBox, Field, Flash, H1, H2, ListEnd, Loading, P, Screen } from '@/components/ui';
import { useAuth, useMe } from '@/lib/auth';
import { BODY_GOALS } from '@/lib/needs';
import { getPeople, getProfile, getRequests, joinTrainer, updateMyProfile, useLoad } from '@/lib/data';
import { useFlash } from '@/lib/flash';
import { errorText } from '@/lib/supabase';
import { versionLabel } from '@/lib/updates';

export default function Settings() {
  const me = useMe();
  const { session, refreshProfile, signOut } = useAuth();
  const flash = useFlash();
  const [name, setName] = useState(me.name);
  const [contact, setContact] = useState(me.contact ?? '');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<'profile' | 'join' | null>(null);
  const [msg, setMsg] = useState<{ text: string; kind: 'ok' | 'bad' } | null>(null);
  const { data, error, loading, reload } = useLoad(async () => {
    const [people, requests, fresh] = await Promise.all([getPeople(), getRequests(), getProfile(me.id)]);
    return { people, requests, fresh };
  }, [me.id, me.trainer_id]);
  const trainerId = data?.fresh?.trainer_id ?? me.trainer_id;
  const trainer = trainerId ? data?.people[trainerId] : null;
  const pending = data?.requests.filter(r => r.status === 'pending') ?? [];

  async function saveProfile() {
    if (!name.trim()) { setMsg({ text: 'Jméno nesmí být prázdné.', kind: 'bad' }); return; }
    setBusy('profile'); setMsg(null);
    try {
      await updateMyProfile(me.id, { name: name.trim(), contact: contact.trim() || null });
      await refreshProfile();
      setMsg({ text: 'Profil uložen ✓', kind: 'ok' });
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
      setMsg({ text: `Připojeno k trenérovi ${trainerName} ✓`, kind: 'ok' });
      reload();
    } catch (e) { setMsg({ text: errorText(e), kind: 'bad' }); }
    finally { setBusy(null); }
  }

  return (
    <Screen>
      <H1>{me.role === 'trainer' ? 'Profil' : 'Nastavení'}</H1>
      <Flash text={flash.msg?.text ?? null} kind={flash.msg?.kind} />
      <Flash text={msg?.text ?? null} kind={msg?.kind} />

      {me.role === 'trainer' ? <>
        <H2>Veřejný profil</H2>
        <P small muted>
          {data?.fresh?.listed ? 'Jsi v seznamu trenérů – klienti tě najdou a pošlou žádost.' : 'Zatím nejsi v seznamu trenérů.'}
        </P>
        <Buttons>
          <Button kind="primary" title="Upravit veřejný profil" onPress={() => router.push('/profile-edit')} />
          <Button title="Náhled" onPress={() => router.push({ pathname: '/trainer/[id]', params: { id: me.id } })} />
        </Buttons>

        {me.trainer_code ? <>
          <H2>QR kód pro klienty</H2>
          <P small muted style={{ marginBottom: 12 }}>Klient v Posilce klepne na „Naskenovat QR“ a hned je tvůj klient.</P>
          <TrainerQr code={me.trainer_code} />
        </> : null}
      </> : <>
        <H2>Trenér</H2>
        {error ? <ErrorBox error={error} onRetry={reload} /> : null}
        {loading && !data ? <Loading /> : <>
          {trainer ? (
            <Card onPress={() => router.push({ pathname: '/trainer/[id]', params: { id: trainer.id } })}>
              <P bold style={{ fontSize: 18 }}>{trainer.name}</P>
              {trainer.contact ? <P muted small>{trainer.contact}</P> : null}
            </Card>
          ) : <P muted small>Zatím nemáš trenéra.</P>}
          {pending.length > 0 && (
            <P small bold style={{ marginTop: 6 }}>Čekající žádosti: {pending.length} – trenér je ještě neschválil.</P>
          )}
          <Buttons>
            <Button kind="primary" title="Najít trenéra" onPress={() => router.push('/trainers')} />
            <Button title="Naskenovat QR" onPress={() => router.push('/scan')} />
          </Buttons>
          <Field label={trainer ? 'Přejít k jinému trenérovi kódem' : 'Nebo zadej kód trenéra'} value={code}
            onChangeText={t => setCode(t.toUpperCase())} autoCapitalize="characters" maxLength={6}
            placeholder="např. K7Q2MP" style={{ marginTop: 14 }} />
          <Button title="Připojit kódem" onPress={join} loading={busy === 'join'} block />
        </>}
      </>}

      {me.role === 'client' && <>
        <H2>Tělo a cíl</H2>
        <P small muted>
          {data?.fresh?.height_cm && data.fresh.body_goal
            ? [`${data.fresh.height_cm} cm`, BODY_GOALS.find(g => g.key === data.fresh?.body_goal)?.label,
              data.fresh.target_weight != null && `cílová váha ${String(data.fresh.target_weight).replace('.', ',')} kg`].filter(Boolean).join(' · ')
            : 'Výška, váha a cíl – podle nich spočítáme, kolik čeho máš denně sníst.'}
        </P>
        <Buttons><Button title="Tělo a cíl" onPress={() => router.push('/body')} /></Buttons>

        <H2>Odznaky</H2>
        <P small muted>Odznaky za pravidelný trénink, termíny, jídlo a vodu.</P>
        <Buttons>
          <Button kind="primary" title="Moje odznaky" onPress={() => router.push('/badges')} />
          <Button title={me.leaderboard_opt_in ? 'Žebříček' : 'Žebříček (vypnutý)'} onPress={() => router.push('/leaderboard')} />
        </Buttons>
      </>}
      {me.role === 'trainer' && <>
        <H2>Odznaky</H2>
        <P small muted>Trenérské odznaky: Mentor, Plný kalendář, Vizitka, Hybatel.</P>
        <Buttons><Button kind="primary" title="Moje odznaky" onPress={() => router.push('/badges')} /></Buttons>
      </>}

      <H2>Upozornění</H2>
      <NotifySettings me={me} />

      {me.role === 'client' && <>
        <H2>Hodinky</H2>
        <WatchPanel clientId={me.id} />
        <Buttons><Button title="Aktivita z hodinek" onPress={() => router.push('/activity')} /></Buttons>
      </>}

      <H2>Účet</H2>
      <Field label="Jméno" value={name} onChangeText={setName} />
      <Field label="Kontakt" value={contact} onChangeText={setContact} />
      <P muted small style={{ marginBottom: 10 }}>Přihlášen/a jako {session?.user.email} · {me.role === 'trainer' ? 'trenér' : 'klient'}</P>
      <Button title="Uložit" onPress={saveProfile} loading={busy === 'profile'} block />
      <ListEnd />

      <Button kind="bad" title="Odhlásit se" onPress={signOut} block style={{ marginTop: 16 }} />
      <P muted small style={{ marginTop: 16 }}>Posilka {Constants.expoConfig?.version ?? ''} · {versionLabel()}</P>
    </Screen>
  );
}
