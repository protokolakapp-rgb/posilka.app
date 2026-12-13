import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { IconBtn } from '@/components/Social';
import { Button, Chips, ErrorBox, Field, Flash, H2, Loading, P, Screen } from '@/components/ui';
import { adminDeleteSeason, adminSaveSeason, adminSeasons, type AdminSeason, type LangText } from '@/lib/admin';
import { SEASON_METRICS, type GcMetric } from '@/lib/competitions';
import { useLoad } from '@/lib/data';
import { flashNext } from '@/lib/flash';
import { dayOffset, isValidDate, parseNum } from '@/lib/format';
import { tx } from '@/lib/i18n';
import { errorText } from '@/lib/supabase';

const ICONS = ['snow', 'sparkles', 'leaf', 'sunny', 'flame', 'trophy', 'barbell', 'heart'];
const LANGS = [['cs', 'Čeština'], ['en', 'English'], ['uk', 'Українська'], ['ru', 'Русский']] as const;

/** Admin: nová sezóna nebo úprava (?id=) – názvy a popisy ve 4 jazycích, data, 1–5 cílů. */
export default function AdminSeasonEdit() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { data, error, loading, reload } = useLoad(async () => (id ? (await adminSeasons()).find(s => s.id === id) ?? null : null), [id]);
  if (error) return <Screen edges={['bottom']}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (id && data === undefined) return <Screen edges={['bottom']}>{loading ? <Loading /> : null}</Screen>;
  return <Editor s={data ?? null} />;
}

function Editor({ s }: { s: AdminSeason | null }) {
  const [title, setTitle] = useState<LangText>(s?.title ?? { cs: '' });
  const [desc, setDesc] = useState<LangText>(s?.description ?? { cs: '' });
  const [icon, setIcon] = useState(s?.icon ?? 'snow');
  const [start, setStart] = useState(s?.starts_on ?? dayOffset(7));
  const [end, setEnd] = useState(s?.ends_on ?? dayOffset(37));
  const [goals, setGoals] = useState<{ metric: GcMetric; target: string }[]>(
    s?.goals.map(g => ({ metric: g.metric, target: String(g.metric === 'tonnage' ? g.target / 1000 : g.target) })) ?? [{ metric: 'workouts', target: '12' }]);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function save() {
    if (!title.cs.trim()) { setErr(tx('Sezóna musí mít český název.')); return; }
    if (!isValidDate(start) || !isValidDate(end) || end < start) { setErr(tx('Zkontroluj datum začátku a konce.')); return; }
    setBusy(true); setErr(null);
    try {
      await adminSaveSeason({
        id: s?.id, title, description: desc, icon, starts_on: start, ends_on: end,
        goals: goals.map(g => ({ metric: g.metric, target: g.metric === 'tonnage' ? Math.round(parseNum(g.target) * 1000) : Math.round(parseNum(g.target)) })),
      });
      flashNext(tx('Sezóna uložená ✓'));
      router.back();
    } catch (e) { setErr(errorText(e)); setBusy(false); }
  }
  async function remove() {
    if (!s) return;
    setBusy(true); setErr(null);
    try { await adminDeleteSeason(s.id); flashNext(tx('Sezóna smazaná.')); router.back(); }
    catch (e) { setErr(errorText(e)); setBusy(false); setConfirm(false); }
  }

  return (
    <Screen edges={['bottom']} footer={<Button kind="primary" block title={tx('Uložit sezónu')} loading={busy} onPress={save} />}>
      <Flash text={err} kind="bad" />
      <H2>{tx('Název')}</H2>
      {LANGS.map(([k, label]) => (
        <Field key={k} label={label} value={title[k] ?? ''} onChangeText={v => setTitle(t => ({ ...t, [k]: v }))} maxLength={60}
          placeholder={k === 'cs' ? tx('např. Jarní restart') : tx('nepovinné – jinak česky')} />
      ))}
      <H2>{tx('Popis')}</H2>
      {LANGS.map(([k, label]) => (
        <Field key={k} label={label} value={desc[k] ?? ''} onChangeText={v => setDesc(t => ({ ...t, [k]: v }))} multiline maxLength={300} />
      ))}
      <Chips label={tx('Ikona')} options={ICONS.map(i => ({ value: i, label: i }))} value={icon} onChange={setIcon} />
      <Field label={tx('Začátek (RRRR-MM-DD)')} value={start} onChangeText={setStart} autoCapitalize="none" />
      <Field label={tx('Konec (RRRR-MM-DD)')} value={end} onChangeText={setEnd} autoCapitalize="none" />

      <H2>{tx('Cíle')}</H2>
      {goals.map((g, i) => (
        <View key={i} style={{ marginBottom: 8 }}>
          <Chips options={SEASON_METRICS().map(m => ({ value: m.key, label: m.label }))} value={g.metric}
            onChange={m => setGoals(gs => gs.map((x, k) => (k === i ? { ...x, metric: m } : x)))} />
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Field label={g.metric === 'tonnage' ? tx('Cíl (tuny)') : tx('Cíl (počet)')} value={g.target} keyboardType="decimal-pad"
                onChangeText={v => setGoals(gs => gs.map((x, k) => (k === i ? { ...x, target: v } : x)))} />
            </View>
            {goals.length > 1 && <View style={{ marginBottom: 14 }}><IconBtn icon="trash-outline" label={tx('Odebrat cíl')} onPress={() => setGoals(gs => gs.filter((_, k) => k !== i))} /></View>}
          </View>
        </View>
      ))}
      {goals.length < 5 && <Button small title={tx('+ Přidat cíl')} onPress={() => setGoals(gs => [...gs, { metric: 'active_days', target: '20' }])} style={{ alignSelf: 'flex-start' }} />}
      <P small muted style={{ marginTop: 10 }}>{tx('Sezóna se lidem ukáže 14 dní před začátkem. Kdo splní všechny cíle, dostane odznak a 150 XP.')}</P>

      {s && (s.members === 0
        ? <Button small kind="bad" title={confirm ? tx('Opravdu smazat sezónu?') : tx('Smazat sezónu')} onPress={() => (confirm ? remove() : setConfirm(true))} style={{ marginTop: 20, alignSelf: 'flex-start' }} />
        : <P small muted style={{ marginTop: 20 }}>{tx('Ve sezóně už jsou lidé, smazat ji nejde – jen upravit.')}</P>)}
    </Screen>
  );
}
