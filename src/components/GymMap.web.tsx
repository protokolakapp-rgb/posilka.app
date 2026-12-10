import { Empty, P } from '@/components/ui';
import { tn, tx } from '@/lib/i18n';
import type { MapGym } from '@/lib/gyms';

/** Na webu nativní mapa neběží – jen vysvětlení (posilovny najdeš v seznamu) */
export function GymMap({ gyms }: { gyms: MapGym[] }) {
  return (
    <>
      <Empty>{tx('Mapa posiloven je v aplikaci v telefonu.')}</Empty>
      <P small muted style={{ textAlign: 'center' }}>{tn(gyms.length, 'Na mapě je {n} posilovna.|Na mapě jsou {n} posilovny.|Na mapě je {n} posiloven.')}</P>
    </>
  );
}
