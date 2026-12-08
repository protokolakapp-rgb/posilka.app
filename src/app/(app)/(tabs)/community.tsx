import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { PostCard, postKey, ShareSuggestionCard } from '@/components/Feed';
import { FriendsCard, JoinCommunity } from '@/components/Social';
import { Button, Chips, Empty, ErrorBox, Flash, H1, Loading, P, Row, Screen } from '@/components/ui';
import { useMe } from '@/lib/auth';
import { useLoad } from '@/lib/data';
import { getFeed, type Post } from '@/lib/feed';
import { useFlash } from '@/lib/flash';
import { tx } from '@/lib/i18n';
import { myFriends } from '@/lib/social';
import { errorText } from '@/lib/supabase';

/** Komunita: příspěvky přátel / všech, nový příspěvek, přátelé. */
export default function Community() {
  const me = useMe();
  const joined = !!(me.nick && me.social_ok_at);
  return joined ? <Feed /> : (
    <Screen>
      <H1>{tx('Komunita')}</H1>
      <JoinCommunity />
    </Screen>
  );
}

function Feed() {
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
      <Row style={{ marginBottom: 8 }}>
        <H1>{tx('Komunita')}</H1>
        <Button small kind="primary" title={tx('+ Příspěvek')} onPress={() => router.push('/post-new')} />
      </Row>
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
