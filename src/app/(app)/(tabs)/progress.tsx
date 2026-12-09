import { router } from 'expo-router';
import { View } from 'react-native';
import { ProgressView } from '@/components/ProgressView';
import { Button, H1, Screen } from '@/components/ui';
import { useMe } from '@/lib/auth';
import { tx } from '@/lib/i18n';

export default function MyProgress() {
  const me = useMe();
  return (
    <Screen>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 10 }}>
        <H1>{tx('Můj pokrok')}</H1>
        <Button small title={tx('Časová osa')} onPress={() => router.push('/timeline')} />
      </View>
      <ProgressView clientId={me.id} me={me} />
    </Screen>
  );
}
