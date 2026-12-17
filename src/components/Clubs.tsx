import Ionicons from '@expo/vector-icons/Ionicons';
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { ReportForm } from '@/components/Feed';
import { GymChallengeHomeRow } from '@/components/GymChallenges';
import { ReportHomeRow } from '@/components/GymReport';
import { PtHomeRows } from '@/components/PersonalTraining';
import { EventHomeRow } from '@/components/Events';
import { HomeRow } from '@/components/HomeRow';
import { passSummary } from '@/components/Members';
import { PersonAvatar } from '@/components/Media';
import { IconBtn } from '@/components/Social';
import { Button, Chips, Empty, Field, Flash, H2, Loading, P } from '@/components/ui';
import { useAdmin } from '@/lib/admin';
import { useMe } from '@/lib/auth';
import { openInApp } from '@/lib/browser';
import {
  adminGymClaimDecide, adminGymClaims, adminGymTest, aresLookup, gymClaimCancel, gymInviteAnswer, gymInviteCancel, gymNewsAudience, gymNewsCreate, gymNewsDelete,
  gymStaffInvite, gymStaffRemove, myClasses, myGymNews, myGyms, myMemberships, reportGymNews,
  type AdminClaim, type AresResult, type GymNews, type NewsAudience, type GymOfficial, type GymOfficialState, type GymRole, type GymTeam, type PersonMini,
} from '@/lib/clubs';
import { useLoad } from '@/lib/data';
import { fmtShort, fmtTime, localDay } from '@/lib/format';
import { scheduleDay } from '@/components/Classes';
import { getLocal, setLocal } from '@/lib/local';
import { gymAddress } from '@/lib/gyms';
import { tn, tx } from '@/lib/i18n';
import type { ReportReason } from '@/lib/social';
import { useModules } from '@/lib/modules';
import { errorText } from '@/lib/supabase';
import { card, colors, fonts, radius } from '@/theme';
import { VoucherHomeRow } from '@/components/Rewards';

/** Štítek „Ověřeno“ – posilovnu převzal ověřený majitel nebo provozovatel */
export function VerifiedBadge({ small, test }: { small?: boolean; test?: boolean }) {
  if (test) {
    return (
      <View accessibilityLabel={tx('Testovací režim')} testID="test-badge" style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start',
        paddingHorizontal: small ? 0 : 8, paddingVertical: small ? 0 : 3, borderRadius: radius.pill, backgroundColor: small ? undefined : colors.surface2 }}>
        <Ionicons name="flask" size={small ? 13 : 15} color={colors.muted} />
        <Text style={{ fontFamily: fonts.bodySemi, fontSize: small ? 12 : 13, color: colors.muted }}>{tx('TEST')}</Text>
      </View>
    );
  }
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
      {o.test ? <P small muted style={{ marginTop: 10 }}>{tx('Testovací režim: posilovnu spravuje tým Posilky bez IČO a bez ověření.')}</P> : null}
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
      {s.can_test && <GymTestRow gymId={gymId} onChanged={onChanged} />}
      <HomeRow icon="hourglass" title={tx('Tvoje žádost čeká na schválení')} sub={tx('Dáme ti vědět upozorněním. ✕ = žádost zrušit.')} testID="gym-claim-pending"
        onDismiss={() => { setErr(null); gymClaimCancel(s.my_claim!.id).then(onChanged, e => setErr(errorText(e))); }} />
      <Flash text={err} kind="bad" />
    </>;
  }
  if (!s.can_claim) return null;
  const rejected = s.my_claim?.status === 'rejected';
  return <>
    {s.can_test && <GymTestRow gymId={gymId} onChanged={onChanged} />}
    <HomeRow icon="business" title={rejected ? tx('Žádost byla zamítnutá') : tx('Vlastníš nebo provozuješ ji?')} testID="gym-claim"
      sub={rejected ? (s.my_claim?.reason || tx('Klepnutím pošleš novou.')) : tx('Převezmi ji a spravuj oficiální profil – zdarma.')}
      onPress={() => router.push({ pathname: '/gym-claim', params: { gym: gymId } })} />
  </>;
}

/**
 * Testovací režim (jen hlavní admin): vzít posilovnu do správy hned, bez IČO a schvalování. Štítek TEST, ukončení
 * v Moje posilovna → Profil smaže všechna data účtu posilovny.
 */
export function GymTestRow({ gymId, onChanged }: { gymId: string; onChanged?: () => void }) {
  const { reloadGyms } = useAdmin();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return <>
    <HomeRow icon="flask" testID="gym-test" title={busy ? tx('Zapínám testovací režim…') : tx('Testovací režim (bez IČO)')}
      sub={tx('Jen pro hlavního admina: správu máš hned, posilovna dostane štítek TEST.')}
      onPress={busy ? undefined : async () => {
        setBusy(true); setErr(null);
        try {
          await adminGymTest(gymId); reloadGyms(); onChanged?.();
          router.push({ pathname: '/gym-manage/[id]', params: { id: gymId } });
        } catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
      }} />
    <Flash text={err} kind="bad" />
  </>;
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

/** Nastavení → Profil: pozvánky do týmu, posilovny, které spravuji (nebo kde trénuji), a žádosti; odkaz na převzetí další */
export function MyGymsSection() {
  const { on } = useModules();
  const { reloadGyms } = useAdmin();
  // posilovny pro Režim Posilovna se načtou znovu spolu s tímhle seznamem (po schválení nebo přijetí pozvánky)
  const { data, reload } = useLoad(() => (on.clubs && on.social ? (reloadGyms(), myGyms()) : Promise.resolve(null)), [on.clubs, on.social, reloadGyms]);
  const cards = useLoad(() => (on.clubs && on.social ? myMemberships().catch(() => []) : Promise.resolve([])), [on.clubs, on.social]);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  if (!on.clubs || !on.social) return null;
  async function answer(gym: string, ok: boolean) {
    setBusy(gym); setErr(null);
    try { await gymInviteAnswer(gym, ok); reload(); } catch (e) { setErr(errorText(e)); } finally { setBusy(null); }
  }
  return (
    <View testID="my-gyms">
      {data?.invites?.map(i => (
        <HomeRow key={i.gym.id} icon="mail-unread" accent expanded testID="gym-invite"
          title={tx('Pozvánka do týmu: {gym}', { gym: i.gym.name })}
          sub={[roleLabel(i.role), i.by ? tx('od {who}', { who: i.by }) : null].filter(Boolean).join(' · ')}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button small kind="primary" title={tx('Přijmout')} loading={busy === i.gym.id} onPress={() => answer(i.gym.id, true)} />
            <Button small title={tx('Odmítnout')} disabled={busy === i.gym.id} onPress={() => answer(i.gym.id, false)} />
          </View>
        </HomeRow>
      ))}
      <Flash text={err} kind="bad" />
      {cards.data?.map(c => (
        <HomeRow key={`m${c.gym.id}`} icon="card" title={c.gym.name} testID="my-membership"
          sub={c.status === 'pending' ? tx('Žádost o členství čeká') : [tx('Členská karta'), passSummary(c.passes)].join(' · ')}
          onPress={() => router.push({ pathname: '/membership/[id]', params: { id: c.gym.id } })} />
      ))}
      {data?.staff.map(g => (
        <HomeRow key={g.id} icon={g.role === 'trainer' ? 'barbell' : 'business'} accent={g.role !== 'trainer'} title={g.name}
          sub={[roleLabel(g.role), g.verified ? tx('Ověřeno') : null, g.city].filter(Boolean).join(' · ')}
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

export const roleLabel = (r: GymRole) => r === 'owner' ? tx('majitel/ka') : r === 'manager' ? tx('správce') : tx('trenér/ka');

function PersonLine({ p, right, sub }: { p: PersonMini; right?: ReactNode; sub?: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 }}>
      <Pressable onPress={() => router.push({ pathname: '/person/[id]', params: { id: p.id } })} accessibilityRole="button" accessibilityLabel={p.name}
        style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <PersonAvatar name={p.name} path={p.avatar} id={p.id} size={38} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <P bold numberOfLines={1}>{p.name}</P>
          <P small muted numberOfLines={1}>{[p.nick ? `@${p.nick}` : null, sub].filter(Boolean).join(' · ')}</P>
        </View>
      </Pressable>
      {right}
    </View>
  );
}

/** Detail posilovny: trenéři (veřejně), a když v týmu jsem, odejít z něj */
export function GymTrainers({ gymId, team, onChanged }: { gymId: string; team: GymTeam; onChanged: () => void }) {
  const me = useMe();
  const [sure, setSure] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const trainers = team.staff.filter(s => s.role === 'trainer');
  const canLeave = team.my_role === 'trainer' || team.my_role === 'manager';
  if (!trainers.length && !canLeave) return null;
  return (
    <View testID="gym-trainers">
      {trainers.length > 0 && <>
        <H2>{tx('Trenéři')}</H2>
        {trainers.map(t => <PersonLine key={t.id} p={t} />)}
      </>}
      {canLeave && <>
        <Button small kind={sure ? 'bad' : 'default'} title={sure ? tx('Opravdu opustit tým?') : tx('Opustit tým posilovny')} style={{ alignSelf: 'flex-start', marginTop: 8 }}
          onPress={() => { if (!sure) { setSure(true); return; } setErr(null); gymStaffRemove(gymId, me.id).then(onChanged, e => setErr(errorText(e))); }} />
        <Flash text={err} kind="bad" />
      </>}
    </View>
  );
}

/** Novinky posilovny (detail i správa): smazat smí autor a správce, ostatní nahlásit */
export function GymNewsList({ items, onChanged, canReport }: { items: GymNews[]; onChanged: () => void; canReport: boolean }) {
  const [menu, setMenu] = useState<string | null>(null);
  const [del, setDel] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; kind: 'ok' | 'bad' } | null>(null);
  if (!items.length) return null;
  return (
    <View testID="gym-news">
      {items.map(n => (
        <View key={n.id} style={{ ...card, padding: 12, marginBottom: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ fontFamily: fonts.displayBold, fontSize: 18, color: colors.ink }}>{n.title}</Text>
              <P small muted>{[fmtShort(localDay(n.created_at)), n.author?.name,
                n.audience && n.audience !== 'all' ? audienceLabel(n.audience) : null,
                n.recipients != null ? tn(n.recipients, 'upozornění dostal {n} člověk|upozornění dostali {n} lidé|upozornění dostalo {n} lidí') : null,
              ].filter(Boolean).join(' · ')}</P>
            </View>
            {n.can_delete
              ? <IconBtn icon={del === n.id ? 'trash' : 'trash-outline'} primary={del === n.id} label={del === n.id ? tx('Opravdu smazat') : tx('Smazat novinku')}
                  onPress={() => {
                    if (del !== n.id) { setDel(n.id); return; }
                    setMsg(null); gymNewsDelete(n.id).then(onChanged, e => setMsg({ text: errorText(e), kind: 'bad' }));
                  }} />
              : canReport ? <IconBtn icon="flag-outline" label={tx('Nahlásit')} onPress={() => setMenu(menu === n.id ? null : n.id)} /> : null}
          </View>
          {n.body ? <P style={{ marginTop: 6 }}>{n.body}</P> : null}
          {del === n.id && <P small style={{ color: colors.bad, marginTop: 4 }}>{tx('Klepni na koš ještě jednou a novinka zmizí.')}</P>}
          {menu === n.id && (
            <ReportForm title={tx('Nahlásit novinku')}
              onSend={async (reason: ReportReason, note: string) => { await reportGymNews(n.id, reason, note); setMenu(null); setMsg({ text: tx('Díky, nahlášení jsme dostali a podíváme se na to.'), kind: 'ok' }); }} />
          )}
        </View>
      ))}
      <Flash text={msg?.text ?? null} kind={msg?.kind} />
    </View>
  );
}

export const NEWS_AUDIENCES: NewsAudience[] = ['all', 'members', 'no_pass', 'inactive'];
export const audienceLabel = (a: NewsAudience) => ({
  all: tx('Všichni'), members: tx('Jen členové'), no_pass: tx('Bez permanentky'), inactive: tx('Nechodí 30 dní'),
} as Record<NewsAudience, string>)[a];

/** Správa: nová novinka; komu (všichni / členové / bez permanentky / nechodí) s počtem příjemců */
export function NewsComposer({ gymId, onDone, audience: initial = 'all' }: { gymId: string; onDone: () => void; audience?: NewsAudience }) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [audience, setAudience] = useState<NewsAudience>(initial);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; kind: 'ok' | 'bad' } | null>(null);
  const { data: counts, reload } = useLoad(() => gymNewsAudience(gymId), [gymId]);
  const n = counts?.[audience];
  async function send() {
    setBusy(true); setMsg(null);
    try {
      await gymNewsCreate(gymId, title, body, audience);
      setTitle(''); setBody(''); reload();
      setMsg({ text: tx('Odesláno ✓ Počet příjemců: {n}.', { n: n ?? 0 }), kind: 'ok' }); onDone();
    } catch (e) { setMsg({ text: errorText(e), kind: 'bad' }); } finally { setBusy(false); }
  }
  return (
    <View testID="news-composer">
      <P small bold style={{ marginBottom: 4 }}>{tx('Komu')}</P>
      <Chips<NewsAudience> value={audience} onChange={setAudience}
        options={NEWS_AUDIENCES.map(a => ({ value: a, label: counts ? `${audienceLabel(a)} · ${counts[a]}` : audienceLabel(a) }))} />
      <P small muted style={{ marginTop: 6, marginBottom: 8 }}>
        {audience === 'all'
          ? tx('Novinku uvidí všichni v detailu posilovny. Upozornění dostanou členové a lidé, kteří ji mají jako svou. Nejvýš 3 za den.')
          : tx('Novinku uvidí jen vybraní lidé a tým posilovny, v detailu posilovny ji ostatní neuvidí. Nejvýš 3 za den.')}
      </P>
      {n === 0 && <P small style={{ color: colors.bad, marginBottom: 6 }}>{tx('Teď to nedostane nikdo.')}</P>}
      <Field label={tx('Nadpis')} value={title} onChangeText={setTitle} maxLength={80} placeholder={tx('např. Vánoční otevírací doba')} />
      <Field label={tx('Text (nepovinné)')} value={body} onChangeText={setBody} multiline maxLength={1000} />
      <Flash text={msg?.text ?? null} kind={msg?.kind} />
      <Button kind="primary" title={audience === 'all' ? tx('Zveřejnit') : tx('Poslat')} loading={busy} disabled={title.trim().length < 2 || n === 0} onPress={send} style={{ alignSelf: 'flex-start' }} />
    </View>
  );
}

/** Správa: tým (majitel přidává správce i trenéry, správce trenéry; pozvaný musí přijmout) */
export function TeamManager({ gymId, team, onChanged }: { gymId: string; team: GymTeam; onChanged: () => void }) {
  const me = useMe();
  const owner = team.my_role === 'owner';
  const [nick, setNick] = useState('');
  const [role, setRole] = useState<'trainer' | 'manager'>('trainer');
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; kind: 'ok' | 'bad' } | null>(null);
  async function run(key: string, fn: () => Promise<unknown>, ok?: string) {
    setBusy(key); setMsg(null);
    try { await fn(); if (ok) setMsg({ text: ok, kind: 'ok' }); onChanged(); } catch (e) { setMsg({ text: errorText(e), kind: 'bad' }); } finally { setBusy(null); }
  }
  const canRemove = (r: GymRole, id: string) => id !== me.id && (owner || (team.my_role === 'manager' && r === 'trainer'));
  return (
    <View testID="team-manager">
      {team.staff.map(s => (
        <PersonLine key={s.id} p={s} sub={roleLabel(s.role)}
          right={canRemove(s.role, s.id) ? <IconBtn icon="close" label={tx('Odebrat z týmu')} onPress={() => run(`rm${s.id}`, () => gymStaffRemove(gymId, s.id))} /> : null} />
      ))}
      {team.invites.length > 0 && <P small muted style={{ marginTop: 8 }}>{tx('Čeká na přijetí:')}</P>}
      {team.invites.map(i => (
        <PersonLine key={i.id} p={i} sub={roleLabel(i.role)}
          right={<IconBtn icon="close" label={tx('Zrušit pozvánku')} onPress={() => run(`inv${i.id}`, () => gymInviteCancel(gymId, i.id))} />} />
      ))}
      <View style={{ marginTop: 10 }}>
        <Field label={tx('Přezdívka v komunitě')} value={nick} onChangeText={setNick} autoCapitalize="none" placeholder="@" />
        {owner && <Chips<'trainer' | 'manager'> value={role} onChange={setRole}
          options={[{ value: 'trainer', label: tx('Trenér/ka') }, { value: 'manager', label: tx('Správce') }]} />}
        <P small muted style={{ marginTop: 4 }}>{role === 'manager' && owner
          ? tx('Správce upravuje profil, píše novinky a zve trenéry.')
          : tx('Trenér se ukáže v detailu posilovny a později povede lekce v rozvrhu.')}</P>
        <Flash text={msg?.text ?? null} kind={msg?.kind} />
        <Button title={tx('Pozvat')} loading={busy === 'invite'} disabled={nick.trim().length < 2} style={{ alignSelf: 'flex-start', marginTop: 8 }}
          onPress={() => run('invite', async () => { await gymStaffInvite(gymId, nick, owner ? role : 'trainer'); setNick(''); }, tx('Pozvánka odeslaná. Až ji přijme, uvidíš ho v týmu.'))} />
      </View>
    </View>
  );
}

const NEWS_SEEN = 'gymNewsSeen';

/** Přehled: pozvánky do týmu a nová novinka z mé posilovny (✕ = přečteno) */
export function GymHomeRows() {
  const { on } = useModules();
  const enabled = on.clubs && on.social;
  const { data } = useLoad(async () => {
    if (!enabled) return null;
    const [mine, news, seen, classes] = await Promise.all([myGyms().catch(() => null), myGymNews().catch(() => null), getLocal(NEWS_SEEN), myClasses().catch(() => [])]);
    const soon = new Date(Date.now() + 24 * 3600e3).toISOString();
    const next = classes.find(c => c.my_status === 'booked' && !c.cancelled && c.starts_at > new Date().toISOString() && c.starts_at < soon) ?? null;
    return { invites: mine?.invites ?? [], news: news && news.id !== seen ? news : null, next };
  }, [enabled]);
  const [gone, setGone] = useState<string | null>(null);
  if (!data) return null;
  const news = data.news && data.news.id !== gone ? data.news : null;
  return <>
    <ReportHomeRow />
    <GymChallengeHomeRow />
    <PtHomeRows />
    <EventHomeRow />
    <VoucherHomeRow />
    {data.next && (
      <HomeRow icon="calendar" accent testID="home-next-class"
        title={`${scheduleDay(localDay(data.next.starts_at))} ${fmtTime(data.next.starts_at)} · ${data.next.title}`}
        sub={[data.next.gym?.name, data.next.room].filter(Boolean).join(' · ')}
        onPress={() => router.push({ pathname: '/class/[id]', params: { id: data.next!.id } })} />
    )}
    {data.invites.map(i => (
      <HomeRow key={i.gym.id} icon="mail-unread" accent title={tx('Pozvánka do týmu: {gym}', { gym: i.gym.name })} sub={roleLabel(i.role)}
        onPress={() => router.push('/settings?part=profil')} testID="home-gym-invite" />
    ))}
    {news && (
      <HomeRow icon="megaphone" title={news.gym.name} sub={news.title} testID="home-gym-news"
        onPress={() => { setLocal(NEWS_SEEN, news.id); router.push({ pathname: '/gym/[id]', params: { id: news.gym.id } }); }}
        onDismiss={() => { setGone(news.id); setLocal(NEWS_SEEN, news.id); }} />
    )}
  </>;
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
