import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Share, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { PersonAvatar } from '@/components/Media';
import { Button, Buttons, Card, Field, Flash, ListCard, P, Toggle } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { achName, isKnown, levelFor } from '@/lib/achievements';
import { dayLabel, fmtNum, localDay } from '@/lib/format';
import { useLoad } from '@/lib/data';
import { getLocal, setLocal } from '@/lib/local';
import { tx, u } from '@/lib/i18n';
import {
  cleanNick, friendQrValue, nickFree, nickValid, respondFriendRequest, socialJoin, type Activity, type Person,
} from '@/lib/social';
import { errorText } from '@/lib/supabase';
import { card, colors, fonts, iconCircle, radius } from '@/theme';

/** Řádek člověka: iniciály, jméno, @přezdívka, úroveň; vpravo akce */
export function PersonRow({ p, right, first, onPress }: { p: Person; right?: React.ReactNode; first?: boolean; onPress?: () => void }) {
  const lv = p.xp != null ? levelFor(p.xp) : null;
  return (
    <Pressable onPress={onPress ?? (() => router.push({ pathname: '/person/[id]', params: { id: p.id } }))} accessibilityRole="button"
      style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10,
        borderTopWidth: first ? 0 : 1, borderColor: colors.lineSoft }, pressed && { backgroundColor: colors.surface2 }]}>
      <PersonAvatar name={p.name} path={p.avatar} id={p.id} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: fonts.bodySemi, fontSize: 16, color: colors.ink }} numberOfLines={1}>{p.name}</Text>
        <Text style={{ fontFamily: fonts.body, fontSize: 14, color: colors.muted }} numberOfLines={1}>
          @{p.nick}{lv ? ` · ${tx('Úroveň {n} · {name}', { n: lv.index, name: lv.name })}` : ''}
        </Text>
      </View>
      {right}
    </Pressable>
  );
}

/** Příchozí žádost: přijmout ✓ / odmítnout ✕ */
export function IncomingActions({ p, onDone }: { p: Person; onDone: (msg: string, kind?: 'ok' | 'bad') => void }) {
  const [busy, setBusy] = useState(false);
  async function answer(accept: boolean) {
    setBusy(true);
    try {
      await respondFriendRequest(p.id, accept);
      onDone(accept ? tx('{name} je teď tvůj přítel 🤝', { name: p.name }) : tx('Žádost odmítnuta.'));
    } catch (e) { onDone(errorText(e), 'bad'); }
    finally { setBusy(false); }
  }
  return (
    <View style={{ flexDirection: 'row', gap: 6 }}>
      <IconBtn icon="checkmark" label={tx('Přijmout')} primary onPress={() => answer(true)} disabled={busy} />
      <IconBtn icon="close" label={tx('Odmítnout')} onPress={() => answer(false)} disabled={busy} />
    </View>
  );
}

/** Čtvercové tlačítko jen s ikonou (popisek čte čtečka obrazovky) */
export function IconBtn({ icon, label, onPress, primary, disabled }: {
  icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; primary?: boolean; disabled?: boolean;
}) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} hitSlop={4}
      style={({ pressed }) => [{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.lineStrong, borderRadius: radius.sm,
        backgroundColor: primary ? colors.accent : 'transparent', opacity: disabled ? 0.4 : 1 }, pressed && { backgroundColor: colors.surface2 }]}>
      <Ionicons name={icon} size={22} color={colors.ink} />
    </Pressable>
  );
}

/** QR kód a kód pro přidání do přátel + sdílení pozvánky */
export function FriendQr({ code, nick }: { code: string; nick: string }) {
  return (
    <View style={{ alignItems: 'center', gap: 8 }}>
      <View style={{ ...card, padding: 12 }}>
        <QRCode value={friendQrValue(code)} size={180} color="#15171A" backgroundColor="#FFFFFF" />
      </View>
      <Text style={{ fontFamily: fonts.display, fontSize: 28, letterSpacing: 5, color: colors.ink }}>{code}</Text>
      <Button title={tx('Pozvat přítele')} onPress={() => sharePerson(nick, code)} />
    </View>
  );
}

export function sharePerson(nick: string, code: string) {
  Share.share({ message: tx('Přidej si mě v Posilce 💪 Přezdívka: @{nick} · kód: {code}', { nick, code }) }).catch(() => {});
}

/** Vstup do komunity: přezdívka, 15+ a pravidla */
export function JoinCommunity() {
  const { refreshProfile } = useAuth();
  const [nick, setNick] = useState('');
  const [free, setFree] = useState<boolean | null>(null);
  const [ok, setOk] = useState(false);
  const [rules, setRules] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const n = cleanNick(nick);
  const valid = nickValid(n);

  useEffect(() => {
    if (!valid) return;
    let alive = true;
    const t = setTimeout(() => { nickFree(n).then(f => { if (alive) setFree(f); }).catch(() => {}); }, 400);
    return () => { alive = false; clearTimeout(t); };
  }, [n, valid]);

  async function join() {
    setBusy(true); setMsg(null);
    try { await socialJoin(n, ok); await refreshProfile(); }
    catch (e) { setMsg(errorText(e)); }
    finally { setBusy(false); }
  }

  const hint = !n ? tx('3–20 znaků: malá písmena bez diakritiky, číslice, tečka nebo podtržítko.')
    : !valid ? tx('Přezdívka musí začínat písmenem a mít 3–20 znaků (a–z, 0–9, . _).')
    : free === false ? tx('Tahle přezdívka už je obsazená.') : free ? tx('@{n} je volná ✓', { n }) : ' ';

  return (
    <Card panel>
      <Text style={{ fontFamily: fonts.displayBold, fontSize: 22, color: colors.ink }}>{tx('Cvič s přáteli')}</Text>
      <P small style={{ marginBottom: 10 }}>
        {tx('Založ si profil v komunitě: přátelé uvidí tvé tréninky, rekordy a odznaky – jen to, co jim dovolíš. Váha a jídlo zůstávají jen tvoje.')}
      </P>
      <Field label={tx('Přezdívka')} value={nick} onChangeText={t => { setNick(t); setFree(null); }} autoCapitalize="none" autoCorrect={false}
        placeholder={tx('např. tomas.silny')} maxLength={21} />
      <P small muted style={{ marginTop: -6, marginBottom: 8 }}>{hint}</P>
      <Toggle label={tx('Je mi aspoň 15 let a souhlasím s pravidly komunity')} value={ok} onChange={setOk} />
      <Pressable onPress={() => setRules(!rules)} accessibilityRole="button" style={{ paddingVertical: 6 }}>
        <Text style={{ fontFamily: fonts.bodySemi, fontSize: 14, color: colors.ink, textDecorationLine: 'underline' }}>
          {rules ? tx('Skrýt pravidla') : tx('Přečíst pravidla komunity')}
        </Text>
      </Pressable>
      {rules && <CommunityRules />}
      <Pressable onPress={() => router.push('/privacy')} accessibilityRole="link" style={{ paddingVertical: 6 }}>
        <Text style={{ fontFamily: fonts.bodySemi, fontSize: 14, color: colors.ink, textDecorationLine: 'underline' }}>{tx('Ochrana osobních údajů')}</Text>
      </Pressable>
      <Flash text={msg} kind="bad" />
      <Button kind="primary" block title={tx('Vstoupit do komunity')} onPress={join} loading={busy}
        disabled={!valid || free === false || !ok} style={{ marginTop: 8 }} />
    </Card>
  );
}

export function CommunityRules() {
  const rules = [
    tx('Buď slušný/á. Žádné urážky, obtěžování, výhrůžky ani posměch kvůli postavě.'),
    tx('Žádný spam, reklama ani prodej doplňků a „zaručených“ diet.'),
    tx('Nesdílej cizí fotky ani údaje bez souhlasu.'),
    tx('Žádné rady, které můžou ublížit (extrémní hladovění, nebezpečné látky).'),
    tx('Co se ti nelíbí, nahlas nebo zablokuj – podíváme se na to.'),
    tx('Za porušení pravidel můžeme obsah skrýt nebo účet zablokovat.'),
  ];
  return (
    <View style={{ gap: 4, marginBottom: 6 }}>
      {rules.map((r, i) => <P small key={i}>{i + 1}. {r}</P>)}
    </View>
  );
}

const FRIENDS_PROMPT_KEY = 'friendsPromptOff';

/**
 * Karta na Přehledu: kdo v komunitě není → pozvánka (jde zavřít ✕);
 * kdo je → oranžově čekající žádosti, jinak jeden řádek „Přátelé · n“.
 */
export function FriendsCard({ joined, friends, activity }: { joined: boolean; friends: Person[] | null; activity?: Activity[] | null }) {
  const [hidden, setHidden] = useState(false);
  const { data: off } = useLoad(async () => (await getLocal(FRIENDS_PROMPT_KEY)) === '1', []);
  if (!joined) {
    if (hidden || off !== false) return null;
    return (
      <Card panel style={{ marginTop: 12 }}>
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <Ionicons name="people" size={26} color={colors.ink} />
          <Text style={{ fontFamily: fonts.displayBold, fontSize: 22, color: colors.ink, flex: 1 }}>{tx('Cvič s přáteli')}</Text>
          <IconBtn icon="close" label={tx('Teď ne')} onPress={() => { setHidden(true); setLocal(FRIENDS_PROMPT_KEY, '1'); }} />
        </View>
        <P style={{ marginTop: 6 }}>{tx('Přidej si kamarády, koukni na jejich rekordy a odznaky. Co uvidí oni, určuješ ty.')}</P>
        <Buttons><Button kind="primary" title={tx('Přátelé')} onPress={() => router.push('/friends')} /></Buttons>
      </Card>
    );
  }
  const incoming = friends?.filter(p => p.relation === 'incoming') ?? [];
  const count = friends?.filter(p => p.relation === 'friend').length ?? 0;
  if (incoming.length) {
    return (
      <Card panel onPress={() => router.push('/friends')} style={{ marginTop: 12 }}>
        <Text style={{ fontFamily: fonts.displayBold, fontSize: 20, color: colors.ink }}>
          {tx('Žádosti o přátelství · {n}', { n: incoming.length })}
        </Text>
        <P small>{incoming.slice(0, 3).map(p => `${p.name} (@${p.nick})`).join(', ')}</P>
      </Card>
    );
  }
  return (
    <ListCard style={{ marginTop: 8 }}>
    <Pressable onPress={() => router.push('/friends')} accessibilityRole="button"
      style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13, borderTopWidth: 1, borderColor: colors.line }, pressed && { opacity: 0.7 }]}>
      <View style={iconCircle(36)}><Ionicons name="people-outline" size={19} color={colors.ink} /></View>
      <Text style={{ fontFamily: fonts.displayBold, fontSize: 18, color: colors.ink, flex: 1 }}>
        {count ? tx('Přátelé · {n}', { n: count }) : tx('Přidej si přátele')}
      </Text>
      <Ionicons name="chevron-forward" size={18} color={colors.faint} />
    </Pressable>
    {activity?.slice(0, 5).map((a, i) => <ActivityRow key={`${a.kind}${a.user_id}${a.at}${i}`} a={a} />)}
    {count > 0 && activity && activity.length === 0 ? (
      <P small muted style={{ paddingVertical: 10, borderTopWidth: 1, borderColor: colors.lineSoft }}>{tx('Přátelé za poslední 2 týdny nic nesdíleli.')}</P>
    ) : null}
    </ListCard>
  );
}

/** Řádek aktivity přítele: trénink (tuny, rekordy) nebo odznak */
function ActivityRow({ a }: { a: Activity }) {
  const when = dayLabel(localDay(a.at));
  let icon: keyof typeof Ionicons.glyphMap = 'barbell';
  let text: string;
  let extra: string | null = null;
  if (a.kind === 'workout') {
    const t = a.data.tonnage;
    text = tx('Trénink: {title}', { title: a.data.title });
    const rec = a.data.records.map(r => `${r.name} ${fmtNum(r.weight)} ${u('kg')}`).join(', ');
    extra = [t > 0 ? (t >= 1000 ? `${fmtNum(Math.round(t / 100) / 10)} ${u('t')}` : `${fmtNum(Math.round(t))} ${u('kg')}`) : null,
      rec ? tx('rekord {what} 🏆', { what: rec }) : null].filter(Boolean).join(' · ') || null;
  } else {
    icon = 'ribbon';
    text = isKnown(a.data.key) ? tx('Odznak: {name}', { name: achName(a.data.key as never) }) : tx('Nový odznak');
  }
  return (
    <Pressable onPress={() => router.push({ pathname: '/person/[id]', params: { id: a.user_id } })} accessibilityRole="button"
      style={({ pressed }) => [{ flexDirection: 'row', gap: 12, paddingVertical: 11, borderTopWidth: 1, borderColor: colors.lineSoft }, pressed && { opacity: 0.7 }]}>
      <View style={iconCircle(36)}><Ionicons name={`${icon}-outline` as never} size={18} color={colors.ink} /></View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: fonts.bodySemi, fontSize: 15, color: colors.ink }} numberOfLines={1}>{a.name} · {text}</Text>
        <Text style={{ fontFamily: fonts.body, fontSize: 13, color: colors.muted }} numberOfLines={2}>{[when, extra].filter(Boolean).join(' · ')}</Text>
      </View>
    </Pressable>
  );
}
