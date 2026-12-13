import { router, Stack, useLocalSearchParams } from 'expo-router';
import { PersonGym } from '@/components/Gyms';
import { PersonSkills } from '@/components/Skills';
import { PersonBelts } from '@/components/Sport';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { BadgeIcon } from '@/components/Badges';
import { LevelBlock } from '@/components/Gamification';
import { PostCard, postKey } from '@/components/Feed';
import { PersonAvatar } from '@/components/Media';
import { WriteButton } from '@/components/Messages';
import { FriendQr } from '@/components/Social';
import { TitleTag } from '@/components/Titles';
import { userPosts, type Post } from '@/lib/feed';
import { Button, Buttons, Card, Chips, ErrorBox, Field, Flash, H2, Loading, P, Row, Screen, Stats } from '@/components/ui';
import { achName, isKnown, tierStyle } from '@/lib/achievements';
import { useLoad } from '@/lib/data';
import { flashNext, useFlash } from '@/lib/flash';
import { fmtNum, fmtShort } from '@/lib/format';
import { tn, tx, u } from '@/lib/i18n';
import { useModules } from '@/lib/modules';
import {
  blockUser, cancelFriendRequest, personProfile, PRIVACY_ITEMS, privacyOptions, reportReasons, reportUser, respondFriendRequest,
  sendFriendRequest, unfriend, type PersonProfile, type ReportReason,
} from '@/lib/social';
import { errorText } from '@/lib/supabase';
import { colors, fonts } from '@/theme';

const tons = (kg: number) => (kg >= 1000 ? `${fmtNum(Math.round(kg / 100) / 10)} ${u('t')}` : `${fmtNum(Math.round(kg))} ${u('kg')}`);

/** Profil člověka v komunitě (i vlastní): co dovolí soukromí, přátelství, blokovat, nahlásit. */
export default function PersonPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const flash = useFlash();
  const { data, error, loading, reload } = useLoad(async () => {
    const [p, posts] = await Promise.all([personProfile(id), userPosts(id).catch(() => [] as Post[])]);
    return { p, posts };
  }, [id]);
  const p = data?.p;
  const posts = data?.posts;

  if (error) return <Screen edges={['bottom']}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!p) return <Screen edges={['bottom']}>{loading ? <Loading /> : null}</Screen>;
  const own = p.relation === 'me';
  const hidden = own ? [] : PRIVACY_ITEMS.filter(i => p.hidden.includes(i.key)).map(i => i.label.toLowerCase());

  return (
    <Screen edges={['bottom']} onRefresh={reload} refreshing={loading}>
      <Stack.Screen options={{ title: `@${p.nick}` }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <PersonAvatar name={p.name} path={p.avatar} size={64} id={p.id} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: fonts.display, fontSize: 32, lineHeight: 34, color: colors.ink, textTransform: 'uppercase' }}>{p.name}</Text>
          <P muted>@{p.nick} · {tn(p.friends, '{n} přítel|{n} přátelé|{n} přátel')}</P>
          <TitleTag titleKey={p.title} style={{ marginTop: 4 }} />
        </View>
      </View>
      {p.about ? <P style={{ marginTop: 10 }}>{p.about}</P> : null}

      <View style={{ height: 14 }} />
      <Flash text={flash.msg?.text ?? null} kind={flash.msg?.kind} />
      <RelationPanel p={p} onDone={(m, k) => { flash.show(m, k); reload(); }} />
      {own && p.privacy ? (
        <P small muted style={{ marginTop: 8, marginBottom: 4 }}>
          {tx('Kdo co vidí: {items}', { items: PRIVACY_ITEMS.map(i => `${i.label} – ${privacyOptions().find(o => o.value === p.privacy![i.key])?.label.toLowerCase()}`).join(', ') })}
        </P>
      ) : null}
      <PersonGym id={p.id} />
      <PersonBelts id={p.id} />
      <View style={{ height: 8 }} />

      {p.xp && <LevelBlock xp={p.xp} compact />}
      {p.xp && <PersonSkills id={p.id} />}

      {p.badges && p.badges.length > 0 && <>
        <H2>{tx('Odznaky · {n}', { n: p.badges.length })}</H2>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {p.badges.filter(b => isKnown(b.key)).map(b => (
            <View key={b.key} style={{ width: 72, alignItems: 'center', gap: 4 }} accessible accessibilityLabel={achName(b.key as never)}>
              <BadgeIcon badgeKey={b.key as never} tier={tierStyle(b.tier, b.tiers)} size={52} />
              <Text style={{ fontFamily: fonts.body, fontSize: 11, color: colors.ink, textAlign: 'center' }} numberOfLines={2}>{achName(b.key as never)}</Text>
            </View>
          ))}
        </View>
      </>}

      {p.workouts && <>
        <H2>{tx('Tréninky')}</H2>
        <Stats items={[
          { value: p.workouts.total, label: tx('Celkem') },
          { value: p.workouts.last30, label: tx('Za 30 dní') },
          { value: p.workouts.records.length ? `${fmtNum(p.workouts.records[0].weight)}` : '–', label: tx('Max kg') },
        ]} />
        {p.workouts.recent.map((w, i) => (
          <Row key={i} style={{ paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderColor: colors.lineSoft }}>
            <View style={{ flex: 1 }}>
              <P bold>{w.title}</P>
              <P small muted>{w.exercises ? `${fmtShort(w.date)} · ${tn(w.exercises, '{n} cvik|{n} cviky|{n} cviků')}` : fmtShort(w.date)}</P>
            </View>
            {w.tonnage > 0 && <P bold>{tons(w.tonnage)}</P>}
          </Row>
        ))}
        {p.workouts.records.length > 0 && <>
          <H2>{tx('Rekordy')}</H2>
          {p.workouts.records.map((r, i) => (
            <Row key={i} style={{ paddingVertical: 6, borderTopWidth: i ? 1 : 0, borderColor: colors.lineSoft }}>
              <P style={{ flex: 1 }}>{r.name}</P>
              <P bold>{fmtNum(r.weight)} {u('kg')} × {r.reps}</P>
            </Row>
          ))}
        </>}
      </>}

      {p.weight && p.weight.latest != null && <>
        <H2>{tx('Váha')}</H2>
        <P bold style={{ fontSize: 20 }}>{fmtNum(p.weight.latest)} {u('kg')}</P>
        <P small muted>
          {[p.weight.date && fmtShort(p.weight.date),
            p.weight.first != null && p.weight.first !== p.weight.latest && tx('od začátku {d} kg', { d: `${p.weight.latest > p.weight.first ? '+' : ''}${fmtNum(Math.round((p.weight.latest - p.weight.first) * 10) / 10)}` }),
            p.weight.target != null && tx('cíl {t} kg', { t: fmtNum(p.weight.target) })].filter(Boolean).join(' · ')}
        </P>
      </>}

      {posts && posts.length > 0 && <>
        <H2>{tx('Příspěvky')}</H2>
        {posts.map(x => <PostCard key={postKey(x)} post={x} onRemoved={reload} />)}
      </>}

      {hidden.length > 0 && (
        <P small muted style={{ marginTop: 16 }}>{tx('Nesdílí s tebou: {items}.', { items: hidden.join(', ') })}</P>
      )}

      {own && p.friend_code ? <>
        <H2>{tx('Můj QR kód')}</H2>
        <P small muted style={{ marginBottom: 10 }}>{tx('Kamarád v Posilce klepne na Přátelé → Naskenovat QR a pošle ti žádost.')}</P>
        <FriendQr code={p.friend_code} nick={p.nick} />
      </> : null}

      {!own && <SafetyPanel p={p} onDone={m => { flash.show(m); reload(); }} />}
    </Screen>
  );
}

function RelationPanel({ p, onDone }: { p: PersonProfile; onDone: (msg: string, kind?: 'ok' | 'bad') => void }) {
  const { on } = useModules();
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  async function run(fn: () => Promise<unknown>, msg: string) {
    setBusy(true);
    try { await fn(); onDone(msg); } catch (e) { onDone(errorText(e), 'bad'); } finally { setBusy(false); setConfirm(false); }
  }
  if (p.relation === 'me') {
    return <Buttons><Button kind="primary" title={tx('Upravit profil a soukromí')} onPress={() => router.push('/social-profile')} /></Buttons>;
  }
  if (p.relation === 'friend') {
    return (
      <View style={{ marginBottom: 8 }}>
        <Row style={{ marginBottom: 8 }}>
          <P bold style={{ fontSize: 18 }}>{tx('Přátelé ✓')}</P>
          <Button small kind={confirm ? 'bad' : 'default'} title={confirm ? tx('Opravdu odebrat?') : tx('Odebrat z přátel')} loading={busy}
            onPress={() => (confirm ? run(() => unfriend(p.id), tx('Odebráno z přátel.')) : setConfirm(true))} />
        </Row>
        {on.social && <WriteButton userId={p.id} onError={m => onDone(m, 'bad')} />}
      </View>
    );
  }
  if (p.relation === 'incoming') {
    return (
      <Card panel>
        <P bold>{tx('{name} si tě chce přidat do přátel.', { name: p.name })}</P>
        <Buttons>
          <Button kind="primary" title={tx('Přijmout')} loading={busy} onPress={() => run(() => respondFriendRequest(p.id, true), tx('{name} je teď tvůj přítel 🤝', { name: p.name }))} />
          <Button title={tx('Odmítnout')} disabled={busy} onPress={() => run(() => respondFriendRequest(p.id, false), tx('Žádost odmítnuta.'))} />
        </Buttons>
      </Card>
    );
  }
  if (p.relation === 'outgoing') {
    return (
      <Row style={{ marginBottom: 8 }}>
        <P bold>{tx('Žádost odeslána')}</P>
        <Button small title={tx('Zrušit žádost')} loading={busy} onPress={() => run(() => cancelFriendRequest(p.id), tx('Žádost zrušena.'))} />
      </Row>
    );
  }
  return <Button kind="primary" block title={tx('Přidat do přátel')} loading={busy}
    onPress={() => run(() => sendFriendRequest(p.id), tx('Žádost odeslána ✓'))} style={{ marginBottom: 8 }} />;
}

/** Zablokovat a nahlásit (dole na profilu) */
function SafetyPanel({ p, onDone }: { p: PersonProfile; onDone: (msg: string) => void }) {
  const [mode, setMode] = useState<'block' | 'report' | null>(null);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function block() {
    setBusy(true); setErr(null);
    try { await blockUser(p.id); flashNext(tx('Zablokováno.')); router.back(); }
    catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
  }
  async function report() {
    if (!reason) { setErr(tx('Vyber důvod nahlášení.')); return; }
    setBusy(true); setErr(null);
    try { await reportUser(p.id, reason, note); setMode(null); setNote(''); setReason(null); onDone(tx('Díky, nahlášení jsme dostali a podíváme se na to.')); }
    catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
  }

  return (
    <View style={{ marginTop: 28, borderTopWidth: 1, borderColor: colors.line, paddingTop: 12 }}>
      <Buttons>
        <Button small kind="bad" title={tx('Zablokovat')} onPress={() => setMode(mode === 'block' ? null : 'block')} />
        <Button small kind="bad" title={tx('Nahlásit')} onPress={() => setMode(mode === 'report' ? null : 'report')} />
      </Buttons>
      <Flash text={err} kind="bad" />
      {mode === 'block' && (
        <Card panel>
          <P bold>{tx('Zablokovat @{nick}?', { nick: p.nick })}</P>
          <P small>{tx('Zmizí z tvých přátel, nenajde tě, neuvidí tvůj profil a nepošle ti žádost. Nic se mu neoznámí. Odblokovat jde v Upravit profil.')}</P>
          <Button kind="bad" title={tx('Zablokovat')} loading={busy} onPress={block} style={{ marginTop: 10, alignSelf: 'flex-start' }} />
        </Card>
      )}
      {mode === 'report' && (
        <Card panel>
          <P bold>{tx('Proč @{nick} nahlašuješ?', { nick: p.nick })}</P>
          <View style={{ height: 8 }} />
          <Chips options={reportReasons()} value={reason} onChange={setReason} />
          <Field label={tx('Co se stalo (nepovinné)')} value={note} onChangeText={setNote} multiline maxLength={500} />
          <P small muted style={{ marginBottom: 8 }}>{tx('Nahlášení je anonymní. Chceš-li, aby tě už neobtěžoval/a, taky ho/ji zablokuj.')}</P>
          <Button kind="primary" title={tx('Odeslat nahlášení')} loading={busy} onPress={report} />
        </Card>
      )}
    </View>
  );
}
