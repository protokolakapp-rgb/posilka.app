import { router } from 'expo-router';
import { useState } from 'react';
import { TrainerChallengeCard } from '@/components/Gamification';
import { Button, Buttons, Empty, ErrorBox, Flash, H1, H2, ListEnd, Loading, P, Screen } from '@/components/ui';
import { useMe } from '@/lib/auth';
import { deleteChallenge, trainerChallenges } from '@/lib/challenges';
import { getClients, useLoad } from '@/lib/data';
import { useFlash } from '@/lib/flash';
import { dayOffset } from '@/lib/format';
import { errorText } from '@/lib/supabase';

/** Trenér: výzvy pro klienty a žebříček */
export default function Challenges() {
  const me = useMe();
  const flash = useFlash();
  const [deleting, setDeleting] = useState<string | null>(null);
  const { data, error, loading, reload } = useLoad(async () => {
    const [list, clients] = await Promise.all([trainerChallenges(), getClients(me.id)]);
    return { list, clients };
  }, [me.id]);

  async function remove(id: string) {
    setDeleting(id);
    try { await deleteChallenge(id); flash.show('Výzva smazána.'); reload(); }
    catch (e) { flash.show(errorText(e), 'bad'); }
    finally { setDeleting(null); }
  }

  const today = dayOffset(0);
  const running = data?.list.filter(c => c.ends_on >= today) ?? [];
  const ended = data?.list.filter(c => c.ends_on < today) ?? [];

  return (
    <Screen onRefresh={reload} refreshing={loading && !!data}>
      <H1>Výzvy</H1>
      <Flash text={flash.msg?.text ?? null} kind={flash.msg?.kind} />
      <P small muted>Výzva se klientům ukáže na přehledu, přijmou ji jedním klepnutím. Počítá se jen to, co zapíšou v termínu výzvy.</P>
      {data && data.clients.length === 0
        ? <P small bold style={{ marginTop: 10 }}>Zatím nemáš klienty – výzvu uvidí, až se k tobě připojí.</P>
        : null}
      <Buttons>
        <Button kind="primary" title="+ Nová výzva" onPress={() => router.push('/challenge-new')} />
        <Button title="Žebříček klientů" onPress={() => router.push('/leaderboard')} />
      </Buttons>
      {error ? <ErrorBox error={error} onRetry={reload} /> : null}
      {!data ? (loading ? <Loading /> : null) : <>
        <H2>Běží</H2>
        {running.map(c => <TrainerChallengeCard key={c.id} c={c} onDelete={() => remove(c.id)} deleting={deleting === c.id} />)}
        {running.length ? <ListEnd /> : <Empty>Žádná výzva neběží. Zkus třeba „12 tréninků do konce měsíce“.</Empty>}
        {ended.length > 0 && <>
          <H2>Skončené</H2>
          {ended.map(c => <TrainerChallengeCard key={c.id} c={c} onDelete={() => remove(c.id)} deleting={deleting === c.id} />)}
          <ListEnd />
        </>}
      </>}
    </Screen>
  );
}
