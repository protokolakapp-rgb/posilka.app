import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { GcCard } from '@/components/Competitions';
import { PersonAvatar } from '@/components/Media';
import { Button, Card, ErrorBox, Flash, H2, Loading, P, Row, Screen } from '@/components/ui';
import { daysLeft } from '@/lib/challenges';
import { gcValue, getGroupChallenge, inviteToGroupChallenge, leaveGroupChallenge } from '@/lib/competitions';
import { useLoad } from '@/lib/data';
import { flashNext, useFlash } from '@/lib/flash';
import { dayOffset } from '@/lib/format';
import { tn, tx } from '@/lib/i18n';
import { myFriends } from '@/lib/social';
import { errorText } from '@/lib/supabase';
import { colors, fonts } from '@/theme';

/** Detail výzvy mezi přáteli: pořadí účastníků, pozvat další, odejít / smazat. */
export default function GroupChallengePage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const flash = useFlash();
  const { data, error, loading, reload } = useLoad(async () => {
    const [c, friends] = await Promise.all([getGroupChallenge(id), myFriends().catch(() => [])]);
    return { c, friends: friends.filter(f => f.relation === 'friend') };
  }, [id]);
  const [inviting, setInviting] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (error) return <Screen edges={['bottom']}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!data) return <Screen edges={['bottom']}>{loading ? <Loading /> : null}</Screen>;
  const { c, friends } = data;
  const joined = c.members.filter(m => m.status === 'joined');
  const invited = c.members.filter(m => m.status === 'invited');
  const canInvite = c.my_status === 'joined' && daysLeft(c.ends_on, dayOffset(0)) > 0;
  const free = friends.filter(f => !c.members.some(m => m.id === f.id));

  async function invite() {
    setBusy(true); setErr(null);
    try { const n = await inviteToGroupChallenge(c.id, picked); flash.show(tn(n, 'Pozvánka odeslána|Pozvánky odeslány: {n}|Pozvánky odeslány: {n}')); setPicked([]); setInviting(false); reload(); }
    catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
  }
  async function leave() {
    setBusy(true); setErr(null);
    try { await leaveGroupChallenge(c.id); flashNext(c.mine ? tx('Výzva smazána.') : tx('Odešel/a jsi z výzvy.')); router.back(); }
    catch (e) { setErr(errorText(e)); setBusy(false); }
  }

  return (
    <Screen edges={['bottom']} onRefresh={reload} refreshing={loading}>
      <Stack.Screen options={{ title: tx('VÝZVA') }} />
      <Flash text={flash.msg?.text ?? null} kind={flash.msg?.kind} />
      <GcCard key={`${c.my_status}${c.joined}`} c={c} onChanged={m => { flash.show(m); reload(); }} />

      <H2>{tx('Pořadí')}</H2>
      {joined.map((m, i) => (
        <Pressable key={m.id} onPress={() => router.push({ pathname: '/person/[id]', params: { id: m.id } })} accessibilityRole="button">
          <Row style={{ borderTopWidth: i ? 1 : 0, borderColor: colors.lineSoft, paddingVertical: 8, gap: 10,
            backgroundColor: m.me ? colors.accentSoft : 'transparent', paddingHorizontal: m.me ? 10 : 0, borderRadius: m.me ? 10 : 0 }}>
            <Text style={{ fontFamily: fonts.display, fontSize: 24, width: 32, color: colors.ink }}>{i + 1}</Text>
            <PersonAvatar name={m.name} path={m.avatar} size={34} id={m.id} />
            <View style={{ flex: 1 }}>
              <P bold numberOfLines={1}>{m.name}{m.me ? tx(' (ty)') : ''}</P>
              <P small muted={!m.me}>@{m.nick}{m.completed_at ? ` · ${tx('splněno ✓')}` : ''}</P>
            </View>
            <Text style={{ fontFamily: fonts.display, fontSize: 20, color: colors.ink }}>{gcValue(c.metric, m.value ?? 0)}</Text>
          </Row>
        </Pressable>
      ))}
      {invited.length > 0 && (
        <P small muted style={{ marginTop: 8 }}>{tx('Pozvaní: {names}', { names: invited.map(m => '@' + m.nick).join(', ') })}</P>
      )}

      {canInvite && free.length > 0 && (!inviting
        ? <Button title={tx('Pozvat přátele')} onPress={() => setInviting(true)} style={{ marginTop: 14, alignSelf: 'flex-start' }} />
        : (
          <Card style={{ marginTop: 14 }}>
            <P bold>{tx('Koho pozvat?')}</P>
            {free.map(f => {
              const on = picked.includes(f.id);
              return (
                <Pressable key={f.id} onPress={() => setPicked(p => (on ? p.filter(x => x !== f.id) : [...p, f.id]))}
                  accessibilityRole="checkbox" accessibilityState={{ checked: on }}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 }}>
                  <View style={{ width: 24, height: 24, borderWidth: 1.5, borderColor: on ? colors.accent : colors.lineStrong, borderRadius: 6, backgroundColor: on ? colors.accent : colors.surface, alignItems: 'center', justifyContent: 'center' }}>
                    {on && <Text style={{ color: colors.ink, fontSize: 14 }}>✓</Text>}
                  </View>
                  <PersonAvatar name={f.name} path={f.avatar} size={30} id={f.id} />
                  <P>{f.name} · @{f.nick}</P>
                </Pressable>
              );
            })}
            <Button kind="primary" title={tx('Poslat pozvánky')} disabled={!picked.length} loading={busy} onPress={invite} style={{ marginTop: 8, alignSelf: 'flex-start' }} />
          </Card>
        ))}

      <Flash text={err} kind="bad" />
      {c.my_status && (
        <Button small kind="bad" style={{ marginTop: 24, alignSelf: 'flex-start' }} loading={busy}
          title={confirm ? (c.mine ? tx('Opravdu smazat výzvu všem?') : tx('Opravdu odejít?')) : c.mine ? tx('Smazat výzvu') : c.my_status === 'invited' ? tx('Odmítnout pozvánku') : tx('Odejít z výzvy')}
          onPress={() => (confirm || c.my_status === 'invited' ? leave() : setConfirm(true))} />
      )}
    </Screen>
  );
}
