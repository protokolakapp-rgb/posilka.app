import { router } from 'expo-router';
import { tx } from '@/lib/i18n';
import { Button, Empty, Screen } from './ui';

/** Obrazovka vypnutého modulu: vysvětlení a tlačítko rovnou do Nastavení → Aplikace (Části aplikace) */
export function ModuleOff({ text }: { text: string }) {
  return (
    <Screen edges={['bottom']}>
      <Empty>{text}</Empty>
      <Button title={tx('Otevřít Části aplikace')} onPress={() => router.push({ pathname: '/settings', params: { part: 'aplikace' } })} />
    </Screen>
  );
}
