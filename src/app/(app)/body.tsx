import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { NeedsCard } from '@/components/Needs';
import { Button, Chips, ErrorBox, Field, Flash, Kicker, Loading, P, Row, Screen, Toggle } from '@/components/ui';
import { useMe } from '@/lib/auth';
import { getBody, setBodyProfile, useLoad } from '@/lib/data';
import { flashNext } from '@/lib/flash';
import { fmtNum, fmtShort, parseNum } from '@/lib/format';
import { ACTIVITIES, BODY_GOALS, dailyNeeds, missingForNeeds, type Activity, type BodyGoal, type Sex } from '@/lib/needs';
import { getGoals, setGoals, type Goals } from '@/lib/nutrition';
import { errorText } from '@/lib/supabase';
import type { Measurement, Profile } from '@/lib/types';
import { card, colors, fonts, radius } from '@/theme';
import { tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';

/** Tělo a cíl: klient sám sobě, nebo trenér klientovi. Z údajů se spočítá denní potřeba pro Jídlo. */
export default function Body() {
  const me = useMe();
  const { client } = useLocalSearchParams<{ client?: string }>();
  const clientId = client ?? me.id;
  const { data, error, loading, reload } = useLoad(async () => {
    const [body, goals] = await Promise.all([getBody(clientId), getGoals(clientId)]);
    return { ...body, goals };
  }, [clientId]);
  if (error) return <Screen edges={['bottom']}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!data?.profile) return <Screen edges={['bottom']}>{loading ? <Loading /> : null}</Screen>;
  return <Form me={me} p={data.profile} last={data.last} goals={data.goals} />;
}

function Form({ me, p, last, goals }: { me: Profile; p: Profile; last: Measurement | null; goals: Goals | null }) {
  const self = p.id === me.id;
  const str = (v: number | null | undefined) => (v == null ? '' : fmtNum(Number(v)));
  const [sex, setSex] = useState<Sex | null>(p.sex ?? null);
  const [birth, setBirth] = useState(p.birth_year ? String(p.birth_year) : '');
  const [height, setHeight] = useState(p.height_cm ? String(p.height_cm) : '');
  const [activity, setActivity] = useState<Activity | null>(p.activity ?? null);
  const [goal, setGoal] = useState<BodyGoal | null>(p.body_goal ?? null);
  const [start, setStart] = useState(str(p.start_weight ?? last?.weight));
  const [target, setTarget] = useState(str(p.target_weight));
  // klient s trenérem si cíle nastaví sám jen dokud mu je trenér nenastavil
  const { on } = useModules();
  const canSetGoals = !self || !on.trainers || !p.trainer_id || !goals || goals.updated_by === me.id;
  const [apply, setApply] = useState(canSetGoals);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const num = (t: string) => (t.trim() ? parseNum(t) : null);
  const weight = last ? Number(last.weight) : num(start);
  const input = {
    sex, birth_year: num(birth), height_cm: num(height), activity, body_goal: goal,
    target_weight: num(target), weight: weight && weight > 20 ? weight : null,
  };
  const needs = dailyNeeds(input);
  const missing = missingForNeeds(input);
  const year = new Date().getFullYear();

  async function save() {
    const b = num(birth), h = num(height), sw = num(start), tw = num(target);
    if (b != null && (b < 1920 || b > year - 10)) { setMsg(tx('Rok narození zadej mezi 1920 a {p0}.', { p0: year - 10 })); return; }
    if (h != null && (h < 100 || h > 250)) { setMsg(tx('Výšku zadej v centimetrech (100–250).')); return; }
    for (const [w, label] of [[sw, tx('Počáteční')], [tw, tx('Cílová')]] as const) {
      if (w != null && (w <= 20 || w >= 400)) { setMsg(tx('{label} váha musí být v kilogramech (20–400).', { label: label })); return; }
    }
    setSaving(true); setMsg(null);
    try {
      await setBodyProfile(p.id, {
        sex, birth_year: b != null ? Math.round(b) : null, height_cm: h != null ? Math.round(h) : null, activity,
        start_weight: sw, target_weight: tw, body_goal: goal,
      });
      if (apply && canSetGoals && needs) {
        await setGoals(p.id, {
          kcal: needs.kcal, protein: needs.protein, carbs: needs.carbs, fat: needs.fat,
          fiber: needs.fiber, sugars_max: needs.sugars_max, water_ml: needs.water_ml,
        });
        flashNext(tx('Uloženo ✓ Denní cíle v Jídle jsou podle výpočtu.'));
      } else flashNext(tx('Uloženo ✓'));
      router.back();
    } catch (e) { setMsg(tx('Neuloženo: {p0}', { p0: errorText(e) })); setSaving(false); }
  }

  return (
    <Screen edges={['bottom']} footer={<>
      {msg ? <Flash text={msg} kind="bad" /> : null}
      <Button kind="primary" block title={saving ? tx('Ukládám…') : tx('Uložit')} onPress={save} loading={saving} />
    </>}>
      {!self && <Kicker style={{ marginBottom: 10 }}>{tx('Tělo a cíl – {name}', { name: p.name })}</Kicker>}
      <Chips label={tx('Pohlaví')} options={[{ value: 'm' as Sex, label: tx('Muž') }, { value: 'f' as Sex, label: tx('Žena') }]} value={sex} onChange={setSex} />
      <Row style={{ alignItems: 'flex-start' }}>
        <Field label={tx('Rok narození')} value={birth} onChangeText={setBirth} keyboardType="number-pad" placeholder={tx('např. 1995')} maxLength={4} style={{ flex: 1 }} />
        <Field label={tx('Výška (cm)')} value={height} onChangeText={setHeight} keyboardType="number-pad" placeholder={tx('např. 178')} maxLength={3} style={{ flex: 1 }} />
      </Row>

      <Chips label={tx('Cíl')} options={BODY_GOALS.map(g => ({ value: g.key, label: g.label }))} value={goal} onChange={setGoal} />
      <Row style={{ alignItems: 'flex-start' }}>
        <Field label={tx('Počáteční váha (kg)')} value={start} onChangeText={setStart} keyboardType="decimal-pad" placeholder={tx('např. 92')} style={{ flex: 1 }} />
        <Field label={tx('Cílová váha (kg)')} value={target} onChangeText={setTarget} keyboardType="decimal-pad" placeholder={tx('nepovinné')} style={{ flex: 1 }} />
      </Row>
      <P small muted style={{ marginTop: -6, marginBottom: 12 }}>
        {last
          ? tx('Počítá se s posledním vážením: {p0} kg ({p1}). Novou váhu zapiš v Pokroku → Váha.', { p0: fmtNum(Number(last.weight)), p1: fmtShort(last.date) })
          : tx('Počáteční váha se zapíše i do Pokroku → Váha.')}
      </P>

      <Text style={{ fontFamily: fonts.bodySemi, fontSize: 11, letterSpacing: 0.9, color: colors.muted, textTransform: 'uppercase', marginBottom: 6 }}>{tx('Aktivita')}</Text>
      {ACTIVITIES.map(a => {
        const on = activity === a.key;
        return (
          <Pressable key={a.key} onPress={() => setActivity(a.key)} accessibilityRole="radio" accessibilityState={{ selected: on }}
            style={{ paddingVertical: 9, paddingHorizontal: 12, borderWidth: on ? 1.5 : 1, borderColor: on ? colors.accent : colors.line, borderRadius: radius.md, marginBottom: 8, backgroundColor: on ? colors.accentSoft : colors.surface }}>
            <P bold style={{ fontSize: 15 }}>{a.label}</P>
            <P small>{a.hint}</P>
          </Pressable>
        );
      })}

      {needs ? <NeedsCard n={needs} /> : (
        <View style={{ ...card, padding: 14, marginVertical: 12 }}>
          <P bold>{tx('Ještě doplň {what}', { what: missing.join(', ') })}</P>
          <P small muted>{self ? tx('Pak tu hned uvidíš, kolik kalorií, bílkovin, sacharidů, tuků a vody potřebuješ.') : tx('Pak tu hned uvidíš, kolik kalorií, bílkovin, sacharidů, tuků a vody klient potřebuje.')}</P>
        </View>
      )}

      {canSetGoals ? (
        <Toggle label={self ? tx('Podle výpočtu nastavit denní cíle v Jídle') : tx('Nastavit klientovi denní cíle podle výpočtu')}
          hint={goals ? tx('přepíše současné cíle') : undefined} value={apply && !!needs} onChange={setApply} />
      ) : (
        <P small muted>{tx('Denní cíle ti nastavil trenér – výpočet uvidí i on a může je podle něj upravit.')}</P>
      )}
    </Screen>
  );
}
