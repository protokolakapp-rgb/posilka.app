import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { PersonAvatar } from '@/components/Media';
import { Button, Empty, ErrorBox, Field, Flash, Loading, P, Row } from '@/components/ui';
import { useLoad } from '@/lib/data';
import { fmtShort, localDay, weekdayShort } from '@/lib/format';
import type { Group } from '@/lib/groups';
import { tn, tx } from '@/lib/i18n';
import {
  activity, LEVELS_P, partnerClose, partnerInterest, partnerInterested, partnerList, TIMES, type PartnerAd,
} from '@/lib/partners';
import { errorText } from '@/lib/supabase';
import { card, colors, fonts, radius } from '@/theme';

/** Kdy: „po, st · ráno, večer“ */
export function whenText(a: Pick<PartnerAd, 'days' | 'times'>) {
  const d = a.days.length === 7 ? tx('kterýkoli den') : a.days.map(weekdayShort).join(', ');
  const t = a.times.map(k => TIMES.find(x => x.key === k)?.label).filter(Boolean).join(', ');
  return [d, t].filter(Boolean).join(' · ') || tx('domluvíme se');
}

/** Skupina → Parťák: inzeráty „Hledám parťáka“ */
export function GroupPartners({ g }: { g: Group }) {
  const { data, error, reload } = useLoad(() => partnerList(g.id), [g.id]);
  return (
    <View>
      {g.role && <Button kind="primary" small title={tx('+ Hledám parťáka')} onPress={() => router.push({ pathname: '/partner-new', params: { group: g.id } })}
        style={{ alignSelf: 'flex-start', marginBottom: 10 }} />}
      {error ? <ErrorBox error={error} onRetry={reload} /> : !data ? <Loading /> : data.length === 0 ? (
        <Empty>{g.role ? tx('Nikdo zatím parťáka nehledá. Hledáš někoho na trénink? Dej sem inzerát.') : tx('Nikdo zatím parťáka nehledá.')}</Empty>
      ) : data.map(a => <PartnerCard key={a.id} a={a} onChanged={reload} />)}
      <View style={{ flexDirection: 'row', gap: 6, alignItems: 'flex-start', marginTop: 4 }}>
        <Ionicons name="shield-checkmark-outline" size={16} color={colors.muted} />
        <P small muted style={{ flex: 1 }}>{tx('Přesnou adresu sem nepiš – domluvte se ve zprávách, až budete přátelé. Na první trénink choďte na veřejné místo.')}</P>
      </View>
    </View>
  );
}

export function PartnerCard({ a, onChanged }: { a: PartnerAd; onChanged: () => void }) {
  const act = activity(a.activity);
  const [open, setOpen] = useState<null | 'interest' | 'fans' | 'close'>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; kind: 'ok' | 'bad' } | null>(null);
  const level = LEVELS_P.find(l => l.key === a.level)!;

  async function toggle() {
    setBusy(true); setMsg(null);
    try {
      const on = await partnerInterest(a.id, note);
      setMsg({ text: on ? tx('Dali jsme vědět – {name} uvidí, že máš zájem.', { name: a.author.name }) : tx('Zájem zrušen.'), kind: 'ok' });
      setOpen(null); setNote(''); onChanged();
    } catch (e) { setMsg({ text: errorText(e), kind: 'bad' }); } finally { setBusy(false); }
  }
  async function close() {
    setBusy(true);
    try { await partnerClose(a.id); onChanged(); } catch (e) { setMsg({ text: errorText(e), kind: 'bad' }); setBusy(false); }
  }

  return (
    <View style={{ ...card, padding: 12, marginBottom: 10, gap: 6 }}>
      <Row style={{ gap: 10, alignItems: 'flex-start' }}>
        <View style={{ width: 40, height: 40, backgroundColor: colors.accent, borderWidth: 1, borderColor: colors.lineStrong, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={act.icon} size={22} color={colors.ink} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: fonts.displayBold, fontSize: 20, lineHeight: 22, color: colors.ink }}>{act.label}</Text>
          <P small>{whenText(a)}{a.place ? ` · ${a.place}` : ''}</P>
          {a.gym ? (
            <Pressable onPress={() => router.push({ pathname: '/gym/[id]', params: { id: a.gym!.id } })} accessibilityRole="link" style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Ionicons name="barbell" size={13} color={colors.accentInk} /><P small style={{ color: colors.accentInk }}>{a.gym.name}</P>
            </Pressable>
          ) : null}
          <P small muted>{a.level === 'any' ? tx('jakákoli úroveň') : level.label.toLowerCase()} · {tx('do {d}', { d: fmtShort(localDay(a.expires_at)) })}</P>
        </View>
      </Row>
      {a.note ? <P>{a.note}</P> : null}
      <Pressable onPress={() => router.push({ pathname: '/person/[id]', params: { id: a.author.id } })} accessibilityRole="button"
        style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <PersonAvatar name={a.author.name} path={a.author.avatar} id={a.author.id} size={28} />
        <P small bold>{a.mine ? tx('Tvůj inzerát') : a.author.name}</P>
      </Pressable>
      <Flash text={msg?.text ?? null} kind={msg?.kind} />

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {!a.mine && (a.my_interest
          ? <Button small title={tx('Zrušit zájem')} loading={busy} onPress={toggle} />
          : <Button small kind="primary" title={tx('Mám zájem')} onPress={() => setOpen(o => (o === 'interest' ? null : 'interest'))} />)}
        {a.mine && <Button small kind={a.interested ? 'primary' : 'default'} title={tn(a.interested, '{n} zájemce|{n} zájemci|{n} zájemců')}
          onPress={() => setOpen(o => (o === 'fans' ? null : 'fans'))} disabled={!a.interested} />}
        {a.can_close && <Button small title={open === 'close' ? tx('Opravdu uzavřít?') : tx('Uzavřít')} kind={open === 'close' ? 'bad' : 'default'} loading={busy && open === 'close'}
          onPress={() => (open === 'close' ? close() : setOpen('close'))} />}
      </View>

      {open === 'interest' && (
        <View style={{ gap: 6 }}>
          <Field label={tx('Pár slov o sobě (nepovinné)')} value={note} onChangeText={setNote} maxLength={200}
            placeholder={tx('např. Běhám 5 km za 30 minut, chodím ráno')} />
          <Button kind="primary" title={tx('Dát vědět')} loading={busy} onPress={toggle} style={{ alignSelf: 'flex-start' }} />
        </View>
      )}
      {open === 'fans' && <Fans adId={a.id} />}
    </View>
  );
}

function Fans({ adId }: { adId: string }) {
  const { data, error, reload } = useLoad(() => partnerInterested(adId), [adId]);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return <Loading />;
  return (
    <View style={{ borderTopWidth: 1, borderColor: colors.line, paddingTop: 6 }}>
      {data.map(f => (
        <Pressable key={f.id} onPress={() => router.push({ pathname: '/person/[id]', params: { id: f.id } })} accessibilityRole="button"
          style={{ flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 6 }}>
          <PersonAvatar name={f.name} path={f.avatar} id={f.id} size={36} />
          <View style={{ flex: 1 }}>
            <P bold>{f.name}</P>
            {f.note ? <P small>{f.note}</P> : null}
            <P small muted>{f.relation === 'friend' ? tx('přítel – můžete si psát') : tx('Otevři profil a pošli žádost o přátelství – pak si můžete psát.')}</P>
          </View>
          <Ionicons name="chevron-forward" size={20} color={colors.ink} />
        </Pressable>
      ))}
    </View>
  );
}
