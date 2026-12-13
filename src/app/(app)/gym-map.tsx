import { GymMap } from '@/components/GymMap';
import { ErrorBox, Loading, Screen } from '@/components/ui';
import { useLoad } from '@/lib/data';
import { gymsMap } from '@/lib/gyms';
import { tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';
import { View } from 'react-native';
import { ModuleOff } from '@/components/ModuleOff';

/** Mapa posiloven přes celou obrazovku (Komunita → Posilovny → Mapa) */
export default function GymMapScreen() {
  const { on } = useModules();
  const { data, error, reload } = useLoad(gymsMap, []);
  if (!on.social) return <ModuleOff text={tx('Posilovny patří ke Komunitě. Zapneš ji v Nastavení → Části aplikace.')} />;
  if (error) return <Screen edges={['bottom']}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!data) return <Screen edges={['bottom']}><Loading /></Screen>;
  return <View style={{ flex: 1 }}><GymMap gyms={data} /></View>;
}
