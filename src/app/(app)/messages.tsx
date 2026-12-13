import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { PersonAvatar } from '@/components/Media';
import { UnreadDot } from '@/components/Messages';
import { PersonRow } from '@/components/Social';
import { Button, Empty, ErrorBox, Flash, H2, Loading, P, Screen } from '@/components/ui';
import { useLoad } from '@/lib/data';
import { useFlash } from '@/lib/flash';
import { tx } from '@/lib/i18n';
import { dmOpen, dmThreads, msgTime, useDmEvents, type DmThread } from '@/lib/messages';
import { myFriends, type Person } from '@/lib/social';
import { errorText } from '@/lib/supabase';
import { colors, fonts } from '@/theme';

/** Zprávy: konverzace (nejnovější nahoře) a přátelé, kterým jde napsat */
export default function Messages() {
  const flash = useFlash();
  const [err, setErr] = useState<string | null>(null);
  const { data, error, loading, reload } = useLoad(async () => {
    const [threads, all] = await Promise.all([dmThreads(), myFriends().catch(() => [] as Person[])]);
    // my_friends vrací i čekající žádosti – psát jde jen přátelům
    const friends = all.filter(f => f.relation === 'friend');
    return { threads, friends };
  }, []);
  useDmEvents(null, reload);

  async function write(p: Person) {
    setErr(null);
    try { router.push({ pathname: '/chat/[id]', params: { id: await dmOpen(p.id) } }); } catch (e) { setErr(errorText(e)); }
  }

  if (error) return <Screen edges={['bottom']}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!data) return <Screen edges={['bottom']}><Loading /></Screen>;
  const withThread = new Set(data.threads.map(t => t.other));
  const others = data.friends.filter(f => !withThread.has(f.id));
  return (
    <Screen edges={['bottom']} onRefresh={reload} refreshing={loading}>
      <Flash text={flash.msg?.text ?? null} kind={flash.msg?.kind} />
      <Flash text={err} kind="bad" />
      {data.threads.length === 0 && data.friends.length > 0 && <Empty>{tx('Zatím žádné zprávy. Vyber přítele a napiš mu.')}</Empty>}
      {data.threads.map((t, i) => <ThreadRow key={t.id} t={t} first={i === 0} />)}
      {data.friends.length === 0 ? <>
        <Empty>{tx('Psát si můžeš s přáteli. Nejdřív si nějaké přidej.')}</Empty>
        <Button kind="primary" title={tx('Najít přátele')} onPress={() => router.push('/friends')} />
      </> : others.length > 0 && <>
        <View style={{ height: 16 }} />
        <H2>{tx('Napsat příteli')}</H2>
        {others.map((f, i) => <PersonRow key={f.id} p={f} first={i === 0} onPress={() => write(f)}
          right={<Text style={{ fontFamily: fonts.display, fontSize: 15, color: colors.ink }}>{tx('NAPSAT')}</Text>} />)}
      </>}
      <P small muted style={{ marginTop: 16 }}>{tx('Zprávy jsou jen mezi přáteli. Kdo tě obtěžuje, toho zablokuj nebo nahlas jeho zprávu (podrž ji prstem).')}</P>
    </Screen>
  );
}

function ThreadRow({ t, first }: { t: DmThread; first: boolean }) {
  const bold = t.unread > 0;
  const preview = t.last_removed ? tx('Zpráva smazána') : `${t.last_mine ? tx('Ty: ') : ''}${t.last_body ?? ''}`;
  return (
    <Pressable onPress={() => router.push({ pathname: '/chat/[id]', params: { id: t.id } })} accessibilityRole="button"
      accessibilityLabel={bold ? tx('{name}, nepřečtené: {n}', { name: t.name, n: t.unread }) : t.name}
      style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12,
        borderTopWidth: first ? 0 : 1, borderColor: colors.lineSoft }, pressed && { backgroundColor: colors.surface2 }]}>
      <PersonAvatar name={t.name} path={t.avatar} size={48} id={t.other} />
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
          <Text style={{ flex: 1, fontFamily: bold ? fonts.bodySemi : fonts.bodyMedium, fontSize: 16, color: colors.ink }} numberOfLines={1}>{t.name}</Text>
          <Text style={{ fontFamily: fonts.body, fontSize: 13, color: bold ? colors.ink : colors.muted }}>{msgTime(t.last_at)}</Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={{ flex: 1, fontFamily: bold ? fonts.bodySemi : fonts.body, fontSize: 14, color: bold ? colors.ink : colors.muted,
            fontStyle: t.last_removed ? 'italic' : 'normal' }} numberOfLines={1}>{preview}</Text>
          {bold && <UnreadDot n={t.unread} />}
        </View>
      </View>
    </Pressable>
  );
}
