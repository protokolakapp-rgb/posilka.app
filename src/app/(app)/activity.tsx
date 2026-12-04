import { Stack, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { LineChart } from '@/components/LineChart';
import { ActivityRow, ActivitySummary, WatchPanel } from '@/components/Watch';
import { Empty, ErrorBox, H1, H2, ListEnd, Loading, P, Screen } from '@/components/ui';
import { getActivity } from '@/lib/activity';
import { useMe } from '@/lib/auth';
import { getProfile, useLoad } from '@/lib/data';
import { fmtShort } from '@/lib/format';

/** Aktivita z hodinek za 30 dní. Klient: i propojení a synchronizace. Trenér: ?client= */
export default function Activity() {
  const me = useMe();
  const params = useLocalSearchParams<{ client?: string }>();
  const clientId = params.client ?? me.id;
  const own = clientId === me.id;
  const { data, error, loading, reload } = useLoad(async () => {
    const [list, client] = await Promise.all([getActivity(clientId, 30), own ? Promise.resolve(null) : getProfile(clientId)]);
    return { list, client };
  }, [clientId]);

  if (error) return <Screen edges={['bottom']}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!data) return <Screen edges={['bottom']}>{loading ? <Loading /> : null}</Screen>;

  const steps = [...data.list].reverse().filter(d => d.steps !== null).map(d => ({ x: fmtShort(d.date), y: d.steps as number }));

  return (
    <Screen edges={['bottom']} onRefresh={reload} refreshing={loading}>
      <Stack.Screen options={{ title: own ? 'AKTIVITA' : (data.client?.name ?? '').toUpperCase() }} />
      {!own && <H1>Aktivita z hodinek</H1>}
      {own && <>
        <H2>Hodinky</H2>
        <WatchPanel clientId={me.id} onSynced={reload} />
      </>}
      {data.list.length === 0 ? (
        <Empty>{own ? 'Zatím tu nic není. Propoj hodinky a data se načtou.' : 'Klient zatím nepropojil hodinky.'}</Empty>
      ) : <>
        <View style={{ height: 12 }} />
        <ActivitySummary list={data.list} />
        {steps.length >= 2 && <>
          <H2>Kroky</H2>
          <LineChart points={steps} unit="" />
        </>}
        <H2>Po dnech</H2>
        {data.list.map(d => <ActivityRow key={d.date} d={d} />)}
        <ListEnd />
        <P small muted>Data pocházejí z Health Connect – zapisuje je aplikace hodinek po synchronizaci s telefonem.</P>
      </>}
    </Screen>
  );
}
