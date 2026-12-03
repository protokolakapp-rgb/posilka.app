import { ProgressView } from '@/components/ProgressView';
import { H1, Screen } from '@/components/ui';
import { useMe } from '@/lib/auth';

export default function MyProgress() {
  const me = useMe();
  return (
    <Screen>
      <H1>Můj pokrok</H1>
      <ProgressView clientId={me.id} me={me} />
    </Screen>
  );
}
