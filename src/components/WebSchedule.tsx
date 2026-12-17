import { useState } from 'react';
import { Platform, Share, Text, View } from 'react-native';
import { Button, Card, Chips, Flash, H2, P, Toggle } from '@/components/ui';
import { gymWebSet, gymWebSettings, webSnippet } from '@/lib/clubs';
import { useLoad } from '@/lib/data';
import { tx } from '@/lib/i18n';
import { errorText } from '@/lib/supabase';
import { colors, radius } from '@/theme';

/**
 * Moje posilovna → Rozvrh: rozvrh na webu posilovny. Majitel / správce zapne a dostane kód <script>, který vloží na web
 * (nebo pošle správci webu). Veřejně: lekce a akce na 7 / 14 dní s volnými místy, nikdy jména přihlášených.
 */
export function WebScheduleCard({ gymId }: { gymId: string }) {
  const { data: w, reload } = useLoad(() => gymWebSettings(gymId).catch(() => null), [gymId]);
  const [days, setDays] = useState<7 | 14>(7);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const [sure, setSure] = useState(false);
  if (!w?.can_edit) return null;
  const run = async (key: string, fn: () => Promise<unknown>, ok?: string) => {
    setBusy(key); setMsg(null);
    try { await fn(); if (ok) setMsg({ text: ok }); setSure(false); reload(); } catch (e) { setMsg({ text: errorText(e), bad: true }); } finally { setBusy(null); }
  };
  const code = w.on && w.key ? webSnippet(w.key, days) : null;
  return (
    <>
      <H2>{tx('Rozvrh na webu')}</H2>
      <Card>
        <View testID="web-schedule">
          <Toggle label={tx('Rozvrh na webu posilovny')} value={w.on} onChange={v => run('on', () => gymWebSet(gymId, v))}
            hint={tx('Na webu bude vidět rozvrh: čas, název, trenér, sál, cena akcí a volná místa. Jména přihlášených nikdy. Přihlašuje se v aplikaci.')} />
          {code && <>
            <Chips options={[{ value: 7, label: tx('7 dní') }, { value: 14, label: tx('14 dní') }]} value={days} onChange={setDays} />
            <P small muted style={{ marginBottom: 6 }}>{tx('Vlož tenhle kód na svůj web tam, kde má rozvrh být (do HTML stránky nebo bloku „vlastní kód“). Rozvrh se sám aktualizuje.')}</P>
            <Text selectable testID="web-snippet"
              style={{ fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }), fontSize: 12, color: colors.ink,
                backgroundColor: colors.surface2, borderRadius: radius.md, padding: 10, marginBottom: 8 }}>
              {code}
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Button small title={tx('Poslat kód')} onPress={() => { Share.share({ message: code }).catch(() => {}); }} />
              <Button small kind={sure ? 'bad' : 'default'} title={sure ? tx('Opravdu? Starý kód přestane fungovat') : tx('Nový kód')} loading={busy === 'key'}
                onPress={() => { if (!sure) { setSure(true); return; } run('key', () => gymWebSet(gymId, true, true), tx('Nový kód je připravený. Vyměň ho na webu.')); }} />
            </View>
            <P small muted style={{ marginTop: 8 }}>{tx('Kód podrž a zkopíruj, nebo ho tlačítkem pošli správci webu.')}</P>
          </>}
          {msg && <View style={{ marginTop: 8 }}><Flash text={msg.text} kind={msg.bad ? 'bad' : 'ok'} /></View>}
        </View>
      </Card>
    </>
  );
}
