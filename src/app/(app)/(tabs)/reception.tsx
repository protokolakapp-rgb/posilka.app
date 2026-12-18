import { GymPicker } from '@/components/GymMode';
import { MembersManager } from '@/components/Members';
import { AtRiskCard, TrialCard } from '@/components/Trial';
import { Empty, H1, Kicker, Screen } from '@/components/ui';
import { useAdmin } from '@/lib/admin';
import { tx } from '@/lib/i18n';

/** Režim Posilovna → Členové: vstup u recepce, QR posilovny, žádosti, hledání člena */
export default function Reception() {
  const { gym } = useAdmin();
  if (!gym) return <Screen><Empty>{tx('Režim Posilovna zapneš v Nastavení → Aplikace.')}</Empty></Screen>;
  return (
    <Screen>
      <Kicker>{gym.name}</Kicker>
      <H1>{tx('Členové')}</H1>
      <GymPicker />
      <MembersManager key={gym.id} gymId={gym.id} extra={<><AtRiskCard gymId={gym.id} /><TrialCard gymId={gym.id} /></>} />
    </Screen>
  );
}
