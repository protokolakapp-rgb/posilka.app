import { GymsSection } from '@/components/Gyms';
import { Screen } from '@/components/ui';
import { tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';
import { ModuleOff } from '@/components/ModuleOff';

/** Posilovny: hledání, moje posilovna, posilovny přátel (také Komunita → Posilovny) */
export default function GymsScreen() {
  const { on } = useModules();
  if (!on.social) return <ModuleOff text={tx('Posilovny patří ke Komunitě. Zapneš ji v Nastavení → Části aplikace.')} />;
  return <Screen edges={['bottom']}><GymsSection /></Screen>;
}
