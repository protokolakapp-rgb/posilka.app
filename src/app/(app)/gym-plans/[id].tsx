import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { PlanCard } from '@/components/GymPlans';
import { ModuleOff } from '@/components/ModuleOff';
import { Button, Empty, ErrorBox, H1, Loading, P, Screen } from '@/components/ui';
import { gymPlansList } from '@/lib/clubs';
import { useLoad } from '@/lib/data';
import { gymDetail } from '@/lib/gyms';
import { tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';

/** Tréninkové plány posilovny: seznam (rozbalit = dny s cviky, uložit k sobě), tým přidává a upravuje */
export default function GymPlansScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { on } = useModules();
  const { data, error, reload } = useLoad(async () => {
    const [g, plans] = await Promise.all([gymDetail(id), gymPlansList(id)]);
    return { g, plans };
  }, [id]);
  const [open, setOpen] = useState<string | null>(null);
  if (!on.clubs || !on.social) return <ModuleOff text={tx('Účty posiloven teď nejsou zapnuté.')} />;
  if (error) return <Screen edges={['bottom']}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!data) return <Screen edges={['bottom']}><Loading /></Screen>;
  const { g, plans } = data;
  const shown = open ?? (plans.list.length === 1 ? plans.list[0].id : null);
  return (
    <Screen edges={['bottom']} onRefresh={reload}>
      <H1>{g.name}</H1>
      <P small muted style={{ marginBottom: 10 }}>{tx('Plán si uložíš jako šablony tréninků – každý den jednu. Pak ho spustíš v Tréninky → Šablony, váhy si upravíš podle sebe.')}</P>
      {!plans.list.length && <Empty>{tx('Posilovna zatím žádný plán nezveřejnila.')}</Empty>}
      {plans.list.map(p => <PlanCard key={p.id} p={p} open={shown === p.id} onToggle={() => setOpen(shown === p.id ? '' : p.id)} />)}
      {plans.can_add && plans.list.length < 20 && (
        <Button title={tx('+ Nový plán')} style={{ alignSelf: 'flex-start', marginTop: 8 }}
          onPress={() => router.push({ pathname: '/gym-plan-edit', params: { gym: id } })} />
      )}
    </Screen>
  );
}
