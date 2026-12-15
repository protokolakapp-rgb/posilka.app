import Constants from 'expo-constants';
import { MyGymsSection } from '@/components/Clubs';
import { GymModeRow } from '@/components/GymMode';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { NotifySettings } from '@/components/Notifications';
import { TrainerQr } from '@/components/Trainers';
import { TrainerRoleSection } from '@/components/TrainerRole';
import { WatchPanel } from '@/components/Watch';
import { Button, Buttons, Chips, Card, ErrorBox, Field, Flash, H1, H2, ListEnd, Loading, P, Screen, Tabs } from '@/components/ui';
import { useAuth, useMe } from '@/lib/auth';
import { BODY_GOALS } from '@/lib/needs';
import { getPeople, getProfile, getRequests, joinTrainer, updateMyProfile, useLoad } from '@/lib/data';
import type { Profile, TrainerRequest } from '@/lib/types';
import { useFlash } from '@/lib/flash';
import { errorText } from '@/lib/supabase';
import { versionLabel } from '@/lib/updates';
import { tx } from '@/lib/i18n';
import { LanguagePicker, ThemePicker } from '@/components/Language';
import { fmtNum } from '@/lib/format';
import { DeleteAccount } from '@/components/DeleteAccount';
import { useAdmin } from '@/lib/admin';
import { useModules } from '@/lib/modules';
import { ModuleToggles } from '@/components/Modules';
import { SoundToggles } from '@/components/Sounds';
import { ChangePassword } from '@/components/ChangePassword';

const PARTS = ['profil', 'upozorneni', 'aplikace', 'ucet'] as const;
type Part = typeof PARTS[number];
let lastPart: Part | null = null;
const partLabel = (p: Part) => ({ profil: tx('Profil'), upozorneni: tx('Upozornění'), aplikace: tx('Aplikace'), ucet: tx('Účet') })[p];

export default function Settings() {
  const me = useMe();
  const { session, refreshProfile, signOut } = useAuth();
  const flash = useFlash();
  const { on, app } = useModules();
  const admin = useAdmin();
  const [name, setName] = useState(me.name);
  const [contact, setContact] = useState(me.contact ?? '');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<'profile' | 'join' | null>(null);
  const [msg, setMsg] = useState<{ text: string; kind: 'ok' | 'bad' } | null>(null);
  // části Nastavení; odkaz /settings?part=aplikace otevře rovnou danou část
  const params = useLocalSearchParams<{ part?: string }>();
  // vybraná část přežije přepnutí vzhledu nebo jazyka (celá aplikace se při tom znovu vykreslí)
  const [sel, setSel] = useState<{ from: string | undefined; v: Part } | null>(() => (lastPart && !params.part ? { from: params.part, v: lastPart } : null));
  const part: Part = sel && sel.from === params.part ? sel.v : (PARTS as readonly string[]).includes(params.part ?? '') ? params.part as Part : 'profil';
  const { data, error, loading, reload } = useLoad(async () => {
    // trenér a žádosti jen se zapnutým modulem Trenéři
    const [people, requests, fresh] = await Promise.all([
      on.trainers ? getPeople() : Promise.resolve({} as Record<string, Profile>),
      on.trainers ? getRequests() : Promise.resolve([] as TrainerRequest[]),
      getProfile(me.id),
    ]);
    return { people, requests, fresh };
  }, [me.id, me.trainer_id, on.trainers]);
  const trainerId = data?.fresh?.trainer_id ?? me.trainer_id;
  const trainer = trainerId ? data?.people[trainerId] : null;
  const pending = data?.requests.filter(r => r.status === 'pending') ?? [];

  async function saveProfile() {
    if (!name.trim()) { setMsg({ text: tx('Jméno nesmí být prázdné.'), kind: 'bad' }); return; }
    setBusy('profile'); setMsg(null);
    try {
      await updateMyProfile(me.id, { name: name.trim(), contact: contact.trim() || null });
      await refreshProfile();
      setMsg({ text: tx('Profil uložen ✓'), kind: 'ok' });
    } catch (e) { setMsg({ text: errorText(e), kind: 'bad' }); }
    finally { setBusy(null); }
  }

  async function join() {
    if (code.trim().length < 6) { setMsg({ text: tx('Kód má 6 znaků.'), kind: 'bad' }); return; }
    setBusy('join'); setMsg(null);
    try {
      const trainerName = await joinTrainer(code);
      await refreshProfile();
      setCode('');
      setMsg({ text: tx('Připojeno k trenérovi {trainerName} ✓', { trainerName: trainerName }), kind: 'ok' });
      reload();
    } catch (e) { setMsg({ text: errorText(e), kind: 'bad' }); }
    finally { setBusy(null); }
  }

  return (
    <Screen>
      <H1>{me.role === 'trainer' ? tx('Profil') : tx('Nastavení')}</H1>
      <Flash text={flash.msg?.text ?? null} kind={flash.msg?.kind} />
      <Flash text={msg?.text ?? null} kind={msg?.kind} />
      <Tabs options={PARTS.map(k => ({ value: k, label: partLabel(k) }))} value={part} onChange={v => { lastPart = v; setSel({ from: params.part, v }); }} />

      {part === 'profil' && <>
      {on.trainers && <><H2>{tx('Role trenéra')}</H2><TrainerRoleSection /></>}
      {me.role === 'trainer' ? <>
        <H2>{tx('Veřejný profil')}</H2>
        <P small muted>
          {data?.fresh?.listed ? tx('Jsi v seznamu trenérů – klienti tě najdou a pošlou žádost.') : tx('Zatím nejsi v seznamu trenérů.')}
        </P>
        <Buttons>
          <Button kind="primary" title={tx('Upravit veřejný profil')} onPress={() => router.push('/profile-edit')} />
          <Button title={tx('Náhled')} onPress={() => router.push({ pathname: '/trainer/[id]', params: { id: me.id } })} />
        </Buttons>

        {me.trainer_code ? <>
          <H2>{tx('QR kód pro klienty')}</H2>
          <P small muted style={{ marginBottom: 12 }}>{tx('Klient v Posilce klepne na „Naskenovat QR“ a hned je tvůj klient.')}</P>
          <TrainerQr code={me.trainer_code} />
        </> : null}
      </> : on.trainers && <>
        <H2>{tx('Můj trenér')}</H2>
        {error ? <ErrorBox error={error} onRetry={reload} /> : null}
        {loading && !data ? <Loading /> : <>
          {trainer ? (
            <Card onPress={() => router.push({ pathname: '/trainer/[id]', params: { id: trainer.id } })}>
              <P bold style={{ fontSize: 18 }}>{trainer.name}</P>
              {trainer.contact ? <P muted small>{trainer.contact}</P> : null}
            </Card>
          ) : <P muted small>{tx('Zatím nemáš trenéra.')}</P>}
          {pending.length > 0 && (
            <P small bold style={{ marginTop: 6 }}>{tx('Čekající žádosti: {n} – trenér je ještě neschválil.', { n: pending.length })}</P>
          )}
          <Buttons>
            <Button kind="primary" title={tx('Najít trenéra')} onPress={() => router.push('/trainers')} />
            <Button title={tx('Naskenovat QR')} onPress={() => router.push('/scan')} />
          </Buttons>
          <Field label={trainer ? tx('Přejít k jinému trenérovi kódem') : tx('Nebo zadej kód trenéra')} value={code}
            onChangeText={t => setCode(t.toUpperCase())} autoCapitalize="characters" maxLength={6}
            placeholder={tx('např. K7Q2MP')} style={{ marginTop: 14 }} />
          <Button title={tx('Připojit kódem')} onPress={join} loading={busy === 'join'} block />
        </>}
      </>}

      {on.clubs && on.social && <><H2>{tx('Posilovna nebo dojo')}</H2><GymModeRow /><MyGymsSection /></>}

      {me.role === 'client' && <>
        <H2>{tx('Tělo a cíl')}</H2>
        <P small muted>
          {data?.fresh?.height_cm && data.fresh.body_goal
            ? [`${data.fresh.height_cm} cm`, BODY_GOALS.find(g => g.key === data.fresh?.body_goal)?.label,
              data.fresh.target_weight != null && tx('cílová váha {p0} kg', { p0: fmtNum(Number(data.fresh.target_weight)) })].filter(Boolean).join(' · ')
            : tx('Výška, váha a cíl – podle nich spočítáme, kolik čeho máš denně sníst.')}
        </P>
        <Buttons><Button title={tx('Tělo a cíl')} onPress={() => router.push('/body')} /></Buttons>

        {on.sports && <>
          <H2>{tx('Bojové sporty')}</H2>
          <P small muted>{tx('Pásky a stupně na profil a kolový časovač na trénink.')}</P>
          <Buttons>
            <Button title={tx('Pásky')} onPress={() => router.push('/belts')} />
            <Button title={tx('Kolový časovač')} onPress={() => router.push('/round-timer')} />
          </Buttons>
        </>}

        {on.gamification && <>
          <H2>{tx('Odznaky')}</H2>
          <P small muted>{on.trainers ? tx('Odznaky za pravidelný trénink, termíny, jídlo a vodu.') : tx('Odznaky za pravidelný trénink, jídlo a vodu.')}</P>
          <Buttons>
            <Button kind="primary" title={tx('Moje odznaky')} onPress={() => router.push('/badges')} />
            {on.trainers && <Button title={me.leaderboard_opt_in ? tx('Žebříček') : tx('Žebříček (vypnutý)')} onPress={() => router.push('/leaderboard')} />}
          </Buttons>
        </>}
      </>}
      {me.role === 'trainer' && on.gamification && <>
        <H2>{tx('Odznaky')}</H2>
        <P small muted>{tx('Trenérské odznaky: Mentor, Plný kalendář, Vizitka, Hybatel.')}</P>
        <Buttons><Button kind="primary" title={tx('Moje odznaky')} onPress={() => router.push('/badges')} /></Buttons>
      </>}

      {me.role === 'client' && on.social && <>
        <H2>{tx('Přátelé')}</H2>
        <P small muted>
          {me.nick ? tx('V komunitě jsi jako @{nick}. Kdo co uvidí, nastavíš v profilu.', { nick: me.nick }) : tx('Přidej si kamarády a koukni na jejich rekordy a odznaky.')}
        </P>
        <Buttons>
          <Button kind="primary" title={tx('Přátelé')} onPress={() => router.push('/friends')} />
          {me.nick ? <Button title={tx('Profil a soukromí')} onPress={() => router.push('/social-profile')} /> : null}
        </Buttons>
      </>}

      </>}

      {part === 'aplikace' && (admin.level || admin.canTrain || admin.gyms.length > 0) && <>
        <H2>{tx('Režim')}</H2>
        <Chips options={[{ value: 'athlete' as const, label: tx('Sportovec') },
          ...(admin.canTrain ? [{ value: 'trainer' as const, label: tx('Trenér') }] : []),
          ...(admin.gyms.length ? [{ value: 'gym' as const, label: tx('Posilovna') }] : []),
          ...(admin.level ? [{ value: 'admin' as const, label: admin.level === 'owner' ? tx('Hlavní admin') : tx('Admin') }] : [])]}
          value={admin.mode} onChange={admin.setMode} />
        <P small muted style={{ marginTop: -4 }}>
          {admin.mode === 'admin' ? tx('Dole přibyla záložka Admin: přehled, nahlášení, uživatelé, sezóny{owner}.', { owner: admin.level === 'owner' ? tx(' a moduly') : '' })
            : admin.mode === 'trainer' ? tx('Režim Trenér: klienti, termíny, plány a výzvy. Vlastní tréninky máš v Režimu Sportovec.')
            : admin.mode === 'gym' ? tx('Režim Posilovna: přehled pro recepci, členové a rozvrh. Vlastní tréninky máš v Režimu Sportovec.')
            : admin.level ? tx('Aplikace vypadá jako u ostatních. Přepni na Admin pro správu.') : admin.canTrain ? tx('Tvoje tréninky, jídlo, odznaky a komunita. Klienty máš v Režimu Trenér.')
            : tx('Tvoje tréninky, jídlo, odznaky a komunita. Posilovnu spravuješ v Režimu Posilovna.')}
        </P>
      </>}

      {part === 'upozorneni' && <>
        <H2>{tx('Upozornění')}</H2>
        <NotifySettings me={me} />

        {me.role === 'client' && <>
          <H2>{tx('Hodinky')}</H2>
          <WatchPanel clientId={me.id} />
          <Buttons><Button title={tx('Aktivita z hodinek')} onPress={() => router.push('/activity')} /></Buttons>
        </>}
      </>}

      {part === 'aplikace' && <>
      {me.role === 'client' && (app.gamification || app.social || app.shop) && <>
        <H2>{tx('Části aplikace')}</H2>
        <ModuleToggles />
      </>}

      <H2>{tx('Vzhled a jazyk')}</H2>
      <ThemePicker />
      <LanguagePicker />

      <H2>{tx('Zvuky')}</H2>
      <SoundToggles />
      </>}

      {part === 'ucet' && <>
      <H2>{tx('Účet')}</H2>
      <Field label={tx('Jméno')} value={name} onChangeText={setName} />
      {/* kontakt a role mají smysl jen pro trenéry a jejich klienty */}
      {on.trainers && <Field label={tx('Kontakt')} value={contact} onChangeText={setContact} />}
      <P muted small style={{ marginBottom: 10 }}>
        {tx('Přihlášen/a jako {email}', { email: session?.user.email })}{on.trainers ? ` · ${me.role === 'trainer' ? tx('trenér') : tx('klient')}` : ''}
      </P>
      <Button title={tx('Uložit')} onPress={saveProfile} loading={busy === 'profile'} block />
      <ListEnd />
      <ChangePassword />

      <Button kind="bad" title={tx('Odhlásit se')} onPress={signOut} block style={{ marginTop: 16 }} />
      <DeleteAccount />
      </>}
      <P muted small style={{ marginTop: 16 }}>Posilka {Constants.expoConfig?.version ?? ''} · {versionLabel()}</P>
    </Screen>
  );
}
