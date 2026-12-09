import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { PostCard, postKey, ReportForm, when } from '@/components/Feed';
import { PersonAvatar } from '@/components/Media';
import { IconBtn } from '@/components/Social';
import { ErrorBox, Field, Flash, H2, Loading, P, Screen } from '@/components/ui';
import { useLoad } from '@/lib/data';
import { addComment, deleteComment, getComments, getPost, reportContent, type Comment } from '@/lib/feed';
import { flashNext } from '@/lib/flash';
import { tx } from '@/lib/i18n';
import { errorText } from '@/lib/supabase';
import { colors, fonts } from '@/theme';

/** Detail příspěvku: reakce, komentáře, nový komentář. */
export default function PostPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error, loading, reload } = useLoad(async () => {
    const [post, comments] = await Promise.all([getPost(id), getComments(id)]);
    return { post, comments };
  }, [id]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; kind?: 'ok' | 'bad' } | null>(null);

  async function send() {
    if (!text.trim()) return;
    setBusy(true); setMsg(null);
    try { await addComment(id, text); setText(''); reload(); }
    catch (e) { setMsg({ text: errorText(e), kind: 'bad' }); }
    finally { setBusy(false); }
  }

  if (error) return <Screen edges={['bottom']}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!data) return <Screen edges={['bottom']}>{loading ? <Loading /> : null}</Screen>;
  return (
    <Screen edges={['bottom']} onRefresh={reload} refreshing={loading} footer={
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Field value={text} onChangeText={setText} placeholder={tx('Napiš komentář…')} multiline maxLength={500} accessibilityLabel={tx('Komentář')} />
        </View>
        <View style={{ marginBottom: 14 }}>
          <IconBtn icon="send" label={tx('Poslat komentář')} primary onPress={send} disabled={busy || !text.trim()} />
        </View>
      </View>
    }>
      <PostCard key={postKey(data.post)} post={data.post} detail onRemoved={() => { flashNext(tx('Příspěvek smazán.')); router.back(); }} />
      <H2>{tx('Komentáře')}</H2>
      <Flash text={msg?.text ?? null} kind={msg?.kind} />
      {data.comments.length === 0 && <P muted small>{tx('Zatím žádné komentáře. Povzbuď jako první!')}</P>}
      {data.comments.map(c => <CommentRow key={c.id} c={c} onChanged={(m) => { if (m) setMsg({ text: m }); reload(); }} />)}
    </Screen>
  );
}

function CommentRow({ c, onChanged }: { c: Comment; onChanged: (msg?: string) => void }) {
  const [mode, setMode] = useState<null | 'report' | 'delete'>(null);
  const [err, setErr] = useState<string | null>(null);
  async function remove() {
    try { await deleteComment(c.id); onChanged(tx('Komentář smazán.')); } catch (e) { setErr(errorText(e)); }
  }
  return (
    <View style={{ paddingVertical: 10, borderBottomWidth: 1, borderColor: colors.lineSoft }}>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
        <PersonAvatar name={c.name} path={c.avatar} size={34} id={c.author_id} />
        <Pressable style={{ flex: 1 }} onPress={() => router.push({ pathname: '/person/[id]', params: { id: c.author_id } })} accessibilityRole="button">
          <Text style={{ fontFamily: fonts.bodySemi, fontSize: 14, color: colors.ink }}>
            {c.name} <Text style={{ fontFamily: fonts.body, color: colors.muted }}>@{c.nick} · {when(c.created_at)}</Text>
          </Text>
          <P>{c.body}</P>
        </Pressable>
        {c.can_delete
          ? <IconBtn icon="trash-outline" label={tx('Smazat komentář')} onPress={() => (mode === 'delete' ? remove() : setMode('delete'))} />
          : null}
        {!c.mine ? <IconBtn icon="flag-outline" label={tx('Nahlásit komentář')} onPress={() => setMode(mode === 'report' ? null : 'report')} /> : null}
      </View>
      {mode === 'delete' && <P small style={{ color: colors.bad }}>{tx('Klepni na koš ještě jednou a komentář se smaže.')}</P>}
      <Flash text={err} kind="bad" />
      {mode === 'report' && (
        <ReportForm title={tx('Proč komentář nahlašuješ?')}
          onSend={async (reason, note) => { await reportContent('comment', c.id, reason, note); setMode(null); onChanged(tx('Díky, nahlášení jsme dostali a podíváme se na to.')); }} />
      )}
    </View>
  );
}
