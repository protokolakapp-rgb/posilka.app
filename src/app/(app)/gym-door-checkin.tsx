import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { SelfResult } from '@/components/Door';
import { ModuleOff } from '@/components/ModuleOff';
import { MyRewards } from '@/components/Rewards';
import { Button, ErrorBox, Loading, Screen } from '@/components/ui';
import { gymSelfCheckin, type CheckinResult } from '@/lib/clubs';
import { tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';

/** Člen naskenoval kód u dveří (posilka://vstup/<posilovna>/<kód>) → zapsat vstup a ukázat výsledek */
export default function GymDoorCheckinScreen() {
  const { gym, code } = useLocalSearchParams<{ gym: string; code: string }>();
  const { on } = useModules();
  const [data, setData] = useState<CheckinResult | null>(null);
  const [error, setError] = useState<unknown>(null);
  // zápis vstupu jen jednou (žádné opakované načtení při návratu na obrazovku)
  const done = useRef('');
  useEffect(() => {
    const key = `${gym}/${code}`;
    if (done.current === key) return;
    done.current = key;
    gymSelfCheckin(gym, code).then(setData, setError);
  }, [gym, code]);
  if (!on.social || !on.clubs) return <ModuleOff text={tx('Účty posiloven teď nejsou zapnuté.')} />;
  return (
    <Screen edges={['bottom']}>
      {error ? <ErrorBox error={error} />
        : !data ? <Loading />
        : <>
          <SelfResult r={data} />
          {data.result === 'ok' && <MyRewards gymId={gym} />}
        </>}
      <Button title={tx('Hotovo')} style={{ marginTop: 16 }} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
    </Screen>
  );
}
