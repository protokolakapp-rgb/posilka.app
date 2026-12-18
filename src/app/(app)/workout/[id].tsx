import { router, useLocalSearchParams } from 'expo-router';
import { WorkoutCard } from '@/components/Cards';
import { WorkoutComments } from '@/components/Coach';
import { Empty, ErrorBox, Flash, Loading, Screen } from '@/components/ui';
import { useMe } from '@/lib/auth';
import { getPeople, getWorkout, useLoad } from '@/lib/data';
import { flashNext, useFlash } from '@/lib/flash';
import { tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';
import type { Profile } from '@/lib/types';

/** Detail tréninku z historie: všechny cviky a série, Opakovat, Upravit, Smazat */
export default function WorkoutDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useMe();
  const { on } = useModules();
  const flash = useFlash();   // „Trénink upraven ✓“ po návratu z úprav
  const { data, error, reload } = useLoad(async () => {
    const [workout, people] = await Promise.all([getWorkout(id),
      on.trainers ? getPeople() : Promise.resolve({ [me.id]: me } as Record<string, Profile>)]);
    return { workout, people };
  }, [id, on.trainers]);

  if (error) return <Screen edges={['bottom']}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!data) return <Screen edges={['bottom']}><Loading /></Screen>;
  if (!data.workout) return <Screen edges={['bottom']}><Empty>{tx('Trénink už neexistuje.')}</Empty></Screen>;
  return (
    <Screen edges={['bottom']}>
      <Flash text={flash.msg?.text ?? null} kind={flash.msg?.kind} />
      <WorkoutCard workout={data.workout} people={data.people} meId={me.id}
        onDeleted={() => { flashNext(tx('Trénink smazán.')); router.back(); }} />
      <WorkoutComments workoutId={data.workout.id} />
    </Screen>
  );
}
