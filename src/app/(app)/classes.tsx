import { router } from 'expo-router';
import { SessionRow } from '@/components/Classes';
import { ModuleOff } from '@/components/ModuleOff';
import { MyPtList } from '@/components/PersonalTraining';
import { Button, Empty, ErrorBox, H2, Loading, P, Screen } from '@/components/ui';
import { myClasses } from '@/lib/clubs';
import { personGym } from '@/lib/gyms';
import { useLoad } from '@/lib/data';
import { useMe } from '@/lib/auth';
import { tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';

/** Moje lekce: nadcházející přihlášky ze všech posiloven + rozvrh mé posilovny + osobní tréninky s trenéry */
export default function ClassesScreen() {
  const me = useMe();
  const { on } = useModules();
  const { data, error, reload } = useLoad(() => (on.clubs && on.social ? myClasses() : Promise.resolve([])), [on.clubs, on.social]);
  const home = useLoad(() => (on.social ? personGym(me.id).catch(() => null) : Promise.resolve(null)), [me.id, on.social]);
  if (!on.social || !on.clubs) return <ModuleOff text={tx('Účty posiloven teď nejsou zapnuté.')} />;
  return (
    <Screen edges={['bottom']} onRefresh={reload}>
      <H2>{tx('Kam jsem přihlášený/á')}</H2>
      {error ? <ErrorBox error={error} onRetry={reload} /> : !data ? <Loading /> : data.length
        ? data.map(s => <SessionRow key={s.id} s={s} onChanged={reload} showDay showGym />)
        : <Empty>{tx('Zatím na žádnou lekci.')}</Empty>}
      <P small muted style={{ marginTop: 12 }}>{tx('Rozvrh najdeš v detailu posilovny, která má lekce v Posilce.')}</P>
      {home.data
        ? <Button kind="primary" title={tx('Rozvrh: {gym}', { gym: home.data.name })} onPress={() => router.push({ pathname: '/gym/[id]', params: { id: home.data!.id } })} style={{ alignSelf: 'flex-start', marginTop: 8 }} />
        : <Button title={tx('Najít posilovnu')} onPress={() => router.push('/gyms')} style={{ alignSelf: 'flex-start', marginTop: 8 }} />}
      <MyPtList />
    </Screen>
  );
}
