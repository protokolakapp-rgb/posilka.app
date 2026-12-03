import { router } from 'expo-router';
import { View } from 'react-native';
import { Avatar, Card, Empty, ErrorBox, H1, Loading, P, Screen } from '@/components/ui';
import { useMe } from '@/lib/auth';
import { getClients, getSessions, getWorkouts, isPast, useLoad } from '@/lib/data';
import { fmtDateTime, fmtShort } from '@/lib/format';

export default function Clients() {
  const me = useMe();
  const { data, error, loading, reload } = useLoad(async () => {
    const [clients, sessions] = await Promise.all([getClients(me.id), getSessions(me)]);
    const workouts = clients.length ? await getWorkouts(clients.map(c => c.id)) : [];
    return { clients, sessions, workouts };
  }, [me.id]);

  return (
    <Screen onRefresh={reload} refreshing={loading && !!data}>
      <H1>Klienti</H1>
      <Card>
        <P muted small>Tvůj kód trenéra – klient ho zadá při registraci nebo v Nastavení:</P>
        <P style={{ fontSize: 24, fontWeight: '900', letterSpacing: 4, marginTop: 4 }}>{me.trainer_code}</P>
      </Card>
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
                  <P style={{ fontWeight: '700' }}>{c.name}</P>
                  {c.goal ? <P muted small>{c.goal}</P> : null}
                  <P small>
                    {last ? `Poslední trénink: ${fmtShort(last.date)}` : 'Zatím bez tréninku'}
                    {next ? ` · Další: ${fmtDateTime(next.start_at)}` : ''}
                  </P>
                </View>
              </View>
            </Card>
          );
        })}
        {data.clients.length === 0 && <Empty>Zatím se k tobě nepřipojil žádný klient.</Empty>}
      </>}
    </Screen>
  );
}
