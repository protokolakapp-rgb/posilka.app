import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, Share, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { HomeRow } from '@/components/HomeRow';
import { PersonAvatar } from '@/components/Media';
import { Button, Card, Empty, ErrorBox, Field, Flash, H2, Loading, P, Toggle } from '@/components/ui';
import {
  gymJoinCode, gymJoinQr, gymMemberDecide, gymMembersList, gymMembership, gymReminders, gymRemindersSave,
  type GymPass, type GymReminders, type Visit,
} from '@/lib/clubs';
import { useLoad } from '@/lib/data';
import { fmtDate, fmtShort, fmtTime, localDay } from '@/lib/format';
import { tn, tx } from '@/lib/i18n';
import { errorText } from '@/lib/supabase';
import { card, colors, fonts } from '@/theme';
import { RewardsCard } from '@/components/Rewards';
import { DoorCard } from '@/components/Door';

/** „10 vstupů · zbývá 7“ / „do 15. 1. 2027“ */
/** zkušební vstup ukládá databáze česky (`gym_trial_claim`) – v aplikaci se přeloží */
export const passTitle = (t: string) => (t === 'Zkušební vstup' ? tx('Zkušební vstup') : t);

export function passText(p: GymPass) {
  const left = p.kind === 'entries' ? tx('zbývá {n} z {total}', { n: p.entries_left ?? 0, total: p.entries_total ?? 0 }) : null;
  const until = p.valid_until ? tx('platí do {d}', { d: fmtDate(p.valid_until) }) : null;
  return [left, until].filter(Boolean).join(' · ');
}

/** Souhrn platných permanentek do jednoho řádku (nebo „bez platné permanentky“) */
export function passSummary(passes: GymPass[]) {
  const act = passes.filter(p => p.active);
  return act.length ? act.map(p => `${passTitle(p.title)} (${passText(p)})`).join(', ') : tx('bez platné permanentky');
}

export function PassList({ passes, onCancel }: { passes: GymPass[]; onCancel?: (p: GymPass) => void }) {
  if (!passes.length) return <P small muted>{tx('Žádná permanentka.')}</P>;
  return <>
    {passes.map(p => (
      <View key={p.id} testID="pass" style={{ ...card, padding: 12, marginBottom: 8, flexDirection: 'row', alignItems: 'center', gap: 10, opacity: p.active ? 1 : 0.55,
        ...(p.active ? { borderColor: colors.accent, borderWidth: 1.5 } : null) }}>
        <Ionicons name={p.kind === 'entries' ? 'ticket' : 'calendar'} size={22} color={p.active ? colors.accentInk : colors.muted} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <P bold>{passTitle(p.title)}</P>
          <P small muted>{p.cancelled ? tx('zrušená') : passText(p) || tx('platí od {d}', { d: fmtDate(p.valid_from) })}</P>
          {p.network || p.from_gym ? (
            <P small muted>{[p.network ? tx('ve všech pobočkách') : null, p.from_gym ? tx('z pobočky {name}', { name: p.from_gym }) : null].filter(Boolean).join(' · ')}</P>
          ) : null}
          {p.note ? <P small muted>{p.note}</P> : null}
        </View>
        {onCancel && !p.cancelled && !p.from_gym && <Button small title={tx('Zrušit')} onPress={() => onCancel(p)} />}
      </View>
    ))}
  </>;
}

export function VisitList({ visits }: { visits: Visit[] }) {
  if (!visits.length) return <P small muted>{tx('Zatím žádná návštěva.')}</P>;
  return <>
    {visits.map(v => (
      <P key={v.at} small style={{ paddingVertical: 3 }}>{fmtShort(localDay(v.at))} {fmtTime(v.at)}{v.pass ? ` · ${v.pass}` : ` · ${tx('bez permanentky')}`}</P>
    ))}
  </>;
}

/** Členská karta: QR pro recepci, jméno a posilovna */
export function MemberCard({ value, name, gym }: { value: string; name: string; gym: string }) {
  return (
    <View testID="member-card" style={{ ...card, padding: 16, alignItems: 'center', gap: 10, backgroundColor: colors.bar }}>
      <Text style={{ fontFamily: fonts.bodySemi, fontSize: 12, letterSpacing: 1, textTransform: 'uppercase', color: colors.onBar }}>{tx('Členská karta')}</Text>
      <Text style={{ fontFamily: fonts.display, fontSize: 26, color: colors.onBar, textAlign: 'center' }}>{gym}</Text>
      <View style={{ padding: 10, borderRadius: 12, backgroundColor: '#FFFFFF' }}>
        <QRCode value={value} size={200} color="#15171A" backgroundColor="#FFFFFF" />
      </View>
      <Text style={{ fontFamily: fonts.displayBold, fontSize: 20, color: colors.onBar }}>{name}</Text>
      <Text style={{ fontFamily: fonts.body, fontSize: 13, color: colors.onBar, opacity: 0.8 }}>{tx('Ukaž kartu na recepci – načtou ji v Posilce.')}</Text>
    </View>
  );
}

/** Detail posilovny: řádek členství (jen ověřená posilovna) */
export function MembershipRow({ gymId }: { gymId: string }) {
  const { data } = useLoad(() => gymMembership(gymId).catch(() => null), [gymId]);
  if (!data) return null;
  const go = () => router.push({ pathname: '/membership/[id]', params: { id: gymId } });
  if (data.status === 'active') {
    return <HomeRow icon="card" accent title={tx('Členská karta')} sub={passSummary(data.passes ?? [])} onPress={go} testID="membership-row" />;
  }
  if (data.status === 'pending') {
    return <HomeRow icon="hourglass" title={tx('Žádost o členství čeká')} sub={tx('Až ji posilovna přijme, dostaneš upozornění.')} onPress={go} testID="membership-row" />;
  }
  return <HomeRow icon="card-outline" title={tx('Jsi tu členem?')} sub={tx('Členská karta v telefonu, permanentky a návštěvy.')} onPress={go} testID="membership-row" />;
}

/** Moje posilovna → Členové: kód posilovny, žádosti, seznam členů s permanentkami */
export function MembersManager({ gymId, extra }: { gymId: string; extra?: ReactNode }) {
  const [q, setQ] = useState('');
  const { data, error, reload } = useLoad(() => gymMembersList(gymId, q.trim()), [gymId, q]);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; kind: 'ok' | 'bad' } | null>(null);
  async function run(key: string, fn: () => Promise<unknown>) {
    setBusy(key); setMsg(null);
    try { await fn(); reload(); } catch (e) { setMsg({ text: errorText(e), kind: 'bad' }); } finally { setBusy(null); }
  }
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return <Loading />;
  return (
    <View testID="members-manager">
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
        <Stat n={data.count} label={tx('Členů')} />
        <Stat n={data.today} label={tx('Dnes přišlo')} />
      </View>
      <Button kind="primary" block title={tx('Načíst kartu u vstupu')} onPress={() => router.push({ pathname: '/gym-checkin/[id]', params: { id: gymId } })} style={{ marginTop: 10 }} />

      {data.can_sell && <JoinCode gymId={gymId} code={data.join_code} onChanged={reload} />}
      {data.can_sell && <RemindersCard gymId={gymId} />}
      <RewardsCard gymId={gymId} />
      <DoorCard gymId={gymId} />
      {extra}

      {data.pending.length > 0 && <>
        <H2>{tx('Žádosti o členství')}</H2>
        {data.pending.map(m => (
          <View key={m.id} style={{ ...card, padding: 12, marginBottom: 8 }} testID="member-request">
            <PersonLine m={m} sub={tx('žádá od {d}', { d: fmtShort(localDay(m.created_at)) })} />
            {data.can_sell && <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
              <Button small kind="primary" title={tx('Přijmout')} loading={busy === `ok${m.id}`} onPress={() => run(`ok${m.id}`, () => gymMemberDecide(gymId, m.id, true))} />
              <Button small title={tx('Odmítnout')} disabled={!!busy} onPress={() => run(`no${m.id}`, () => gymMemberDecide(gymId, m.id, false))} />
            </View>}
          </View>
        ))}
      </>}

      <H2>{tx('Členové')}</H2>
      <Field label={tx('Hledat člena')} value={q} onChangeText={setQ} autoCapitalize="none" />
      {data.members.map(m => (
        <Pressable key={m.id} testID="member-row" accessibilityRole="button" accessibilityLabel={m.name}
          onPress={() => router.push({ pathname: '/gym-member', params: { gym: gymId, user: m.id } })}
          style={({ pressed }) => [{ ...card, padding: 12, marginBottom: 8 }, pressed && { opacity: 0.7 }]}>
          <PersonLine m={m} sub={[passSummary(m.passes), m.last_visit ? tx('naposledy {d}', { d: fmtShort(localDay(m.last_visit)) }) : null].filter(Boolean).join(' · ')} />
        </Pressable>
      ))}
      {!data.members.length && <Empty>{q ? tx('Nikoho jsme nenašli.') : tx('Zatím žádní členové. Ukaž na recepci QR posilovny.')}</Empty>}
      <Flash text={msg?.text ?? null} kind={msg?.kind} />
    </View>
  );
}

/** Automatické připomínky členům (majitel a správce): konec permanentky 3 dny předem, „chybíš nám“ po 3 týdnech */
function RemindersCard({ gymId }: { gymId: string }) {
  const { data, reload } = useLoad(() => gymReminders(gymId), [gymId]);
  const [msg, setMsg] = useState<string | null>(null);
  if (!data) return null;
  async function save(next: Pick<GymReminders, 'pass_end' | 'comeback'>) {
    setMsg(null);
    try { await gymRemindersSave(gymId, next.pass_end, next.comeback); reload(); } catch (e) { setMsg(errorText(e)); }
  }
  const sent = data.sent_30.pass_end + data.sent_30.comeback;
  return (
    <View testID="gym-reminders">
      <H2>{tx('Automatické připomínky')}</H2>
      <Card>
        <P small muted>{tx('Posíláme je členům sami, jednou denně v 10:00. Každý si je může vypnout v Upozornění.')}</P>
        <Toggle label={tx('Permanentka končí')} hint={tx('3 dny před koncem, když člen nemá další permanentku')}
          value={data.pass_end} onChange={v => save({ pass_end: v, comeback: data.comeback })} />
        <Toggle label={tx('Chybíš nám')} hint={tx('po 3 týdnech bez návštěvy, s nejbližší lekcí, kde je volno')}
          value={data.comeback} onChange={v => save({ pass_end: data.pass_end, comeback: v })} />
        <P small muted style={{ marginTop: 6 }}>
          {sent ? tn(sent, 'Za 30 dní odeslána {n} připomínka.|Za 30 dní odeslány {n} připomínky.|Za 30 dní odesláno {n} připomínek.') : tx('Za 30 dní zatím žádná připomínka.')}
        </P>
        {msg ? <Flash text={msg} kind="bad" /> : null}
      </Card>
    </View>
  );
}

function Stat({ n, label }: { n: number; label: string }) {
  return (
    <View style={{ ...card, flex: 1, padding: 12 }}>
      <Text style={{ fontFamily: fonts.display, fontSize: 28, color: colors.ink }}>{n}</Text>
      <Text style={{ fontFamily: fonts.bodySemi, fontSize: 11, letterSpacing: 0.9, textTransform: 'uppercase', color: colors.muted }}>{label}</Text>
    </View>
  );
}

export function PersonLine({ m, sub }: { m: { id: string; name: string; nick: string | null; avatar: string | null }; sub?: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <PersonAvatar name={m.name} path={m.avatar} id={m.id} size={38} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <P bold numberOfLines={1}>{m.name}{m.nick ? <Text style={{ fontFamily: fonts.body, color: colors.muted }}> @{m.nick}</Text> : null}</P>
        {sub ? <P small muted numberOfLines={2}>{sub}</P> : null}
      </View>
    </View>
  );
}

/** QR posilovny pro recepci: kdo ho naskenuje (nebo opíše kód), stane se členem */
function JoinCode({ gymId, code, onChanged }: { gymId: string; code: string | null; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const [sure, setSure] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <HomeRow icon="qr-code" title={tx('QR posilovny pro nové členy')} sub={code ? tx('Kód {code}', { code }) : tx('Vytvoř kód a vytiskni ho na recepci.')}
      expanded={open} onPress={() => setOpen(o => !o)} testID="join-code">
      {code ? <View style={{ alignItems: 'center', gap: 8 }}>
        <View style={{ padding: 10, borderRadius: 12, backgroundColor: '#FFFFFF' }}>
          <QRCode value={gymJoinQr(code)} size={170} color="#15171A" backgroundColor="#FFFFFF" />
        </View>
        <Text style={{ fontFamily: fonts.display, fontSize: 30, letterSpacing: 5, color: colors.ink }}>{code}</Text>
        <P small muted style={{ textAlign: 'center' }}>{tx('Kdo kód naskenuje v Posilce (Naskenovat QR) nebo ho opíše, stane se členem – po souhlasu s tím, co uvidíte.')}</P>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button small title={tx('Sdílet')} onPress={() => { Share.share({ message: tx('Přidej se v Posilce k naší posilovně: kód {code}', { code }) }); }} />
          <Button small kind={sure ? 'bad' : 'default'} title={sure ? tx('Opravdu? Starý kód přestane platit') : tx('Nový kód')}
            onPress={() => { if (!sure) { setSure(true); return; } setSure(false); gymJoinCode(gymId, true).then(onChanged, e => setErr(errorText(e))); }} />
        </View>
      </View> : <Button small kind="primary" title={tx('Vytvořit kód')} onPress={() => { gymJoinCode(gymId).then(onChanged, e => setErr(errorText(e))); }} />}
      <Flash text={err} kind="bad" />
    </HomeRow>
  );
}

/** Co posilovna u člena uvidí – stejný text u žádosti i u kódu */
export function MemberConsent() {
  return (
    <Card style={{ marginTop: 12 }}>
      <P bold>{tx('Co posilovna uvidí')}</P>
      <P small style={{ marginTop: 4 }}>{tx('Jméno, přezdívku a fotku (nebo postavu), tvoje permanentky, návštěvy a přihlášky na lekce.')}</P>
      <P small style={{ marginTop: 4 }}>{tx('Nikdy neuvidí tvoje tréninky, váhu, míry ani jídlo.')}</P>
      <P small muted style={{ marginTop: 4 }}>{tx('Členství můžeš kdykoli ukončit. Posilovna pak tvoje údaje neuvidí a po roce se smažou.')}</P>
    </Card>
  );
}
