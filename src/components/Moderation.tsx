import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { when } from '@/components/Feed';
import { PhotoGrid } from '@/components/Media';
import { Button, Card, Empty, ErrorBox, Field, Flash, Loading, P } from '@/components/ui';
import { useLoad } from '@/lib/data';
import { modPostPhotos, modQueue, modResolve, type ModItem } from '@/lib/feed';
import { modMessageContext } from '@/lib/messages';
import { tn, tx } from '@/lib/i18n';
import { reportReasons } from '@/lib/social';
import { errorText } from '@/lib/supabase';

/** Fronta nahlášení pro moderátory (app_admins). Nejstarší první. Bez vlastního Screen – vkládá se do Admin. */
export function ModerationQueue() {
  const { data, error, reload } = useLoad(() => modQueue(), []);
  const [msg, setMsg] = useState<string | null>(null);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  return (
    <View>
      <Flash text={msg} />
      {!data ? <Loading /> : data.length === 0 ? <Empty>{tx('Žádná otevřená nahlášení. 👍')}</Empty>
        : data.map(i => <Item key={`${i.target_kind}${i.target_id}`} i={i} onDone={m => { setMsg(m); reload(); }} />)}
      <P small muted style={{ marginTop: 16 }}>
        {tx('Skrýt = obsah zmizí všem kromě autora, autor dostane upozornění s důvodem. Zablokovat účet = člověk zmizí z komunity a nemůže nic sdílet.')}
      </P>
    </View>
  );
}

/** Fotky nahlášeného příspěvku (moderátor je vidí vždy) */
function ModPhotos({ postId }: { postId: string }) {
  const { data } = useLoad(() => modPostPhotos(postId), [postId]);
  return data?.length ? <PhotoGrid photos={data} /> : null;
}

/** Nahlášená soukromá zpráva: nejvýš 10 zpráv před ní, ona zvýrazněná (víc z konverzace moderátor nevidí) */
function ModMessage({ id }: { id: string }) {
  const { data } = useLoad(() => modMessageContext(id), [id]);
  if (!data) return null;
  return (
    <View style={{ marginTop: 6, gap: 4 }}>
      {data.length > 1 && <P small muted>{tx('Předchozí zprávy v konverzaci:')}</P>}
      {data.map((m, k) => (
        <P key={k} small={!m.reported} bold={m.reported} muted={!m.reported}>
          {m.sender}: {m.body ?? '–'}
        </P>
      ))}
    </View>
  );
}

function Item({ i, onDone }: { i: ModItem; onDone: (msg: string) => void }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmBan, setConfirmBan] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const labels = reportReasons();
  const kindLabel = i.target_kind === 'post' ? tx('Příspěvek') : i.target_kind === 'comment' ? tx('Komentář')
    : i.target_kind === 'message' ? tx('Soukromá zpráva') : tx('Profil');

  async function act(action: 'dismiss' | 'hide' | 'ban') {
    setBusy(true); setErr(null);
    try {
      await modResolve(i.target_kind, i.target_id, action, reason);
      onDone(action === 'dismiss' ? tx('Označeno jako v pořádku.') : action === 'hide' ? tx('Obsah skrytý.') : tx('Účet zablokovaný.'));
    } catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
  }

  return (
    <Card style={{ marginBottom: 12 }}>
      <P small muted>{kindLabel} · {when(i.first_at)} · {tn(i.reports, '{n} nahlášení|{n} nahlášení|{n} nahlášení')}</P>
      <P bold>{i.name ?? tx('Smazaný účet')}{i.nick ? ` · @${i.nick}` : ''}{i.banned ? ` · ${tx('zablokovaný')}` : ''}</P>
      {i.target_kind === 'message' ? <ModMessage id={i.target_id} /> : i.content ? <P style={{ marginTop: 6 }}>„{i.content}“</P> : null}
      {i.target_kind === 'post' && <ModPhotos postId={i.target_id} />}
      <P small style={{ marginTop: 6 }}>{i.reasons.map(r => labels.find(l => l.value === r)?.label ?? r).join(', ')}</P>
      {i.notes.map((n, k) => <P key={k} small muted>– {n}</P>)}
      <View style={{ height: 8 }} />
      <Field label={tx('Důvod pro autora (nepovinné)')} value={reason} onChangeText={setReason} placeholder={tx('např. Reklama na doplňky')} />
      <Flash text={err} kind="bad" />
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <Button small title={tx('V pořádku')} onPress={() => act('dismiss')} disabled={busy} />
        {i.target_kind !== 'user' && <Button small kind="primary" title={tx('Skrýt')} onPress={() => act('hide')} disabled={busy} />}
        {i.target_user && !i.banned && (
          <Button small kind="bad" title={confirmBan ? tx('Opravdu zablokovat?') : tx('Zablokovat účet')} disabled={busy}
            onPress={() => (confirmBan ? act('ban') : setConfirmBan(true))} />
        )}
        {i.target_user && <Button small title={tx('Profil')} onPress={() => router.push({ pathname: '/person/[id]', params: { id: i.target_user! } })} />}
      </View>
    </Card>
  );
}
