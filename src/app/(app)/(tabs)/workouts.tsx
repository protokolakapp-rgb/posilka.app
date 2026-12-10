import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { WorkoutCard } from '@/components/Cards';
import { Button, Empty, ErrorBox, Flash, H1, H2, Loading, P, Row, Screen } from '@/components/ui';
import { useMe } from '@/lib/auth';
import { getPeople, getWorkouts, useLoad } from '@/lib/data';
import { useFlash } from '@/lib/flash';
import { tn, tx } from '@/lib/i18n';
import { errorText } from '@/lib/supabase';
import { clearDraft, deleteTemplate, groupRows, listTemplates, loadDraft, type Draft, type Template } from '@/lib/workouts';
import { card, colors, fonts, radius } from '@/theme';

export default function MyWorkouts() {
  const me = useMe();
  const flash = useFlash();
  const { data, error, loading, reload } = useLoad(async () => {
    const [workouts, people, templates, draft] = await Promise.all([getWorkouts([me.id]), getPeople(), listTemplates(), loadDraft(me.id)]);
    return { workouts, people, templates, draft };
  }, [me.id]);

  return (
    <Screen onRefresh={reload} refreshing={loading && !!data}>
      <Row style={{ marginBottom: 8 }}>
        <H1>{tx('Moje tréninky')}</H1>
      </Row>
      <Flash text={flash.msg?.text ?? null} kind={flash.msg?.kind} />
      {error ? <ErrorBox error={error} onRetry={reload} /> : null}
      {!data ? (loading ? <Loading /> : null) : <>
        {data.draft ? <DraftCard d={data.draft} onDiscard={async () => { await clearDraft(me.id); reload(); }} />
          : <Button kind="primary" block title={tx('Začít trénink')} onPress={() => router.push('/workout-new')} style={{ marginBottom: 14 }} />}

        <Row style={{ marginTop: 6 }}>
          <H2>{tx('Šablony')}</H2>
          <Button small title={tx('+ Nová')} onPress={() => router.push({ pathname: '/workout-new', params: { tpl: 'new' } })} />
        </Row>
        {data.templates.length === 0
          ? <P small muted style={{ marginBottom: 12 }}>{tx('Ulož si trénink jako šablonu („Nohy“, „Push“…) a příště ho spustíš jedním klepnutím – s vahami z minula.')}</P>
          : data.templates.map(t => <TemplateRow key={t.id} t={t} onChanged={reload} />)}

        <H2>{tx('Historie')}</H2>
        {data.workouts.map(w => <WorkoutCard key={w.id} workout={w} people={data.people} onDeleted={reload} meId={me.id} />)}
        {data.workouts.length === 0 && <Empty>{tx('Zatím žádné tréninky.')}</Empty>}
      </>}
    </Screen>
  );
}

/** Rozdělaný trénink (uložený v telefonu) – pokračovat nebo zahodit */
function DraftCard({ d, onDiscard }: { d: Draft; onDiscard: () => void }) {
  const [armed, setArmed] = useState(false);
  const [now] = useState(() => Date.now());
  const done = d.groups.reduce((a, g) => a + g.sets.filter(s => s.done).length, 0);
  const min = Math.max(1, Math.round((now - d.startedAt) / 60000));
  return (
    <View style={{ ...card, backgroundColor: colors.accentSoft, borderColor: colors.accentLine, padding: 14, marginBottom: 14, gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Ionicons name="barbell" size={20} color={colors.accentInk} />
        <Text style={{ flex: 1, fontFamily: fonts.displayBold, fontSize: 20, color: colors.ink }}>{d.title || tx('Rozdělaný trénink')}</Text>
      </View>
      <P small>{tx('{e} · {s} · začal před {m} min', { e: tn(d.groups.length, 'cvik|cviky|cviků'), s: tn(done, 'hotová série|hotové série|hotových sérií'), m: min })}</P>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button kind="primary" title={tx('Pokračovat')} onPress={() => router.push('/workout-new')} style={{ flex: 1 }} />
        <Button kind="bad" title={armed ? tx('Opravdu zahodit?') : tx('Zahodit')} onPress={() => (armed ? onDiscard() : setArmed(true))} />
      </View>
    </View>
  );
}

function TemplateRow({ t, onChanged }: { t: Template; onChanged: () => void }) {
  const [armed, setArmed] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const names = groupRows(t.exercises).map(g => g.name);
  return (
    <View style={{ ...card, padding: 12, marginBottom: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Pressable onPress={() => router.push({ pathname: '/workout-new', params: { template: t.id } })} accessibilityRole="button"
          accessibilityLabel={tx('Začít podle šablony {name}', { name: t.name })}
          style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="play" size={22} color="#FFFFFF" />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: fonts.displayBold, fontSize: 18, color: colors.ink }}>{t.name}</Text>
          <P small muted numberOfLines={1}>{names.join(' · ')}</P>
        </View>
        <Pressable onPress={() => router.push({ pathname: '/workout-new', params: { tpl: t.id } })} accessibilityRole="button" accessibilityLabel={tx('Upravit šablonu {name}', { name: t.name })}
          style={{ width: 40, height: 40, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="pencil" size={20} color={colors.ink} />
        </Pressable>
        <Pressable onPress={async () => {
          if (!armed) { setArmed(true); return; }
          try { await deleteTemplate(t.id); onChanged(); } catch (e) { setErr(errorText(e)); }
        }} accessibilityRole="button" accessibilityLabel={armed ? tx('Opravdu smazat šablonu {name}?', { name: t.name }) : tx('Smazat šablonu {name}', { name: t.name })}
          style={{ height: 40, minWidth: 40, paddingHorizontal: armed ? 8 : 0, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 4 }}>
          <Ionicons name="trash-outline" size={20} color={armed ? colors.bad : colors.ink} />
          {armed && <Text style={{ fontFamily: fonts.bodySemi, fontSize: 13, color: colors.bad }}>{tx('Smazat?')}</Text>}
        </Pressable>
      </View>
      {err && <P small style={{ color: colors.bad }}>{err}</P>}
    </View>
  );
}
