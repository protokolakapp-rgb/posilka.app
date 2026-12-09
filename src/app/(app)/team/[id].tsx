import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { Bar } from '@/components/Gamification';
import { PersonAvatar } from '@/components/Media';
import { SideHead, TeamReward, teamStatus } from '@/components/Teams';
import { Button, ErrorBox, Flash, H2, Kicker, Loading, P, Row, Screen } from '@/components/ui';
import { gcMetric, gcProgress, gcValue } from '@/lib/competitions';
import { useLoad } from '@/lib/data';
import { fmtShort } from '@/lib/format';
import { tn, tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';
import { teamAnswer, teamCancel, teamGet, type TeamTop } from '@/lib/teams';
import { errorText } from '@/lib/supabase';
import { colors, fonts } from '@/theme';

/** Týmová výzva: společný cíl (součet) nebo souboj skupin (průměr na člena), nejlepší přispěvatelé */
export default function TeamScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: t, error, reload } = useLoad(() => teamGet(id), [id]);
  const { on } = useModules();
  const [busy, setBusy] = useState(false);
  const [armed, setArmed] = useState(false);
  const [msg, setMsg] = useState<{ text: string; kind: 'ok' | 'bad' } | null>(null);
  if (error) return <Screen edges={['bottom']}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!t) return <Screen edges={['bottom']}><Loading /></Screen>;

  const m = gcMetric(t.metric);
  const active = t.status === 'active';
  async function run(fn: () => Promise<void>, ok: string) {
    setBusy(true); setMsg(null);
    try { await fn(); setMsg({ text: ok, kind: 'ok' }); reload(); } catch (e) { setMsg({ text: errorText(e), kind: 'bad' }); } finally { setBusy(false); setArmed(false); }
  }

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: t.kind === 'goal' ? tx('SPOLEČNÝ CÍL') : tx('SOUBOJ SKUPIN') }} />
      <Kicker>{m.label} · {fmtShort(t.starts_on)} – {fmtShort(t.ends_on)}</Kicker>
      <Text style={{ fontFamily: fonts.display, fontSize: 32, lineHeight: 34, color: colors.ink, textTransform: 'uppercase', marginBottom: 4 }}>{t.title}</Text>
      <P small muted style={{ marginBottom: 12 }}>{teamStatus(t)}</P>
      <Flash text={msg?.text ?? null} kind={msg?.kind} />

      {t.kind === 'goal' && t.target != null && (
        <View style={{ marginBottom: 12 }}>
          <Row style={{ alignItems: 'center', gap: 12, marginBottom: 8 }}>
            <SideHead s={t.a} />
            <View style={{ flex: 2 }}>
              <Text style={{ fontFamily: fonts.display, fontSize: 40, color: colors.ink }}>{gcProgress(t.metric, t.a.total ?? 0, t.target)}</Text>
              <P small muted>{tn(t.a.members ?? 0, 'dohromady · {n} člověk|dohromady · {n} lidé|dohromady · {n} lidí')}</P>
            </View>
          </Row>
          <Bar ratio={(t.a.total ?? 0) / t.target} height={12} />
          <P small muted style={{ marginTop: 6 }}>{tx('Počítá se součet všech členů skupiny ({hint}).', { hint: m.hint })}</P>
        </View>
      )}

      {t.kind === 'battle' && t.b && (
        <View style={{ marginBottom: 12 }}>
          <Row style={{ alignItems: 'center', gap: 8 }}>
            <SideHead s={t.a} lead={active && (t.a.avg ?? 0) > (t.b.avg ?? 0)} />
            {active ? (
              <Text style={{ fontFamily: fonts.display, fontSize: 40, color: colors.ink, textAlign: 'center' }}>
                {gcValue(t.metric, t.a.avg ?? 0)} : {gcValue(t.metric, t.b.avg ?? 0)}
              </Text>
            ) : <Text style={{ fontFamily: fonts.display, fontSize: 32, color: colors.ink }}>VS</Text>}
            <SideHead s={t.b} lead={active && (t.b.avg ?? 0) > (t.a.avg ?? 0)} />
          </Row>
          {active && <P small muted style={{ textAlign: 'center', marginTop: 6 }}>
            {tx('průměr na člena · členů {a} : {b}', { a: t.a.members ?? 0, b: t.b.members ?? 0 })}
          </P>}
          <P small muted style={{ marginTop: 6 }}>{tx('Rozhoduje průměr na člena ({hint}) – i menší skupina může vyhrát.', { hint: m.hint })}</P>
        </View>
      )}

      {t.status === 'pending' && t.admin_b && (
        <View style={{ borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.accent, padding: 12, gap: 8, marginBottom: 12 }}>
          <P bold>{tx('Skupina {name} vás vyzývá. Přijmete?', { name: t.a.name })}</P>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button kind="primary" title={tx('Přijmout výzvu')} loading={busy} onPress={() => run(() => teamAnswer(t.id, true), tx('Výzva přijata – do toho! 💪'))} />
            <Button title={tx('Odmítnout')} onPress={() => run(() => teamAnswer(t.id, false), tx('Výzva odmítnuta.'))} />
          </View>
        </View>
      )}

      {active && <>
        <Top title={t.b ? t.a.name : tx('Kdo nejvíc přispěl')} rows={t.top_a} metric={t.metric} />
        {t.b && <Top title={t.b.name} rows={t.top_b} metric={t.metric} />}
        <P small muted style={{ marginTop: 6 }}>{tx('Kdo ve skupině vypnul žebříček, do výsledku se počítá, ale jménem tu není.')}</P>
        {on.gamification && <TeamReward />}
      </>}

      {t.admin_a && (t.status === 'active' || t.status === 'pending') && (
        <Button small kind={armed ? 'bad' : 'default'} title={armed ? tx('Opravdu zrušit výzvu?') : tx('Zrušit výzvu')} loading={busy && armed}
          onPress={() => (armed ? run(async () => { await teamCancel(t.id); router.back(); }, '') : setArmed(true))}
          style={{ marginTop: 18, alignSelf: 'flex-start' }} />
      )}
    </Screen>
  );
}

function Top({ title, rows, metric }: { title: string; rows: TeamTop[]; metric: Parameters<typeof gcValue>[0] }) {
  return (
    <View style={{ marginBottom: 8 }}>
      <H2>{title}</H2>
      {rows.length === 0 ? <P small muted>{tx('Zatím nikdo nic nezapsal.')}</P> : rows.slice(0, 10).map((r, i) => (
        <Row key={r.id} style={{ gap: 10, paddingVertical: 6, borderTopWidth: i ? 1 : 0, borderColor: colors.lineSoft }}>
          <Text style={{ fontFamily: fonts.display, fontSize: 20, width: 26, color: colors.ink }}>{i + 1}</Text>
          <PersonAvatar name={r.name} path={r.avatar} id={r.id} size={32} />
          <P bold style={{ flex: 1 }} numberOfLines={1}>{r.name}</P>
          <Text style={{ fontFamily: fonts.display, fontSize: 18, color: colors.ink }}>{gcValue(metric, r.v)}</Text>
        </Row>
      ))}
      {rows.length > 10 && <P small muted>{tn(rows.length - 10, 'a {n} další|a {n} další|a {n} dalších')}</P>}
    </View>
  );
}
