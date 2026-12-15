import Ionicons from '@expo/vector-icons/Ionicons';
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { HomeRow } from '@/components/HomeRow';
import { Button, Empty, Field, Flash, Loading, P } from '@/components/ui';
import { openInApp } from '@/lib/browser';
import {
  adminGymClaimDecide, adminGymClaims, aresLookup, gymClaimCancel, myGyms,
  type AdminClaim, type AresResult, type GymOfficial, type GymOfficialState,
} from '@/lib/clubs';
import { useLoad } from '@/lib/data';
import { fmtShort, localDay } from '@/lib/format';
import { gymAddress } from '@/lib/gyms';
import { tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';
import { errorText } from '@/lib/supabase';
import { card, colors, fonts, radius } from '@/theme';

/** Štítek „Ověřeno“ – posilovnu převzal ověřený majitel nebo provozovatel */
export function VerifiedBadge({ small }: { small?: boolean }) {
  return (
    <View accessibilityLabel={tx('Ověřená posilovna')} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start',
      paddingHorizontal: small ? 0 : 8, paddingVertical: small ? 0 : 3, borderRadius: radius.pill, backgroundColor: small ? undefined : colors.accentSoft }}>
      <Ionicons name="shield-checkmark" size={small ? 13 : 15} color={colors.accentInk} />
      <Text style={{ fontFamily: fonts.bodySemi, fontSize: small ? 12 : 13, color: colors.accentInk }}>{tx('Ověřeno')}</Text>
    </View>
  );
}

function LinkRow({ icon, text, onPress }: { icon: keyof typeof Ionicons.glyphMap; text: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="link" style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 5 }}>
      <Ionicons name={icon} size={17} color={colors.accentInk} />
      <Text style={{ fontFamily: fonts.body, fontSize: 15, color: colors.accentInk, flexShrink: 1 }}>{text}</Text>
    </Pressable>
  );
}

const Label = ({ children }: { children: string }) => (
  <Text style={{ fontFamily: fonts.bodySemi, fontSize: 11, letterSpacing: 0.9, textTransform: 'uppercase', color: colors.muted, marginTop: 10, marginBottom: 2 }}>{children}</Text>
);

/** Oficiální údaje ověřené posilovny v detailu (popis, otevírací doba, ceník, kontakty) */
export function OfficialInfo({ o, osmHours, osmWebsite }: { o: GymOfficial; osmHours: string | null; osmWebsite: string | null }) {
  const web = o.website ?? osmWebsite;
  const hours = o.opening_hours ?? osmHours;
  return (
    <View style={{ ...card, padding: 14, marginTop: 14 }} testID="gym-official">
      {o.description ? <P>{o.description}</P> : null}
      {hours ? <><Label>{tx('Otevírací doba')}</Label><P>{hours}</P></> : null}
      {o.prices ? <><Label>{tx('Ceník')}</Label><P>{o.prices}</P></> : null}
      {(o.phone || o.email || web || o.instagram || o.facebook) ? <Label>{tx('Kontakt')}</Label> : null}
      {o.phone ? <LinkRow icon="call" text={o.phone} onPress={() => { Linking.openURL(`tel:${o.phone!.replace(/\s/g, '')}`); }} /> : null}
      {o.email ? <LinkRow icon="mail" text={o.email} onPress={() => { Linking.openURL(`mailto:${o.email}`); }} /> : null}
      {web ? <LinkRow icon="globe-outline" text={web.replace(/^https?:\/\//, '').replace(/\/$/, '')} onPress={() => { openInApp(web); }} /> : null}
      {o.instagram ? <LinkRow icon="logo-instagram" text={`@${o.instagram}`} onPress={() => { openInApp(`https://www.instagram.com/${o.instagram}/`); }} /> : null}
      {o.facebook ? <LinkRow icon="logo-facebook" text={o.facebook.replace(/^https:\/\/(www\.|m\.)?/, '')} onPress={() => { openInApp(o.facebook!); }} /> : null}
      {o.company ? <P small muted style={{ marginTop: 10 }}>{tx('Provozuje {company} · IČO {ico}', { company: o.company, ico: o.ico ?? '' })}</P> : null}
    </View>
  );
}

/** Detail posilovny: správa pro správce, stav žádosti, nebo nabídka převzetí */
export function GymClaimRow({ gymId, s, onChanged }: { gymId: string; s: GymOfficialState; onChanged: () => void }) {
  const [err, setErr] = useState<string | null>(null);
  if (s.my_role === 'owner' || s.my_role === 'manager') {
    return <HomeRow icon="create" accent title={tx('Spravovat posilovnu')} sub={tx('Profil, otevírací doba, ceník a kontakty')}
      onPress={() => router.push({ pathname: '/gym-manage/[id]', params: { id: gymId } })} testID="gym-manage" />;
  }
  if (s.my_claim?.status === 'pending') {
    return <>
      <HomeRow icon="hourglass" title={tx('Tvoje žádost čeká na schválení')} sub={tx('Dáme ti vědět upozorněním. ✕ = žádost zrušit.')} testID="gym-claim-pending"
        onDismiss={() => { setErr(null); gymClaimCancel(s.my_claim!.id).then(onChanged, e => setErr(errorText(e))); }} />
      <Flash text={err} kind="bad" />
    </>;
  }
  if (!s.can_claim) return null;
  const rejected = s.my_claim?.status === 'rejected';
  return (
    <HomeRow icon="business" title={rejected ? tx('Žádost byla zamítnutá') : tx('Vlastníš nebo provozuješ ji?')} testID="gym-claim"
      sub={rejected ? (s.my_claim?.reason || tx('Klepnutím pošleš novou.')) : tx('Převezmi ji a spravuj oficiální profil – zdarma.')}
      onPress={() => router.push({ pathname: '/gym-claim', params: { gym: gymId } })} />
  );
}

/** Výsledek ARES: „Našli jsme …“ / nenalezeno / zaniklý subjekt */
export function AresBox({ r }: { r: AresResult }) {
  if (!r.found) return <P small style={{ color: colors.bad, marginTop: 4 }}>{tx('V ARES jsme IČO {ico} nenašli. Zkontroluj ho.', { ico: r.ico })}</P>;
  return (
    <View style={{ borderRadius: radius.md, backgroundColor: colors.surface2, padding: 10, marginTop: 4 }} testID="ares-box">
      <P small muted>{tx('Našli jsme v ARES:')}</P>
      <P bold>{r.name ?? '–'}</P>
      {r.address ? <P small>{r.address}</P> : null}
      {!r.active && <P small style={{ color: colors.bad }}>{tx('Pozor: subjekt podle ARES zanikl.')}</P>}
    </View>
  );
}

/** Nastavení → Profil: posilovny, které spravuji, a žádosti; odkaz na převzetí další */
export function MyGymsSection() {
  const { on } = useModules();
  const { data } = useLoad(() => (on.clubs && on.social ? myGyms() : Promise.resolve(null)), [on.clubs, on.social]);
  if (!on.clubs || !on.social) return null;
  return (
    <View testID="my-gyms">
      {data?.staff.map(g => (
        <HomeRow key={g.id} icon="business" accent title={g.name} sub={[g.verified ? tx('Ověřeno') : null, g.city].filter(Boolean).join(' · ')}
          onPress={() => router.push({ pathname: '/gym-manage/[id]', params: { id: g.id } })} />
      ))}
      {data?.claims.map(c => (
        <HomeRow key={c.id} icon={c.status === 'pending' ? 'hourglass' : 'close-circle'} title={c.gym.name}
          sub={c.status === 'pending' ? tx('Žádost čeká na schválení') : tx('Zamítnuto: {reason}', { reason: c.reason ?? '–' })}
          onPress={() => router.push({ pathname: '/gym/[id]', params: { id: c.gym.id } })} />
      ))}
      <HomeRow icon="add-circle" title={tx('Spravuji posilovnu nebo dojo')} sub={tx('Převezmi ji v Posilce: oficiální profil, otevírací doba, ceník, kontakty.')}
        onPress={() => router.push('/gym-claim')} testID="claim-start" />
    </View>
  );
}

/** Admin → Posilovny: žádosti o převzetí (ARES ověří admin jedním klepnutím) */
export function AdminGymClaims() {
  const { data, error, reload } = useLoad(adminGymClaims, []);
  if (error) return <Flash text={errorText(error)} kind="bad" />;
  if (!data) return <Loading />;
  return (
    <View style={{ marginBottom: 16 }} testID="admin-claims">
      <P small muted style={{ marginBottom: 8 }}>{tx('Žádosti o převzetí posilovny. Ověř IČO v ARES a případně se ozvi na kontakt.')}</P>
      {!data.length && <Empty>{tx('Žádná žádost nečeká.')}</Empty>}
      {data.map(c => <ClaimCard key={c.id} c={c} onDone={reload} />)}
    </View>
  );
}

function ClaimCard({ c, onDone }: { c: AdminClaim; onDone: () => void }) {
  const [ares, setAres] = useState<AresResult | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  async function run(key: string, fn: () => Promise<unknown>) {
    setBusy(key); setErr(null);
    try { await fn(); } catch (e) { setErr(errorText(e)); } finally { setBusy(null); }
  }
  const who = c.user.nick ? `${c.user.name} (@${c.user.nick})` : c.user.name;
  return (
    <View style={{ ...card, padding: 12, marginBottom: 8, gap: 3 }} testID="claim-card">
      <Text style={{ fontFamily: fonts.displayBold, fontSize: 18, color: colors.ink }}>{c.gym.name}</Text>
      <P small muted>{[gymAddress(c.gym), c.gym.status === 'pending' ? tx('navržená, zatím neschválená') : null].filter(Boolean).join(' · ')}</P>
      <P small>{c.relation === 'owner' ? tx('{who} · majitel/ka', { who }) : tx('{who} · provozovatel/ka', { who })}{c.user.email ? ` · ${c.user.email}` : ''}</P>
      <P small>{tx('IČO {ico}', { ico: c.ico })}{c.company ? ` · ${c.company}` : ''}</P>
      <P small>{tx('Kontakt: {c}', { c: c.contact })}</P>
      {c.note ? <P small muted>„{c.note}“</P> : null}
      {c.managers.length > 0 && <P small style={{ color: colors.bad }}>{tx('Už ji spravuje: {who}', { who: c.managers.map(m => m.name).join(', ') })}</P>}
      {c.others > 0 && <P small style={{ color: colors.bad }}>{tx('Další žádosti o tuhle posilovnu: {n}', { n: c.others })}</P>}
      <P small muted>{fmtShort(localDay(c.created_at))}</P>
      {ares && <AresBox r={ares} />}
      {rejecting && <Field label={tx('Důvod zamítnutí (uvidí ho žadatel)')} value={reason} onChangeText={setReason} maxLength={300} style={{ marginTop: 6, marginBottom: 0 }} />}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 }}>
        {!ares && <Button small title={tx('Ověřit v ARES')} loading={busy === 'ares'} onPress={() => run('ares', async () => setAres(await aresLookup(c.ico)))} />}
        {!rejecting && <Button small kind="primary" title={tx('Schválit')} loading={busy === 'ok'}
          onPress={() => run('ok', async () => { await adminGymClaimDecide(c.id, true); onDone(); })} />}
        {!rejecting
          ? <Button small kind="bad" title={tx('Zamítnout')} disabled={!!busy} onPress={() => setRejecting(true)} />
          : <>
            <Button small kind="bad" title={tx('Zamítnout žádost')} loading={busy === 'no'}
              onPress={() => run('no', async () => { await adminGymClaimDecide(c.id, false, reason.trim() || undefined); onDone(); })} />
            <Button small title={tx('Zpět')} onPress={() => setRejecting(false)} />
          </>}
      </View>
      <Flash text={err} kind="bad" />
    </View>
  );
}
