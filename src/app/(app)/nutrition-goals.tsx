import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { needsLine } from '@/components/Needs';
import { Button, Buttons, Card, ErrorBox, Field, Flash, Kicker, Loading, P, Row, Screen } from '@/components/ui';
import { useMe } from '@/lib/auth';
import { getBody, useLoad } from '@/lib/data';
import { flashNext } from '@/lib/flash';
import { fmtNum, parseNum } from '@/lib/format';
import { dailyNeeds, missingForNeeds, type Needs } from '@/lib/needs';
import { getGoals, kcalFromMacros, setGoals, type Goals } from '@/lib/nutrition';
import { errorText } from '@/lib/supabase';
import { tx } from '@/lib/i18n';

/** Denní cíle jídelníčku: trenér klientovi, klient bez trenéra sám sobě. */
export default function NutritionGoals() {
  const me = useMe();
  const { client } = useLocalSearchParams<{ client?: string }>();
  const clientId = client ?? me.id;
  const { data, error, loading, reload } = useLoad(async () => {
    const [goals, body] = await Promise.all([getGoals(clientId), getBody(clientId)]);
    const p = body.profile;
    const input = p ? {
      sex: p.sex, birth_year: p.birth_year, height_cm: p.height_cm, activity: p.activity,
      body_goal: p.body_goal, target_weight: p.target_weight != null ? Number(p.target_weight) : null, weight: body.weight,
    } : {};
    return { goals, profile: p, needs: dailyNeeds(input), missing: missingForNeeds(input) };
  }, [clientId]);
  if (error) return <Screen edges={['bottom']}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!data) return <Screen edges={['bottom']}>{loading ? <Loading /> : null}</Screen>;
  return <Form key={data.goals?.updated_at ?? 'new'} clientId={clientId} name={clientId === me.id ? null : data.profile?.name ?? null}
    g={data.goals} needs={data.needs} missing={data.missing} />;
}

function Form({ clientId, name, g, needs, missing }: {
  clientId: string; name: string | null; g: Goals | null; needs: Needs | null; missing: string[];
}) {
  const str = (v: number | null | undefined) => (v == null ? '' : String(v));
  const [kcal, setKcal] = useState(str(g?.kcal));
  const [protein, setProtein] = useState(str(g?.protein));
  const [carbs, setCarbs] = useState(str(g?.carbs));
  const [fat, setFat] = useState(str(g?.fat));
  const [fiber, setFiber] = useState(str(g?.fiber ?? 30));
  const [sugars, setSugars] = useState(str(g?.sugars_max ?? 50));
  const [water, setWater] = useState(g?.water_ml ? fmtNum(g.water_ml / 1000) : '2,5');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const int = (t: string) => (t.trim() ? Math.round(parseNum(t)) : null);
  const fromMacros = protein && carbs && fat ? kcalFromMacros(parseNum(protein), parseNum(carbs), parseNum(fat)) : null;

  function fill(n: Needs) {
    setKcal(String(n.kcal)); setProtein(String(n.protein)); setCarbs(String(n.carbs)); setFat(String(n.fat));
    setFiber(String(n.fiber)); setSugars(String(n.sugars_max)); setWater(fmtNum(n.water_ml / 1000));
  }
  const openBody = () => router.push({ pathname: '/body', params: { client: clientId } });

  async function save() {
    const k = int(kcal);
    if (k != null && (k < 500 || k > 10000)) { setMsg(tx('Kalorie zadej mezi 500 a 10 000.')); return; }
    setSaving(true); setMsg(null);
    try {
      await setGoals(clientId, {
        kcal: k, protein: int(protein), carbs: int(carbs), fat: int(fat), fiber: int(fiber),
        sugars_max: int(sugars), water_ml: water.trim() ? Math.round(parseNum(water) * 1000) : null,
      });
      flashNext(tx('Cíle uloženy ✓'));
      router.back();
    } catch (e) { setMsg(tx('Neuloženo: {p0}', { p0: errorText(e) })); setSaving(false); }
  }

  return (
    <Screen edges={['bottom']} footer={<>
      {msg ? <Flash text={msg} kind="bad" /> : null}
      <Button kind="primary" block title={saving ? tx('Ukládám…') : tx('Uložit cíle')} onPress={save} loading={saving} />
    </>}>
      {name && <Kicker style={{ marginBottom: 10 }}>{tx('Denní cíle pro {name}', { name })}</Kicker>}
      <Card panel style={{ marginBottom: 14 }}>
        {needs ? <>
          <P bold>{name ? tx('Výpočet podle údajů klienta') : tx('Výpočet podle tvých údajů')}</P>
          <P small>{needsLine(needs)}</P>
          <Buttons>
            <Button kind="primary" small title={tx('Použít výpočet')} onPress={() => fill(needs)} />
            <Button small title={name ? tx('Údaje klienta') : tx('Tělo a cíl')} onPress={openBody} />
          </Buttons>
        </> : <>
          <P bold>{tx('Spočítat z výšky, váhy a cíle?')}</P>
          <P small>{tx('Chybí: {what}.', { what: missing.join(', ') })}</P>
          <Buttons><Button small title={name ? tx('Zadat údaje klienta') : tx('Zadat výšku, váhu a cíl')} onPress={openBody} /></Buttons>
        </>}
      </Card>
      <Field label={tx('Kalorie (kcal / den)')} value={kcal} onChangeText={setKcal} keyboardType="number-pad" placeholder={tx('např. 2 000')} />
      <Row style={{ alignItems: 'flex-start' }}>
        <Field label={tx('Bílkoviny (g)')} value={protein} onChangeText={setProtein} keyboardType="number-pad" placeholder="140" style={{ flex: 1 }} />
        <Field label={tx('Sacharidy (g)')} value={carbs} onChangeText={setCarbs} keyboardType="number-pad" placeholder="200" style={{ flex: 1 }} />
        <Field label={tx('Tuky (g)')} value={fat} onChangeText={setFat} keyboardType="number-pad" placeholder="65" style={{ flex: 1 }} />
      </Row>
      {fromMacros != null && (
        <P small muted style={{ marginTop: -4, marginBottom: 12 }}>{tx('Z maker vychází {n} kcal', { n: fromMacros })}{kcal && Math.abs(fromMacros - parseNum(kcal)) > 100 ? ` – ${tx('liší se od kalorií výše.')}` : '.'}
        </P>
      )}
      <Row style={{ alignItems: 'flex-start' }}>
        <Field label={tx('Vláknina (g)')} value={fiber} onChangeText={setFiber} keyboardType="number-pad" placeholder="30" style={{ flex: 1 }} />
        <Field label={tx('Cukry max (g)')} value={sugars} onChangeText={setSugars} keyboardType="number-pad" placeholder="50" style={{ flex: 1 }} />
      </Row>
      <Field label={tx('Voda (litry / den)')} value={water} onChangeText={setWater} keyboardType="decimal-pad" placeholder="2,5" />
      <P small muted>{tx('Prázdné pole = bez cíle, jen se sčítá.')}</P>
    </Screen>
  );
}
