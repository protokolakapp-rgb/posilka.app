import { router } from 'expo-router';
import { View } from 'react-native';
import { Avatar, Card, Empty, ErrorBox, Flash, H1, H2, ListEnd, Loading, P, Screen } from '@/components/ui';
import { useMe } from '@/lib/auth';
import { getClients, getProfile, getRequests, getSessions, getWorkouts, isPast, useLoad } from '@/lib/data';
import { RequestsPanel, TrainerQr } from '@/components/Trainers';
import { useFlash } from '@/lib/flash';
import { fmtDateTime, fmtShort } from '@/lib/format';
import { tx } from '@/lib/i18n';

export default function Clients() {
  const me = useMe();
  const flash = useFlash();
  const { data, error, loading, reload } = useLoad(async () => {
    const [clients, sessions, requests, mine] = await Promise.all([getClients(me.id), getSessions(me), getRequests(), getProfile(me.id)]);
    const workouts = clients.length ? await getWorkouts(clients.map(c => c.id)) : [];
    return { clients, sessions, workouts, requests, maxClients: mine?.max_clients ?? null };
  }, [me.id]);

  return (
    <Screen onRefresh={reload} refreshing={loading && !!data}>
      <H1>{tx('Klienti')}</H1>
      {data && data.maxClients != null ? (
        <P small muted>{tx('Kapacita {n} / {max}', { n: data.clients.length, max: data.maxClients })}{data.clients.length >= data.maxClients ? ` · ${tx('plno')}` : ''}</P>
      ) : null}
      <Flash text={flash.msg?.text ?? null} kind={flash.msg?.kind} />
      {data ? <RequestsPanel requests={data.requests} onChanged={(m, k) => { flash.show(m, k); reload(); }} /> : null}
      {error ? <ErrorBox error={error} onRetry={reload} /> : null}
      {!data ? (loading ? <Loading /> : null) : <>
        {data.clients.map(c => {
          const last = data.workouts.find(w => w.client_id === c.id);
          const next = data.sessions.find(s => s.client_id === c.id && s.status === 'confirmed' && !isPast(s));
          return (
            <Card key={c.id} onPress={() => router.push({ pathname: '/client/[id]', params: { id: c.id } })}>
              <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                <Avatar name={c.name} />
                <View style={{ flex: 1 }}>
                  <P bold>{c.name}</P>
                  {c.goal ? <P muted small>{c.goal}</P> : null}
                  <P small>
                    {last ? tx('Poslední trénink: {p0}', { p0: fmtShort(last.date) }) : tx('Zatím bez tréninku')}
                    {next ? tx(' · Další: {p0}', { p0: fmtDateTime(next.start_at) }) : ''}
                  </P>
                </View>
              </View>
            </Card>
          );
        })}
        {data.clients.length > 0 ? <ListEnd /> : <Empty>{tx('Zatím se k tobě nepřipojil žádný klient.')}</Empty>}
        {me.trainer_code ? <>
          <H2>{tx('Připojit klienta')}</H2>
          <P small muted style={{ marginBottom: 12 }}>{tx('Klient v Posilce klepne na „Naskenovat QR“ a namíří na tenhle kód.')}</P>
          <TrainerQr code={me.trainer_code} />
        </> : null}
      </>}
    </Screen>
  );
}
