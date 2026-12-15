import { router } from 'expo-router';
import { GymSchedule } from '@/components/Classes';
import { GymPicker } from '@/components/GymMode';
import { Button, Empty, H1, Kicker, Screen } from '@/components/ui';
import { useAdmin } from '@/lib/admin';
import { tx } from '@/lib/i18n';

/** Režim Posilovna → Rozvrh: příštích 7 dní s obsazeností, úprava lekcí v Moje posilovna */
export default function Schedule() {
  const { gym } = useAdmin();
  if (!gym) return <Screen><Empty>{tx('Režim Posilovna zapneš v Nastavení → Aplikace.')}</Empty></Screen>;
  return (
    <Screen>
      <Kicker>{gym.name}</Kicker>
      <H1>{tx('Rozvrh')}</H1>
      <GymPicker />
      <Button title={tx('Lekce v rozvrhu')} onPress={() => router.push({ pathname: '/gym-manage/[id]', params: { id: gym.id, tab: 'rozvrh' } })}
        style={{ alignSelf: 'flex-start', marginBottom: 10 }} />
      <GymSchedule key={gym.id} gymId={gym.id} staff />
    </Screen>
  );
}
