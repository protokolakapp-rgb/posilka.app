import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { BadgeIcon } from '@/components/Badges';
import { Button, Buttons, Card, Chips, Field, Flash, P, Row } from '@/components/ui';
import { achName, isSpecial, levelFor, specialTier, thousands, type Earned, type Xp } from '@/lib/achievements';
import {
  challengeProgress, daysLeft, KUDOS_PRESETS, leftText, metricInfo, sendKudos,
  type ClientChallenge, type TrainerChallenge,
} from '@/lib/challenges';
import { dayOffset, fmtShort, localDay } from '@/lib/format';
import { errorText } from '@/lib/supabase';
import { box, colors, fonts, radius } from '@/theme';
import { tn, tx } from '@/lib/i18n';

/** Tenký pruh postupu (oranžová na šedé) */
export function Bar({ ratio, height = 6, dark }: { ratio: number; height?: number; dark?: boolean }) {
  return (
    <View style={{ height, borderRadius: radius.pill, overflow: 'hidden', backgroundColor: dark ? colors.track : colors.surface2 }}>
      <View style={{ height, borderRadius: radius.pill, width: `${Math.round(Math.max(0, Math.min(1, ratio)) * 100)}%`, backgroundColor: dark ? colors.ink : colors.accent }} />
    </View>
  );
}

// ---------- úroveň ----------

/** Úroveň a XP: „ÚROVEŇ 2 · PRAVIDELNÝ“, pruh k další úrovni, XP za měsíc */
export function LevelBlock({ xp, onPress, compact, inline }: { xp: Xp; onPress?: () => void; compact?: boolean; inline?: boolean }) {
  const lv = levelFor(xp.total);
  const body = (
    <View style={{ flex: 1 }}>
      <Row>
        <Text style={{ fontFamily: fonts.displayBold, fontSize: compact ? 18 : 22, color: colors.ink }}>{tx('Úroveň {n} · {name}', { n: lv.index, name: lv.name })}
        </Text>
        <Text style={{ fontFamily: fonts.displayBold, fontSize: 15, color: colors.ink }}>{thousands(xp.total)} XP</Text>
      </Row>
      <View style={{ marginTop: 6 }}><Bar ratio={lv.ratio} height={8} /></View>
      <P small muted style={{ marginTop: 4 }}>
        {lv.next ? tx('Do úrovně {nextName}: {p1} XP', { nextName: lv.nextName, p1: thousands(lv.next - xp.total) }) : tx('Nejvyšší úroveň!')}{' '}{tx('· tento měsíc {n} XP', { n: thousands(xp.month) })}
      </P>
    </View>
  );
  if (!onPress) return <View style={{ ...box, padding: 16, marginBottom: 8 }}>{body}</View>;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={tx('Úroveň {index} {name}, {total} XP', { index: lv.index, name: lv.name, total: xp.total })}
      style={({ pressed }) => [inline ? { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 16 }
        : { ...box, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 16, marginBottom: 8 }, pressed && { backgroundColor: colors.surface2 }]}>
      {body}
      <Ionicons name="chevron-forward" size={18} color={colors.faint} />
    </Pressable>
  );
}

// ---------- výzvy: klient ----------

export function ClientChallengeCard({ c, optedIn, busy, onJoin, onLeave }: {
  c: ClientChallenge; optedIn: boolean; busy: boolean; onJoin: () => void; onLeave: () => void;
}) {
  const m = metricInfo(c.metric);
  const left = daysLeft(c.ends_on, dayOffset(0));
  const done = !!c.completed_at;
  const notStarted = c.starts_on > dayOffset(0);
  return (
    <Card panel={!c.joined && left > 0}>
      <Row style={{ alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: fonts.bodySemi, fontSize: 11, letterSpacing: 0.9, textTransform: 'uppercase', color: c.joined ? colors.muted : colors.ink }}>{tx('Výzva od trenéra ·')} {fmtShort(c.starts_on)} – {fmtShort(c.ends_on)}
          </Text>
          <Text style={{ fontFamily: fonts.displayBold, fontSize: 22, lineHeight: 24, color: colors.ink, marginTop: 2 }}>{c.title}</Text>
          <P small style={{ marginTop: 2 }}>{tx('Cíl: {v}', { v: m.amount(c.target) })}</P>
        </View>
        {done && <BadgeIcon badgeKey="challenge" tier="gold" size={44} />}
      </Row>
      <View style={{ marginTop: 8 }}><Bar ratio={c.value / c.target} dark={!c.joined} /></View>
      <P small style={{ marginTop: 4 }}>
        {challengeProgress(c.metric, c.value, c.target)} · {done ? tx('splněno ✓') : notStarted ? tx('začíná {p0}', { p0: fmtShort(c.starts_on) }) : leftText(left)}
      </P>
      {!c.joined && left > 0 && (
        <Buttons><Button kind="primary" title={tx('Přijmout výzvu')} onPress={onJoin} loading={busy} /></Buttons>
      )}
      {c.joined && !done && left > 0 && (
        <Pressable onPress={onLeave} accessibilityRole="button" style={{ alignSelf: 'flex-start', marginTop: 6 }}>
          <Text style={{ fontFamily: fonts.body, fontSize: 13, color: colors.muted, textDecorationLine: 'underline' }}>{tx('Odstoupit z výzvy')}</Text>
        </Pressable>
      )}
      {c.joined && c.ranking && c.ranking.length > 1 && (
        <View style={{ marginTop: 8 }}>
          <Text style={{ fontFamily: fonts.bodySemi, fontSize: 11, letterSpacing: 0.9, textTransform: 'uppercase', color: colors.muted }}>{tx('Pořadí')}</Text>
          {c.ranking.slice(0, 5).map((r, i) => (
            <Row key={`${r.name}-${i}`} style={{ paddingVertical: 2 }}>
              <P small bold={r.me}>{i + 1}. {r.name}{r.me ? tx(' (ty)') : ''}</P>
              <P small bold={r.me}>{challengeProgress(c.metric, r.value, c.target).split(' / ')[0]}{c.metric === 'tonnage' ? ' t' : ''}</P>
            </Row>
          ))}
        </View>
      )}
      {c.joined && !optedIn && (
        <Pressable onPress={() => router.push('/leaderboard')} accessibilityRole="link" style={{ marginTop: 6 }}>
          <Text style={{ fontFamily: fonts.body, fontSize: 13, color: colors.ink, textDecorationLine: 'underline' }}>{tx('Pořadí ve výzvě uvidíš, když se přidáš do žebříčku →')}</Text>
        </Pressable>
      )}
    </Card>
  );
}

// ---------- výzvy: trenér ----------

export function TrainerChallengeCard({ c, onDelete, deleting }: { c: TrainerChallenge; onDelete: () => void; deleting: boolean }) {
  const [confirm, setConfirm] = useState(false);
  const m = metricInfo(c.metric);
  const left = daysLeft(c.ends_on, dayOffset(0));
  const done = c.participants.filter(p => p.completed_at).length;
  return (
    <Card>
      <Row style={{ alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: fonts.bodySemi, fontSize: 11, letterSpacing: 0.9, textTransform: 'uppercase', color: colors.muted }}>
            {fmtShort(c.starts_on)} – {fmtShort(c.ends_on)} · {leftText(left)}
          </Text>
          <Text style={{ fontFamily: fonts.displayBold, fontSize: 22, lineHeight: 24, color: colors.ink, marginTop: 2 }}>{c.title}</Text>
          <P small style={{ marginTop: 2 }}>{tx('Cíl: {v}', { v: m.amount(c.target) })} · {c.all_clients ? tx('pro všechny klienty') : tn(c.invited, 'pro {n} klienta|pro {n} klienty|pro {n} klientů')}</P>
          <P small bold style={{ marginTop: 2 }}>{tx('Přijalo {n} z {of} · splnilo {done}', { n: c.participants.length, of: c.invited, done })}</P>
        </View>
        <Pressable onPress={() => (confirm ? onDelete() : setConfirm(true))} disabled={deleting}
          accessibilityRole="button" accessibilityLabel={confirm ? tx('Opravdu smazat výzvu') : tx('Smazat výzvu')}
          style={{ padding: 6, borderWidth: confirm ? 1 : 0, borderColor: colors.bad, borderRadius: radius.sm, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Ionicons name="trash-outline" size={20} color={confirm ? colors.bad : colors.ink} />
          {confirm && <Text style={{ fontFamily: fonts.bodySemi, fontSize: 12, color: colors.bad, textTransform: 'uppercase' }}>{tx('Smazat?')}</Text>}
        </Pressable>
      </Row>
      {c.participants.map(p => (
        <View key={p.client_id} style={{ marginTop: 8 }}>
          <Row>
            <P small bold>{p.name}{p.completed_at ? ' ✓' : ''}</P>
            <P small>{challengeProgress(c.metric, p.value, c.target)}</P>
          </Row>
          <View style={{ marginTop: 3 }}><Bar ratio={p.value / c.target} /></View>
        </View>
      ))}
      {c.participants.length === 0 && <P small muted style={{ marginTop: 6 }}>{tx('Zatím ji nikdo nepřijal – klienti ji vidí na svém přehledu.')}</P>}
    </Card>
  );
}

// ---------- pochvala (trenér v detailu klienta) ----------

const CUSTOM = '__custom__';

export function KudosForm({ clientId, onSent, onCancel }: { clientId: string; onSent: () => void; onCancel: () => void }) {
  const [title, setTitle] = useState<string>(KUDOS_PRESETS[0]);
  const [custom, setCustom] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const finalTitle = title === CUSTOM ? custom.trim() : tx(title);
  async function send() {
    if (!finalTitle) { setErr(tx('Napiš název pochvaly.')); return; }
    setBusy(true); setErr(null);
    try { await sendKudos(clientId, finalTitle, message.trim()); onSent(); }
    catch (e) { setErr(errorText(e)); setBusy(false); }
  }
  return (
    <View style={{ ...box, padding: 16, marginTop: 8 }}>
      <Chips label={tx('Pochvala')} options={[...KUDOS_PRESETS.map(k => ({ value: k, label: tx(k) })), { value: CUSTOM, label: tx('Vlastní…') }]}
        value={title} onChange={setTitle} />
      {title === CUSTOM && <Field label={tx('Název pochvaly')} value={custom} onChangeText={setCustom} maxLength={60} placeholder={tx('např. Nejlepší dřep měsíce')} />}
      <Field label={tx('Zpráva (nepovinné)')} value={message} onChangeText={setMessage} maxLength={500} multiline placeholder={tx('např. Ten poslední trénink byl parádní.')} />
      <Flash text={err} kind="bad" />
      <P small muted style={{ marginBottom: 8 }}>{tx('Klient uvidí pochvalu jako odznak s oslavou. Pochvala nedává XP, aby byl žebříček férový.')}</P>
      <Buttons>
        <Button kind="primary" title={tx('Poslat pochvalu')} onPress={send} loading={busy} />
        <Button title={tx('Zrušit')} onPress={onCancel} />
      </Buttons>
    </View>
  );
}

// ---------- seznam zvláštních odznaků (pochvaly, cíle, výzvy) ----------

export function SpecialList({ earned, empty }: { earned: Earned[]; empty?: string }) {
  const list = earned.filter(e => isSpecial(e.key)).sort((a, b) => b.earned_at.localeCompare(a.earned_at));
  if (!list.length) return empty ? <P small muted>{empty}</P> : null;
  return <>
    {list.map(e => (
      <Row key={e.id} style={{ gap: 10, paddingVertical: 6, alignItems: 'flex-start' }}>
        <BadgeIcon badgeKey={e.key} tier={isSpecial(e.key) ? specialTier(e.key) : null} size={36} />
        <View style={{ flex: 1 }}>
          <P bold>{e.label || achName(e.key)}</P>
          <P small muted>{achName(e.key)} · {fmtShort(localDay(e.earned_at))}</P>
          {e.note ? <P small style={{ marginTop: 2 }}>„{e.note}“</P> : null}
        </View>
      </Row>
    ))}
  </>;
}
