import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { BeltSwatch } from '@/components/Sport';
import { Button, Card, ErrorBox, Flash, Loading, P, Row, Screen } from '@/components/ui';
import { useLoad } from '@/lib/data';
import { tn, tx } from '@/lib/i18n';
import { BELT_ARTS, beltHex, beltName, beltText, deleteBelt, myBelts, saveBelt, sportOf, type Belt, type BeltArt, type BeltKey } from '@/lib/sports';
import { errorText } from '@/lib/supabase';
import { colors, fonts, radius } from '@/theme';

/** Pásky a stupně (modul Sporty): BJJ, judo, karate, taekwondo. Na profilu je uvidí ostatní podle soukromí tréninků. ?art= otevře rovnou dané umění. */
export default function Belts() {
  const p = useLocalSearchParams<{ art?: string }>();
  const { data, error, reload } = useLoad(myBelts, []);
  const [open, setOpen] = useState<BeltArt | null>((BELT_ARTS.find(a => a.art === p.art)?.art) ?? null);
  const [msg, setMsg] = useState<{ text: string; kind: 'ok' | 'bad' } | null>(null);
  if (error) return <Screen edges={['bottom']}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!data) return <Screen edges={['bottom']}><Loading /></Screen>;
  return (
    <Screen edges={['bottom']}>
      <P small muted style={{ marginBottom: 12 }}>{tx('Pásky se ukážou na tvém profilu v komunitě. Kdo je uvidí, řídí soukromí „Tréninky a rekordy“.')}</P>
      <Flash text={msg?.text ?? null} kind={msg?.kind} />
      {BELT_ARTS.map(a => {
        const cur = data.find(b => b.art === a.art) ?? null;
        return (
          <ArtCard key={a.art} art={a.art} cur={cur} open={open === a.art} onToggle={() => setOpen(o => (o === a.art ? null : a.art))}
            onSaved={async (t, kind) => { setMsg({ text: t, kind }); if (kind === 'ok') { setOpen(null); await reload(); } }} />
        );
      })}
    </Screen>
  );
}

function ArtCard({ art, cur, open, onToggle, onSaved }: {
  art: BeltArt; cur: Belt | null; open: boolean; onToggle: () => void; onSaved: (t: string, kind: 'ok' | 'bad') => void;
}) {
  const kind = BELT_ARTS.find(a => a.art === art)!;
  const label = sportOf(kind.sport)!.label;
  const [belt, setBelt] = useState<BeltKey>(cur?.belt ?? kind.belts[0]);
  const [degree, setDegree] = useState(cur?.degree ?? 0);
  const [busy, setBusy] = useState(false);
  const degrees = kind.degree === 'stripes' ? [0, 1, 2, 3, 4] : belt === 'black' ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] : [];

  async function save() {
    setBusy(true);
    try { await saveBelt({ art, belt, degree: degrees.includes(degree) ? degree : 0, since: cur?.since ?? null }); onSaved(tx('Pásek uložen ✓'), 'ok'); }
    catch (e) { onSaved(errorText(e), 'bad'); }
    finally { setBusy(false); }
  }
  async function remove() {
    setBusy(true);
    try { await deleteBelt(art); onSaved(tx('Pásek odebrán'), 'ok'); } catch (e) { onSaved(errorText(e), 'bad'); } finally { setBusy(false); }
  }

  return (
    <Card style={{ marginBottom: 10 }}>
      <Pressable onPress={onToggle} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={label}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: fonts.displayBold, fontSize: 20, color: colors.ink }}>{label}</Text>
          <P small muted>{cur ? beltText(cur) : tx('nevyplněno')}</P>
        </View>
        {cur && <BeltSwatch b={cur} />}
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.muted} />
      </Pressable>
      {open && (
        <View style={{ marginTop: 12 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {kind.belts.map(b => {
              const on = belt === b;
              return (
                <Pressable key={b} onPress={() => { setBelt(b); if (kind.degree === 'dan') setDegree(b === 'black' ? 1 : 0); }}
                  accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={tx('{belt} pásek', { belt: beltName(b) })}
                  style={{ alignItems: 'center', gap: 4, padding: 6, borderRadius: radius.sm, borderWidth: 2, borderColor: on ? colors.ink : 'transparent' }}>
                  <View style={{ width: 40, height: 14, borderRadius: 3, backgroundColor: beltHex(b), borderWidth: 1, borderColor: colors.lineStrong }} />
                  <Text style={{ fontFamily: fonts.bodySemi, fontSize: 12, color: colors.ink }}>{beltName(b)}</Text>
                </Pressable>
              );
            })}
          </View>
          {degrees.length > 0 && (
            <>
              <Text style={{ fontFamily: fonts.bodySemi, fontSize: 13, color: colors.muted, marginTop: 12, marginBottom: 6 }}>
                {kind.degree === 'stripes' ? tx('Proužky') : tx('Dan')}
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {degrees.map(d => {
                  const on = degree === d;
                  return (
                    <Pressable key={d} onPress={() => setDegree(d)} accessibilityRole="button" accessibilityState={{ selected: on }}
                      accessibilityLabel={kind.degree === 'stripes' ? tn(d, '{n} proužek|{n} proužky|{n} proužků') : tx('{n}. dan', { n: d })}
                      style={{ minWidth: 40, height: 40, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', borderWidth: 1,
                        borderColor: on ? colors.ink : colors.lineStrong, backgroundColor: on ? colors.ink : colors.surface }}>
                      <Text style={{ fontFamily: fonts.display, fontSize: 18, color: on ? colors.inverse : colors.ink }}>{d}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </>
          )}
          <Row style={{ marginTop: 14, gap: 8, justifyContent: 'flex-start' }}>
            <Button kind="primary" title={tx('Uložit')} loading={busy} onPress={save} />
            {cur && <Button kind="bad" title={tx('Odebrat')} onPress={remove} disabled={busy} />}
          </Row>
        </View>
      )}
    </Card>
  );
}
