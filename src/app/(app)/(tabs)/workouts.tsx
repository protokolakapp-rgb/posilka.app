import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WorkoutRow } from '@/components/Cards';
import { BeltPrompt } from '@/components/Sport';
import { Button, Empty, ErrorBox, Flash, H1, H2, Loading, P, Row, s as ui } from '@/components/ui';
import { useMe } from '@/lib/auth';
import { getWorkouts, getWorkoutsPage, useLoad, WORKOUT_PAGE } from '@/lib/data';
import { useFlash } from '@/lib/flash';
import { dayOffset, fmtNum } from '@/lib/format';
import { tn, tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';
import { weekStart } from '@/lib/planLogic';
import { workoutLoad } from '@/lib/sports';
import { errorText } from '@/lib/supabase';
import type { Workout } from '@/lib/types';
import { clearDraft, deleteTemplate, groupRows, listTemplates, loadDraft, type Draft, type Template } from '@/lib/workouts';
import { ProgramsSection } from '@/components/Programs';
import { card, colors, fonts, radius } from '@/theme';

export default function MyWorkouts() {
  const me = useMe();
  const { on } = useModules();
  const flash = useFlash();
  const { data, error, loading, reload } = useLoad(async () => {
    // první stránka historie + tréninky od minulého pondělí (zátěž týdne); další stránky až při posunu
    const [page, week, templates, draft] = await Promise.all([
      getWorkoutsPage(me.id, 0), getWorkouts([me.id], weekStart(dayOffset(-7))), listTemplates(), loadDraft(me.id),
    ]);
    return { page, week, templates, draft };
  }, [me.id]);

  // další stránky patří k právě načtené první stránce; po novém načtení se zahodí
  const [extra, setExtra] = useState<{ base: Workout[] | null; rows: Workout[]; end: boolean; busy: boolean; err: string | null }>(
    { base: null, rows: [], end: false, busy: false, err: null });
  const ext = data && extra.base === data.page ? extra : { base: data?.page ?? null, rows: [] as Workout[], end: false, busy: false, err: null };
  const rows = data ? [...data.page, ...ext.rows.filter(w => !data.page.some(p => p.id === w.id))] : [];
  const end = !data || data.page.length < WORKOUT_PAGE || ext.end;

  async function more() {
    if (!data || end || ext.busy) return;
    setExtra({ ...ext, busy: true, err: null });
    try {
      const next = await getWorkoutsPage(me.id, rows.length);
      setExtra({ base: data.page, rows: [...ext.rows, ...next], end: next.length < WORKOUT_PAGE, busy: false, err: null });
    } catch (e) { setExtra({ ...ext, busy: false, err: errorText(e) }); }
  }

  const header = (
    <>
      <Row style={{ marginBottom: 8 }}>
        <H1>{tx('Moje tréninky')}</H1>
      </Row>
      <Flash text={flash.msg?.text ?? null} kind={flash.msg?.kind} />
      {error ? <ErrorBox error={error} onRetry={reload} /> : null}
      {!data ? (loading ? <Loading /> : null) : <>
        <WeekLoad workouts={data.week} />
        {on.sports && <BeltPrompt lastSport={rows.find(w => w.kind === 'sport' && w.created_by === me.id)?.sport ?? null} />}
        {data.draft ? <DraftCard d={data.draft} onDiscard={async () => { await clearDraft(me.id); reload(); }} />
          : (
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
              <Button kind="primary" title={tx('Začít trénink')} onPress={() => router.push('/workout-new')} style={{ flex: 1 }} />
              <Button title={tx('Sport')} onPress={() => router.push('/sport-new')} style={{ flex: 1 }} />
            </View>
          )}
        {on.sports && (
          <Pressable onPress={() => router.push('/round-timer')} accessibilityRole="button" accessibilityLabel={tx('Kolový časovač')}
            style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, marginTop: -6, marginBottom: 8 }, pressed && { opacity: 0.6 }]}>
            <Ionicons name="timer-outline" size={20} color={colors.ink} />
            <P style={{ flex: 1 }}>{tx('Kolový časovač')}</P>
            <Ionicons name="chevron-forward" size={16} color={colors.muted} />
          </Pressable>
        )}

        <ProgramsSection hasTemplates={data.templates.length > 0} />

        <Row style={{ marginTop: 6 }}>
          <H2>{tx('Šablony')}</H2>
          <Button small title={tx('+ Nová')} onPress={() => router.push({ pathname: '/workout-new', params: { tpl: 'new' } })} />
        </Row>
        {data.templates.length === 0
          ? <P small muted style={{ marginBottom: 12 }}>{tx('Ulož si trénink jako šablonu („Nohy“, „Push“…) a příště ho spustíš jedním klepnutím – s vahami z minula.')}</P>
          : data.templates.map(t => <TemplateRow key={t.id} t={t} onChanged={reload} />)}

        <H2>{tx('Historie')}</H2>
      </>}
    </>
  );

  // historie je virtualizovaný seznam: vykreslí se jen to, co je vidět (i při stovkách tréninků)
  return (
    <SafeAreaView style={ui.safe} edges={['top']}>
      <FlatList
        data={rows}
        keyExtractor={w => w.id}
        renderItem={({ item }) => (
          <WorkoutRow workout={item} meId={me.id} onPress={() => router.push({ pathname: '/workout/[id]', params: { id: item.id } })} />
        )}
        ListHeaderComponent={header}
        ListEmptyComponent={data ? <Empty>{tx('Zatím žádné tréninky.')}</Empty> : undefined}
        ListFooterComponent={data && !end ? (
          <View style={{ paddingVertical: 8, alignItems: 'center' }}>
            {ext.busy ? <ActivityIndicator color={colors.accent} />
              : <Button small title={tx('Načíst starší')} onPress={more} />}
            {ext.err ? <P small style={{ color: colors.bad, marginTop: 6 }}>{ext.err}</P> : null}
          </View>
        ) : undefined}
        onEndReached={more}
        onEndReachedThreshold={0.5}
        initialNumToRender={12}
        windowSize={7}
        contentContainerStyle={ui.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={loading && !!data} onRefresh={reload} tintColor={colors.accent} colors={[colors.accent]} />}
      />
    </SafeAreaView>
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
          <Ionicons name="play" size={22} color={colors.onAccent} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: fonts.displayBold, fontSize: 18, color: colors.ink }}>{t.name}</Text>
          <P small muted numberOfLines={1}>{names.join(' · ')}</P>
          {t.from_trainer ? <P small style={{ color: colors.accentInk }} numberOfLines={2}>{t.trainer_note ? tx('Od trenéra: {note}', { note: t.trainer_note }) : tx('Od trenéra')}</P> : null}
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

/** Tento týden: tréninky (posilování + sport) a tréninková zátěž, porovnání s minulým týdnem */
function WeekLoad({ workouts }: { workouts: Workout[] }) {
  const [info, setInfo] = useState(false);
  const ws = weekStart(dayOffset(0));
  const prevWs = weekStart(dayOffset(-7));
  const thisW = workouts.filter(w => w.date >= ws);
  const prevW = workouts.filter(w => w.date >= prevWs && w.date < ws);
  if (!thisW.length && !prevW.length) return null;
  const load = (l: Workout[]) => l.reduce((a, w) => a + workoutLoad(w), 0);
  const now = load(thisW), before = load(prevW);
  return (
    <View style={{ ...card, padding: 12, marginBottom: 12 }}>
    <View style={{ flexDirection: 'row', gap: 12 }} accessibilityLabel={tx('Tento týden')}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: fonts.bodySemi, fontSize: 12, letterSpacing: 0.9, color: colors.muted, textTransform: 'uppercase' }}>{tx('Tento týden')}</Text>
        <Text style={{ fontFamily: fonts.display, fontSize: 28, color: colors.ink }}>{tn(thisW.length, '{n} trénink|{n} tréninky|{n} tréninků')}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Pressable onPress={() => setInfo(v => !v)} accessibilityRole="button" accessibilityState={{ expanded: info }}
          accessibilityLabel={tx('Co je zátěž?')} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Text style={{ fontFamily: fonts.bodySemi, fontSize: 12, letterSpacing: 0.9, color: colors.muted, textTransform: 'uppercase' }}>{tx('Zátěž')}</Text>
          <Ionicons name={info ? 'information-circle' : 'information-circle-outline'} size={16} color={colors.muted} />
        </Pressable>
        <Text style={{ fontFamily: fonts.display, fontSize: 28, color: colors.ink }}>{fmtNum(Math.round(now))}</Text>
        {before > 0 && <P small muted>{tx('minulý týden {n}', { n: fmtNum(Math.round(before)) })}</P>}
      </View>
    </View>
    {info && (
      <P small muted style={{ marginTop: 8 }}>
        {tx('Zátěž = minuty × náročnost (1–10). Hodina na 6 je 360. Když délka nebo náročnost chybí, počítá se 60 min × 6. Porovnávej s minulým týdnem: velký skok najednou zvyšuje riziko přetížení.')}
      </P>
    )}
    </View>
  );
}
