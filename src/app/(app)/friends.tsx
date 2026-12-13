import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { IconBtn, IncomingActions, JoinCommunity, PersonRow, sharePerson } from '@/components/Social';
import { Button, Buttons, ErrorBox, Field, Flash, H2, Loading, P, Screen } from '@/components/ui';
import { useMe } from '@/lib/auth';
import { useLoad } from '@/lib/data';
import { useFlash } from '@/lib/flash';
import { tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';
import { cleanNick, myFriends, searchPeople, sendFriendRequest, type Person } from '@/lib/social';
import { errorText } from '@/lib/supabase';
import { ModuleOff } from '@/components/ModuleOff';

/** Přátelé: hledání podle přezdívky, žádosti, seznam přátel, pozvánka. */
export default function Friends() {
  const me = useMe();
  const { on } = useModules();
  const joined = !!(me.nick && me.social_ok_at);
  if (!on.social) return <ModuleOff text={tx('Komunita je vypnutá. Zapneš ji v Nastavení → Části aplikace.')} />;
  if (!joined) return <Screen edges={['bottom']}><JoinCommunity /></Screen>;
  return <FriendsList />;
}

function FriendsList() {
  const me = useMe();
  const flash = useFlash();
  const [q, setQ] = useState('');
  const [found, setFound] = useState<Person[] | null>(null);
  const [searchErr, setSearchErr] = useState<string | null>(null);
  const { data, error, loading, reload } = useLoad(() => myFriends(), []);

  const query = cleanNick(q);
  useEffect(() => {
    if (query.length < 2) return;
    let alive = true;
    const t = setTimeout(() => {
      searchPeople(query)
        .then(r => { if (alive) { setFound(r); setSearchErr(null); } })
        .catch(e => { if (alive) setSearchErr(errorText(e)); });
    }, 350);
    return () => { alive = false; clearTimeout(t); };
  }, [query]);

  async function add(p: Person) {
    try {
      const rel = await sendFriendRequest(p.id);
      flash.show(rel === 'friend' ? tx('{name} je teď tvůj přítel 🤝', { name: p.name }) : tx('Žádost odeslána ✓'));
      setFound(f => f?.map(x => (x.id === p.id ? { ...x, relation: rel } : x)) ?? null);
      reload();
    } catch (e) { flash.show(errorText(e), 'bad'); }
  }

  const list = data ?? [];
  const incoming = list.filter(p => p.relation === 'incoming');
  const friends = list.filter(p => p.relation === 'friend');
  const outgoing = list.filter(p => p.relation === 'outgoing');
  const results = query.length >= 2 ? found : null;

  return (
    <Screen edges={['bottom']} onRefresh={reload} refreshing={loading}>
      <Flash text={flash.msg?.text ?? null} kind={flash.msg?.kind} />
      <Field value={q} onChangeText={t => { setQ(t); if (cleanNick(t).length < 2) setFound(null); }} placeholder={tx('Hledat podle přezdívky nebo jména')}
        autoCapitalize="none" autoCorrect={false} accessibilityLabel={tx('Hledat přátele')} />
      {searchErr ? <Flash text={searchErr} kind="bad" /> : null}
      {results && (
        results.length === 0 ? <P muted small style={{ marginBottom: 12 }}>{tx('Nikoho takového jsme nenašli.')}</P> : (
          <View style={{ marginBottom: 12 }}>
            {results.map((p, i) => (
              <PersonRow key={p.id} p={p} first={i === 0} right={
                p.relation === 'none' ? <IconBtn icon="person-add" label={tx('Přidat do přátel')} primary onPress={() => add(p)} />
                : p.relation === 'incoming' ? <IncomingActions p={p} onDone={(m, k) => { flash.show(m, k); reload(); setFound(null); setQ(''); }} />
                : <P small muted>{p.relation === 'friend' ? tx('Přítel') : tx('Žádost odeslána')}</P>} />
            ))}
          </View>
        )
      )}

      <Buttons>
        <Button title={tx('Naskenovat QR')} onPress={() => router.push('/scan')} />
        {me.nick && me.friend_code ? <Button title={tx('Pozvat přítele')} onPress={() => sharePerson(me.nick!, me.friend_code!)} /> : null}
        <Button title={tx('Můj profil')} onPress={() => router.push({ pathname: '/person/[id]', params: { id: me.id } })} />
      </Buttons>

      {error ? <ErrorBox error={error} onRetry={reload} /> : !data ? <Loading /> : <>
        {incoming.length > 0 && <>
          <H2>{tx('Žádosti o přátelství · {n}', { n: incoming.length })}</H2>
          {incoming.map((p, i) => <PersonRow key={p.id} p={p} first={i === 0} right={<IncomingActions p={p} onDone={(m, k) => { flash.show(m, k); reload(); }} />} />)}
        </>}
        <H2>{tx('Přátelé · {n}', { n: friends.length })}</H2>
        {friends.length === 0
          ? <P muted small>{tx('Zatím tu nikdo není. Najdi přátele podle přezdívky, nebo jim ukaž svůj QR kód (Můj profil).')}</P>
          : friends.map((p, i) => <PersonRow key={p.id} p={p} first={i === 0} />)}
        {outgoing.length > 0 && <>
          <H2>{tx('Odeslané žádosti')}</H2>
          {outgoing.map((p, i) => <PersonRow key={p.id} p={p} first={i === 0} />)}
        </>}
      </>}
    </Screen>
  );
}
