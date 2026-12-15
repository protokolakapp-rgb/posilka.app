import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { HomeRow } from '@/components/HomeRow';
import { Button, Buttons, Card, Empty, Field, Flash, Loading, P } from '@/components/ui';
import { adminTrainerDecide, adminTrainerRequests, useAdmin, type AdminTrainerRequest } from '@/lib/admin';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/data';
import { fmtDate } from '@/lib/format';
import { tn, tx } from '@/lib/i18n';
import { errorText } from '@/lib/supabase';
import { myTrainerState, trainerBecome, trainerStop, trainerVerifyCancel, trainerVerifyRequest } from '@/lib/trainerRole';
import { card, colors, fonts, radius } from '@/theme';

/** Štítek Ověřený trenér (schválil admin) */
export function VerifiedTrainerBadge({ small }: { small?: boolean }) {
  return (
    <View accessibilityLabel={tx('Ověřený trenér')} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start',
      paddingHorizontal: small ? 0 : 8, paddingVertical: small ? 0 : 3, borderRadius: radius.pill, backgroundColor: small ? undefined : colors.accentSoft }}>
      <Ionicons name="shield-checkmark" size={small ? 13 : 15} color={colors.accentInk} />
      <Text style={{ fontFamily: fonts.bodySemi, fontSize: small ? 12 : 13, color: colors.accentInk }}>{tx('Ověřený trenér')}</Text>
    </View>
  );
}

/**
 * Nastavení → Profil → Trenér: stát se trenérem, režim, štítek Ověřený trenér, přestat být trenérem.
 * Jeden účet: tréninky, jídlo, odznaky i přátelé zůstávají; trenér navíc má klienty, kód a veřejný profil.
 */
export function TrainerRoleSection() {
  const { refreshProfile } = useAuth();
  const { mode, setMode, canTrain } = useAdmin();
  const { data: s, reload } = useLoad(myTrainerState, []);
  const [busy, setBusy] = useState<string | null>(null);
  const [armed, setArmed] = useState(false);
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState<{ text: string; kind: 'ok' | 'bad' } | null>(null);
  async function run(key: string, fn: () => Promise<unknown>, ok?: string) {
    setBusy(key); setMsg(null);
    try { await fn(); if (ok) setMsg({ text: ok, kind: 'ok' }); reload(); } catch (e) { setMsg({ text: errorText(e), kind: 'bad' }); }
    finally { setBusy(null); setArmed(false); }
  }
  if (!s) return <Loading />;

  if (!s.trainer) {
    return (
      <View testID="trainer-role">
        <P small muted>{tx('Trénuješ druhé? Jako trenér máš klienty, píšeš jim plán, domlouváš termíny a vyhlašuješ výzvy. Tvoje vlastní tréninky, jídlo a odznaky zůstávají – mezi sportovcem a trenérem jen přepínáš režim.')}</P>
        <Flash text={msg?.text ?? null} kind={msg?.kind} />
        <Buttons>
          <Button kind="primary" title={tx('Stát se trenérem')} loading={busy === 'become'}
            onPress={() => run('become', async () => { await trainerBecome(); await refreshProfile(); setMode('trainer'); })} />
        </Buttons>
      </View>
    );
  }

  const req = s.request;
  return (
    <View testID="trainer-role">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
        <P bold>{tx('Jsi trenér')}</P>
        {s.verified && <VerifiedTrainerBadge />}
      </View>
      <P small muted>
        {[s.since ? tx('od {d}', { d: fmtDate(s.since) }) : null, tn(s.clients, '{n} klient|{n} klienti|{n} klientů'),
          s.listed ? tx('v seznamu trenérů') : tx('zatím ne v seznamu trenérů')].filter(Boolean).join(' · ')}
      </P>
      <Flash text={msg?.text ?? null} kind={msg?.kind} />
      {canTrain && (
        <HomeRow icon={mode === 'trainer' ? 'barbell' : 'people'} accent={mode !== 'trainer'} testID="trainer-mode-row"
          title={mode === 'trainer' ? tx('Přepnout na Režim Sportovec') : tx('Přepnout na Režim Trenér')}
          sub={mode === 'trainer' ? tx('Tvoje tréninky, jídlo, odznaky a komunita.') : tx('Klienti, termíny, plány a výzvy pro klienty.')}
          onPress={() => setMode(mode === 'trainer' ? 'athlete' : 'trainer')} />
      )}

      {!s.verified && (
        <Card panel style={{ gap: 8, marginTop: 4 }}>
          <P bold>{tx('Štítek Ověřený trenér')}</P>
          {req?.status === 'pending' ? <>
            <P small>{tx('Žádost čeká na schválení (od {d}). Dáme ti vědět upozorněním.', { d: fmtDate(req.created_at) })}</P>
            <Button small title={tx('Zrušit žádost')} loading={busy === 'cancel'} onPress={() => run('cancel', trainerVerifyCancel)} style={{ alignSelf: 'flex-start' }} />
          </> : <>
            {req?.status === 'rejected' && <P small>{tx('Minulá žádost byla zamítnuta{reason}.', { reason: req.reason ? `: ${req.reason}` : '' })}</P>}
            <P small muted>{tx('Klienti uvidí štítek v seznamu trenérů a na tvé stránce. Napiš, jakou máš kvalifikaci – licence, kurzy, praxe, kde trénuješ. Admin se ti může ozvat.')}</P>
            <Field label={tx('Kvalifikace')} value={note} onChangeText={setNote} multiline maxLength={1000}
              placeholder={tx('např. Licence trenéra fitness II. třídy (2019), 5 let praxe ve Fitness Žižkov')} />
            <Button small kind="primary" title={tx('Požádat o ověření')} loading={busy === 'verify'} style={{ alignSelf: 'flex-start' }}
              onPress={() => run('verify', async () => { await trainerVerifyRequest(note); setNote(''); }, tx('Žádost odeslaná. Admin ji projde.'))} />
          </>}
        </Card>
      )}

      <Buttons>
        <Button title={tx('Upravit veřejný profil')} onPress={() => router.push('/profile-edit')} />
        <Button kind={armed ? 'bad' : 'default'} title={armed ? tx('Opravdu přestat být trenérem?') : tx('Přestat být trenérem')} loading={busy === 'stop'}
          onPress={() => (armed ? run('stop', async () => { await trainerStop(); setMode('athlete'); await refreshProfile(); }, tx('Už nejsi trenér. Tvoje tréninky a data zůstávají.')) : setArmed(true))} />
      </Buttons>
      {armed && <P small muted>{s.clients
        ? tn(s.clients, 'Tvůj {n} klient zůstane bez trenéra (jeho data se nesmažou).|Tvoji {n} klienti zůstanou bez trenéra (jejich data se nesmažou).|Tvých {n} klientů zůstane bez trenéra (jejich data se nesmažou).')
        : tx('Zmizíš ze seznamu trenérů a přijdeš o kód a štítek.')}</P>}
    </View>
  );
}

/** Admin → Trenéři: žádosti o štítek Ověřený trenér */
export function AdminTrainerRequests() {
  const { data, error, reload } = useLoad(adminTrainerRequests, []);
  if (error) return <Flash text={errorText(error)} kind="bad" />;
  if (!data) return <Loading />;
  return (
    <View style={{ marginBottom: 16 }} testID="admin-trainers">
      <P small muted style={{ marginBottom: 8 }}>{tx('Žádosti o štítek Ověřený trenér. Projdi kvalifikaci, případně se ozvi na kontakt.')}</P>
      {!data.length && <Empty>{tx('Žádná žádost nečeká.')}</Empty>}
      {data.map(r => <TrainerRequestCard key={r.id} r={r} onDone={reload} />)}
    </View>
  );
}

function TrainerRequestCard({ r, onDone }: { r: AdminTrainerRequest; onDone: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const u = r.user;
  async function decide(ok: boolean) {
    setBusy(ok ? 'ok' : 'no'); setErr(null);
    try { await adminTrainerDecide(r.id, ok, ok ? undefined : reason.trim()); onDone(); } catch (e) { setErr(errorText(e)); setBusy(null); }
  }
  return (
    <View style={{ ...card, padding: 12, marginBottom: 8, gap: 3 }} testID="trainer-request">
      <Text style={{ fontFamily: fonts.displayBold, fontSize: 18, color: colors.ink }}>{u.nick ? `${u.name} (@${u.nick})` : u.name}</Text>
      <P small muted>{[u.city, u.gym, u.experience_years != null ? tn(u.experience_years, '{n} rok praxe|{n} roky praxe|{n} let praxe') : null,
        tn(u.clients, '{n} klient|{n} klienti|{n} klientů'), u.listed ? tx('v seznamu') : tx('mimo seznam')].filter(Boolean).join(' · ')}</P>
      {u.email ? <P small muted>{u.email}</P> : null}
      {r.gyms.length > 0 && <P small muted>{tx('Tým posilovny: {list}', { list: r.gyms.map(g => g.name).join(', ') })}</P>}
      <P style={{ marginTop: 4 }}>{r.note}</P>
      <Flash text={err} kind="bad" />
      {rejecting ? <>
        <Field label={tx('Důvod (uvidí ho žadatel)')} value={reason} onChangeText={setReason} maxLength={300} />
        <Buttons>
          <Button small kind="bad" title={tx('Zamítnout')} loading={busy === 'no'} onPress={() => decide(false)} />
          <Button small title={tx('Zpět')} onPress={() => setRejecting(false)} />
        </Buttons>
      </> : (
        <Buttons>
          <Button small kind="primary" title={tx('Schválit')} loading={busy === 'ok'} onPress={() => decide(true)} />
          <Button small title={tx('Zamítnout…')} onPress={() => setRejecting(true)} />
        </Buttons>
      )}
    </View>
  );
}
