import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Bar } from '@/components/Gamification';
import { CircleNote, GchReward, gchKindLabel, gchStatus } from '@/components/GymChallenges';
import { PersonAvatar } from '@/components/Media';
import { Button, ErrorBox, Flash, H2, Kicker, Loading, P, Row, Screen } from '@/components/ui';
import { gcMetric, gcProgress, gcValue } from '@/lib/competitions';
import { useLoad } from '@/lib/data';
import { fmtShort } from '@/lib/format';
import { gymChallengeCancel, gymChallengeGet, gymChallengeJoin, gymChallengeLeave } from '@/lib/gymChallenges';
import { tn, tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';
import { errorText } from '@/lib/supabase';
import { colors, fonts } from '@/theme';

/** Výzva posilovny: postup, přidat se / odejít, pořadí účastníků, zrušení pro tým */
export default function GymChallengeScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { on } = useModules();
  const { data: c, error, reload } = useLoad(() => gymChallengeGet(id), [id]);
  const [busy, setBusy] = useState<string | null>(null);
  const [armed, setArmed] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; kind: 'ok' | 'bad' } | null>(null);
  if (error) return <Screen edges={['bottom']}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!c) return <Screen edges={['bottom']}><Loading /></Screen>;

  const m = gcMetric(c.metric);
  const open = c.status === 'running' || c.status === 'upcoming';
  const together = c.kind === 'together';
  const value = together ? c.total : c.mine ?? 0;
  async function run(key: string, fn: () => Promise<void>, ok: string) {
    setBusy(key); setMsg(null);
    try { await fn(); if (ok) setMsg({ text: ok, kind: 'ok' }); reload(); } catch (e) { setMsg({ text: errorText(e), kind: 'bad' }); } finally { setBusy(null); setArmed(null); }
  }

  return (
    <Screen edges={['bottom']} onRefresh={reload}>
      <Stack.Screen options={{ title: tx('VÝZVA POSILOVNY') }} />
      <Pressable onPress={() => router.push({ pathname: '/gym/[id]', params: { id: c.gym.id } })} accessibilityRole="link">
        <Kicker>{c.gym.name} · {gchKindLabel(c.kind)}</Kicker>
      </Pressable>
      <Text style={{ fontFamily: fonts.display, fontSize: 32, lineHeight: 34, color: colors.ink, textTransform: 'uppercase', marginBottom: 4 }}>{c.title}</Text>
      <P small muted>{m.label} · {fmtShort(c.starts_on)} – {fmtShort(c.ends_on)} · {gchStatus(c)}</P>
      {c.description ? <P style={{ marginTop: 8 }}>{c.description}</P> : null}
      <Flash text={msg?.text ?? null} kind={msg?.kind} />

      {(together || c.joined) && c.status !== 'cancelled' && (
        <View style={{ marginVertical: 12 }}>
          <Text style={{ fontFamily: fonts.display, fontSize: 40, color: colors.ink }}>{gcProgress(c.metric, value, c.target)}</Text>
          <P small muted style={{ marginBottom: 6 }}>
            {together ? tn(c.participants, 'dohromady · {n} člověk|dohromady · {n} lidé|dohromady · {n} lidí') : tx('tvůj postup')}
          </P>
          <Bar ratio={value / c.target} height={12} />
          {!together && (c.mine ?? 0) >= c.target && <P bold style={{ marginTop: 6 }}>{tx('Splněno 🎉')}</P>}
          {together && c.completed && <P bold style={{ marginTop: 6 }}>{tx('Cíl splněn 🎉')}</P>}
        </View>
      )}
      <P small muted style={{ marginTop: together || c.joined ? 0 : 12 }}>
        {together
          ? tx('Počítá se součet všech, kdo se přidali ({hint}).', { hint: m.hint })
          : tx('Každý sám za sebe: {target} ({hint}).', { target: m.amount(c.target), hint: m.hint })}
      </P>

      {open && !c.joined && (c.eligible
        ? (
          <View style={{ marginTop: 12, gap: 6 }}>
            <Button kind="primary" title={tx('Přidat se')} loading={busy === 'join'} onPress={() => run('join', () => gymChallengeJoin(c.id), tx('Jsi ve výzvě – do toho! 💪'))}
              style={{ alignSelf: 'flex-start' }} />
            <P small muted>{tx('Ostatní účastníci uvidí tvoje jméno a výsledek. Počítá se, co zapíšeš v Posilce od začátku výzvy.')}</P>
          </View>
        ) : <View style={{ marginTop: 12 }}><CircleNote gymId={c.gym.id} social={c.social} onChanged={reload} /></View>)}

      {c.people.length > 0 && <>
        <H2>{together ? tx('Kdo nejvíc přispěl') : tx('Pořadí')}</H2>
        {c.people.map((r, i) => (
          <Pressable key={r.id} onPress={() => router.push({ pathname: '/person/[id]', params: { id: r.id } })} accessibilityRole="button" testID="gch-person">
            <Row style={{ gap: 10, paddingVertical: 6, borderTopWidth: i ? 1 : 0, borderColor: colors.lineSoft,
              backgroundColor: r.me ? colors.accentSoft : 'transparent', paddingHorizontal: r.me ? 8 : 0, borderRadius: r.me ? 10 : 0 }}>
              <Text style={{ fontFamily: fonts.display, fontSize: 20, width: 26, color: colors.ink }}>{i + 1}</Text>
              <PersonAvatar name={r.name} path={r.avatar} id={r.id} size={32} />
              <P bold style={{ flex: 1 }} numberOfLines={1}>{r.name}{r.me ? tx(' (ty)') : ''}</P>
              {!together && r.done && <Text accessibilityLabel={tx('Splněno 🎉')} style={{ fontSize: 16 }}>✓</Text>}
              <Text style={{ fontFamily: fonts.display, fontSize: 18, color: colors.ink }}>{gcValue(c.metric, r.v)}</Text>
            </Row>
          </Pressable>
        ))}
      </>}
      {c.people.length === 0 && c.status !== 'cancelled' && <P small muted style={{ marginTop: 12 }}>{tx('Zatím se nikdo nepřidal.')}</P>}
      {on.gamification && c.status !== 'cancelled' && <GchReward />}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 18 }}>
        {open && c.joined && (
          <Button small kind={armed === 'leave' ? 'bad' : 'default'} title={armed === 'leave' ? tx('Opravdu odejít z výzvy?') : tx('Odejít z výzvy')}
            loading={busy === 'leave'} onPress={() => (armed === 'leave' ? run('leave', () => gymChallengeLeave(c.id), tx('Odešel/odešla jsi z výzvy.')) : setArmed('leave'))} />
        )}
        {open && c.can_manage && (
          <Button small kind={armed === 'cancel' ? 'bad' : 'default'} title={armed === 'cancel' ? tx('Opravdu zrušit výzvu?') : tx('Zrušit výzvu')}
            loading={busy === 'cancel'} onPress={() => (armed === 'cancel' ? run('cancel', () => gymChallengeCancel(c.id), tx('Výzva je zrušená.')) : setArmed('cancel'))} />
        )}
      </View>
    </Screen>
  );
}
