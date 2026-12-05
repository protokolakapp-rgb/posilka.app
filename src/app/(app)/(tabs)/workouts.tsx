import { router } from 'expo-router';
import { WorkoutCard } from '@/components/Cards';
import { Button, Empty, ErrorBox, Flash, H1, Loading, Row, Screen } from '@/components/ui';
import { useMe } from '@/lib/auth';
import { getPeople, getWorkouts, useLoad } from '@/lib/data';
import { useFlash } from '@/lib/flash';
import { tx } from '@/lib/i18n';

export default function MyWorkouts() {
  const me = useMe();
  const flash = useFlash();
  const { data, error, loading, reload } = useLoad(async () => {
    const [workouts, people] = await Promise.all([getWorkouts([me.id]), getPeople()]);
    return { workouts, people };
  }, [me.id]);

  return (
    <Screen onRefresh={reload} refreshing={loading && !!data}>
      <Row style={{ marginBottom: 8 }}>
        <H1>{tx('Moje tréninky')}</H1>
        <Button small kind="primary" title={tx('+ Zapsat')} onPress={() => router.push('/workout-new')} />
      </Row>
      <Flash text={flash.msg?.text ?? null} kind={flash.msg?.kind} />
      {error ? <ErrorBox error={error} onRetry={reload} /> : null}
      {!data ? (loading ? <Loading /> : null) : <>
        {data.workouts.map(w => <WorkoutCard key={w.id} workout={w} people={data.people} onDeleted={reload} />)}
        {data.workouts.length === 0 && <Empty>{tx('Zatím žádné tréninky.')}</Empty>}
      </>}
    </Screen>
  );
}
