import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Button, ErrorBox, Field, Flash, Kicker, Loading, P, Row, Screen } from '@/components/ui';
import { useMe } from '@/lib/auth';
import { getProfile, useLoad } from '@/lib/data';
import { flashNext } from '@/lib/flash';
import { fmtNum, parseNum } from '@/lib/format';
import { getGoals, kcalFromMacros, setGoals, type Goals } from '@/lib/nutrition';
import { errorText } from '@/lib/supabase';

/** Denní cíle jídelníčku: trenér klientovi, klient bez trenéra sám sobě. */
export default function NutritionGoals() {
  const me = useMe();
  const { client } = useLocalSearchParams<{ client?: string }>();
  const clientId = client ?? me.id;
  const { data, error, loading, reload } = useLoad(async () => {
    const [goals, profile] = await Promise.all([getGoals(clientId), getProfile(clientId)]);
    return { goals, profile };
  }, [clientId]);
  if (error) return <Screen edges={['bottom']}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!data) return <Screen edges={['bottom']}>{loading ? <Loading /> : null}</Screen>;
  return <Form clientId={clientId} name={clientId === me.id ? null : data.profile?.name ?? null} g={data.goals} />;
}

function Form({ clientId, name, g }: { clientId: string; name: string | null; g: Goals | null }) {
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

  async function save() {
    const k = int(kcal);
    if (k != null && (k < 500 || k > 10000)) { setMsg('Kalorie zadej mezi 500 a 10 000.'); return; }
    setSaving(true); setMsg(null);
    try {
      await setGoals(clientId, {
        kcal: k, protein: int(protein), carbs: int(carbs), fat: int(fat), fiber: int(fiber),
        sugars_max: int(sugars), water_ml: water.trim() ? Math.round(parseNum(water) * 1000) : null,
      });
      flashNext('Cíle uloženy ✓');
      router.back();
    } catch (e) { setMsg(`Neuloženo: ${errorText(e)}`); setSaving(false); }
  }

  return (
    <Screen edges={['bottom']} footer={<>
      {msg ? <Flash text={msg} kind="bad" /> : null}
      <Button kind="primary" block title={saving ? 'Ukládám…' : 'Uložit cíle'} onPress={save} loading={saving} />
    </>}>
      {name && <Kicker style={{ marginBottom: 10 }}>Denní cíle pro {name}</Kicker>}
      <Field label="Kalorie (kcal / den)" value={kcal} onChangeText={setKcal} keyboardType="number-pad" placeholder="např. 2 000" />
      <Row style={{ alignItems: 'flex-start' }}>
        <Field label="Bílkoviny (g)" value={protein} onChangeText={setProtein} keyboardType="number-pad" placeholder="140" style={{ flex: 1 }} />
        <Field label="Sacharidy (g)" value={carbs} onChangeText={setCarbs} keyboardType="number-pad" placeholder="200" style={{ flex: 1 }} />
        <Field label="Tuky (g)" value={fat} onChangeText={setFat} keyboardType="number-pad" placeholder="65" style={{ flex: 1 }} />
      </Row>
      {fromMacros != null && (
        <P small muted style={{ marginTop: -4, marginBottom: 12 }}>
          Z maker vychází {fromMacros} kcal{kcal && Math.abs(fromMacros - parseNum(kcal)) > 100 ? ' – liší se od kalorií výše.' : '.'}
        </P>
      )}
      <Row style={{ alignItems: 'flex-start' }}>
        <Field label="Vláknina (g)" value={fiber} onChangeText={setFiber} keyboardType="number-pad" placeholder="30" style={{ flex: 1 }} />
        <Field label="Cukry max (g)" value={sugars} onChangeText={setSugars} keyboardType="number-pad" placeholder="50" style={{ flex: 1 }} />
      </Row>
      <Field label="Voda (litry / den)" value={water} onChangeText={setWater} keyboardType="decimal-pad" placeholder="2,5" />
      <P small muted>Prázdné pole = bez cíle, jen se sčítá.</P>
    </Screen>
  );
}
