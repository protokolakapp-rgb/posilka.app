import { GymsSection } from '@/components/Gyms';
import { Empty, Screen } from '@/components/ui';
import { tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';

/** Posilovny: hledání, moje posilovna, posilovny přátel (také Komunita → Posilovny) */
export default function GymsScreen() {
  const { on } = useModules();
  if (!on.social) return <Screen edges={['bottom']}><Empty>{tx('Posilovny patří ke Komunitě. Zapneš ji v Nastavení → Části aplikace.')}</Empty></Screen>;
  return <Screen edges={['bottom']}><GymsSection /></Screen>;
}
