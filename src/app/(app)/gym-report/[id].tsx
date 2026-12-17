import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { ExportCard, MonthReport, monthParam, monthTitle, shareReport } from '@/components/GymReport';
import { ModuleOff } from '@/components/ModuleOff';
import { NetworkScope } from '@/components/Network';
import { Button, Chips, ErrorBox, H1, Kicker, Loading, Screen } from '@/components/ui';
import { gymMonthSummary } from '@/lib/clubs';
import { useLoad } from '@/lib/data';
import { monthShort, parseDate } from '@/lib/format';
import { tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';

/**
 * Měsíční souhrn posilovny (majitel a správce): čísla za kalendářní měsíc proti předchozímu, sdílení textem
 * a export členů, vstupů a permanentek do CSV. `?month=2026-11` otevře daný měsíc (odkaz z upozornění 1. dne v měsíci).
 */
export default function GymReportScreen() {
  const { id, month: m } = useLocalSearchParams<{ id: string; month?: string }>();
  const { on } = useModules();
  const [month, setMonth] = useState<string | null>(monthParam(m));
  const [network, setNetwork] = useState(false);
  const { data, error, loading, reload } = useLoad(() => gymMonthSummary(id, month, network), [id, month, network]);
  if (!on.social || !on.clubs) return <ModuleOff text={tx('Účty posiloven teď nejsou zapnuté.')} />;
  const label = (iso: string) => {
    const d = parseDate(iso);
    return `${monthShort(d.getMonth())} ${d.getFullYear()}`;
  };
  return (
    <Screen edges={['bottom']} onRefresh={reload} refreshing={loading}>
      <Kicker>{data?.gym ?? tx('Souhrn')}</Kicker>
      <H1>{data ? monthTitle(data.month) : ' '}</H1>
      <NetworkScope gymId={id} value={network} onChange={setNetwork} />
      {data && data.months.length > 1 && (
        <Chips options={data.months.map(v => ({ value: v, label: label(v) }))} value={data.month} onChange={setMonth} />
      )}
      {error ? <ErrorBox error={error} onRetry={reload} /> : !data ? <Loading /> : <>
        <MonthReport s={data} />
        <View style={{ marginTop: 12 }} testID="gym-report-share">
          <Button title={tx('Sdílet souhrn')} onPress={() => shareReport(data)} />
        </View>
        <ExportCard key={`${data.month}${network}`} gymId={id} month={data.month} network={network} />
      </>}
    </Screen>
  );
}
