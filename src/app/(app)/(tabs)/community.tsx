import { GymsSection } from '@/components/Gyms';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ChallengesSection, RankingSection } from '@/components/Competitions';
import { GroupsSection } from '@/components/Groups';
import { PostCard, postKey, ShareSuggestionCard } from '@/components/Feed';
import { MessagesButton } from '@/components/Messages';
import { FriendsCard, JoinCommunity } from '@/components/Social';
import { Button, Chips, Empty, ErrorBox, Flash, H1, Loading, P, Row, Screen } from '@/components/ui';
import { useMe } from '@/lib/auth';
import { useLoad } from '@/lib/data';
import { getFeed, type Post } from '@/lib/feed';
import { useFlash } from '@/lib/flash';
import { tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';
import { myFriends } from '@/lib/social';
import { errorText } from '@/lib/supabase';
import { colors } from '@/theme';

/** Komunita: příspěvky přátel / všech, nový příspěvek, přátelé. */
export default function Community() {
  const me = useMe();
  const joined = !!(me.nick && me.social_ok_at);
  return joined ? <Sections /> : (
    <Screen>
      <H1>{tx('Komunita')}</H1>
      <JoinCommunity />
    </Screen>
  );
}

type Section = 'feed' | 'groups' | 'gyms' | 'challenges' | 'ranking';

/** Komunita má části: Příspěvky, Skupiny, Posilovny, Výzvy, Žebříček */
function Sections() {
  const { on } = useModules();
  const [section, setSection] = useState<Section>('feed');
  const flash = useFlash();
  const options: { value: Section; label: string }[] = [
    { value: 'feed', label: tx('Příspěvky') },
    { value: 'groups', label: tx('Skupiny') },
    { value: 'gyms', label: tx('Posilovny') },
    { value: 'challenges', label: tx('Výzvy') },
    ...(on.gamification ? [{ value: 'ranking' as Section, label: tx('Žebříček') }] : []),
  ];
  if (section === 'feed') return <Feed header={<Chips options={options} value={section} onChange={setSection} />} />;
  return (
    <Screen>
      <H1>{tx('Komunita')}</H1>
      <Chips options={options} value={section} onChange={setSection} />
      <Flash text={flash.msg?.text ?? null} kind={flash.msg?.kind} />
      {section === 'groups' ? <GroupsSection /> : section === 'gyms' ? <GymsSection /> : section === 'challenges' ? <ChallengesSection onMsg={m => flash.show(m)} /> : <RankingSection />}
    </Screen>
  );
}

function Feed({ header }: { header: React.ReactNode }) {
  const flash = useFlash();
  const [scope, setScope] = useState<'friends' | 'public'>('friends');
  const [more, setMore] = useState<Post[]>([]);
  const [end, setEnd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { data, error, loading, reload } = useLoad(async () => {
    const [posts, friends] = await Promise.all([getFeed(scope), myFriends().catch(() => null)]);
    setMore([]); setEnd(posts.length < 20);
    return { posts, friends };
  }, [scope]);

  const posts = [...(data?.posts ?? []), ...more];
  const narrow = useWindowDimensions().width < 360;
  async function loadMore() {
    const last = posts[posts.length - 1];
    if (!last) return;
    setBusy(true); setErr(null);
    try {
      const next = await getFeed(scope, last.created_at);
      setMore(m => [...m, ...next]); setEnd(next.length < 20);
    } catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
  }

  return (
    <Screen onRefresh={reload} refreshing={loading && !!data}>
      <Row style={{ marginBottom: 8, gap: 8 }}>
        <View style={{ flexShrink: 1 }}><H1>{tx('Komunita')}</H1></View>
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <MessagesButton />
          {narrow ? (
            // malý telefon: jen „+“, ať hlavička nepřetéká
            <Pressable onPress={() => router.push('/post-new')} accessibilityRole="button" accessibilityLabel={tx('+ Příspěvek')}
              style={({ pressed }) => [{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' }, pressed && { opacity: 0.7 }]}>
              <Ionicons name="add" size={24} color={colors.inverse} />
            </Pressable>
          ) : <Button small kind="primary" title={tx('+ Příspěvek')} onPress={() => router.push('/post-new')} />}
        </View>
      </Row>
      {header}
      <Flash text={flash.msg?.text ?? null} kind={flash.msg?.kind} />
      <FriendsCard joined friends={data?.friends ?? null} />
      <ShareSuggestionCard />
      <View style={{ height: 12 }} />
      <Chips options={[{ value: 'friends', label: tx('Přátelé') }, { value: 'public', label: tx('Všichni') }]} value={scope} onChange={setScope} />
      {error ? <ErrorBox error={error} onRetry={reload} /> : !data ? <Loading /> : <>
        {posts.length === 0 && (
          <Empty>{scope === 'friends'
            ? tx('Zatím tu nic není. Napiš první příspěvek, nebo si přidej přátele.')
            : tx('Zatím nikdo nesdílel nic se všemi.')}</Empty>
        )}
        {posts.map(p => <PostCard key={postKey(p)} post={p} onRemoved={() => { flash.show(tx('Příspěvek smazán.')); reload(); }} />)}
        <Flash text={err} kind="bad" />
        {!end && posts.length > 0 && <Button title={tx('Načíst starší')} onPress={loadMore} loading={busy} block style={{ marginTop: 12 }} />}
        {scope === 'public' && <P small muted style={{ marginTop: 12 }}>{tx('Ve Všichni jsou jen příspěvky, které autoři zveřejnili pro všechny.')}</P>}
      </>}
    </Screen>
  );
}
