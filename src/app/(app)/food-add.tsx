import Ionicons from '@expo/vector-icons/Ionicons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { Button, Chips, Empty, Field, Flash, H2, Kicker, ListEnd, P, Row, Screen, Tag } from '@/components/ui';
import { useAchievements } from '@/components/Badges';
import { useMe } from '@/lib/auth';
import { useLoad } from '@/lib/data';
import { flashNext } from '@/lib/flash';
import { dayOffset, fmtNum, parseNum } from '@/lib/format';
import {
  addEntry, createFood, MEALS, mealGenitive, myFoods, portion, productByBarcode, recentFoods, searchOff,
  type FoodItem, type Meal, type Nutrients,
} from '@/lib/nutrition';
import { errorText } from '@/lib/supabase';
import { colors, fonts } from '@/theme';
import { tx } from '@/lib/i18n';

type Mode = 'search' | 'scan' | 'custom' | 'portion';

/** Přidání jídla: hledání (vlastní + Open Food Facts), čárový kód, vlastní potravina → porce → uložit. */
export default function FoodAdd() {
  const me = useMe();
  const achievements = useAchievements();
  const params = useLocalSearchParams<{ meal?: string; date?: string }>();
  const [meal, setMeal] = useState<Meal>((MEALS.some(m => m.key === params.meal) ? params.meal : 'snidane') as Meal);
  const date = params.date ?? dayOffset(0);
  const [mode, setMode] = useState<Mode>('search');
  const [picked, setPicked] = useState<FoodItem | null>(null);
  const [customBarcode, setCustomBarcode] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const local = useLoad(async () => {
    const [recent, mine] = await Promise.all([recentFoods(me.id), myFoods()]);
    return { recent, mine };
  }, [me.id]);

  function pick(item: FoodItem) { setPicked(item); setMode('portion'); setNote(null); }

  async function onBarcode(code: string) {
    const own = local.data?.mine.find(f => f.barcode === code);
    if (own) { pick({ ...own, scanned: true }); return; }
    try {
      const item = await productByBarcode(code);
      if (item) { pick({ ...item, scanned: true }); return; }
      setNote(tx('Tenhle výrobek v databázi není (nebo nemá kalorie). Opiš hodnoty z obalu – uloží se ti na příště.'));
    } catch (e) {
      setNote(tx('Databázi výrobků se nepodařilo zeptat: {p0} Můžeš hodnoty opsat z obalu.', { p0: errorText(e) }));
    }
    setCustomBarcode(code); setMode('custom');
  }

  const back = () => { setMode('search'); setPicked(null); setNote(null); };

  return (
    <Screen edges={['bottom']}>
      <Chips label={tx('Jídlo')} options={MEALS.map(m => ({ value: m.key, label: m.label }))} value={meal} onChange={setMeal} />
      <Flash text={note} kind="warn" />
      {mode === 'search' && <Search local={local.data} onPick={pick} onScan={() => { setNote(null); setMode('scan'); }}
        onCustom={() => { setCustomBarcode(null); setMode('custom'); }} />}
      {mode === 'scan' && <Scanner onCode={onBarcode} onCancel={back} />}
      {mode === 'custom' && <CustomForm barcode={customBarcode} onSaved={item => { local.reload(); pick(customBarcode ? { ...item, scanned: true } : item); }} onCancel={back} />}
      {mode === 'portion' && picked && (
        <Portion item={picked} meal={meal} onCancel={back} onAdd={async grams => {
          await addEntry({ client_id: me.id, created_by: me.id, date, meal, item: picked, grams });
          achievements.check();
          flashNext(tx('{name} přidáno do {p1} ✓', { name: picked.name, p1: mealGenitive(meal) }));
          router.back();
        }} />
      )}
    </Screen>
  );
}

// ---------- hledání ----------

function FoodRow({ f, onPress }: { f: FoodItem; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={f.name}
      style={({ pressed }) => [{ paddingVertical: 9, borderTopWidth: 1, borderColor: colors.line, flexDirection: 'row', alignItems: 'center', gap: 10 }, pressed && { backgroundColor: colors.surface2 }]}>
      <View style={{ flex: 1 }}>
        <P bold style={{ fontSize: 15 }}>{f.name}</P>
        <P small muted>{[f.brand, f.serving_g ? tx('porce {p0} g', { p0: fmtNum(f.serving_g) }) : null].filter(Boolean).join(' · ') || (f.source === 'custom' ? tx('vlastní') : tx('Open Food Facts'))}</P>
        <MacroLine n={f.per100} />
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Text style={{ fontFamily: fonts.display, fontSize: 20, color: colors.ink }}>{Math.round(f.per100.kcal)}</Text>
        <Text style={{ fontFamily: fonts.displayBold, fontSize: 11, color: colors.muted, letterSpacing: 0.6 }}>{tx('KCAL/100 G')}</Text>
      </View>
    </Pressable>
  );
}

/** Makra na 100 g v řádku výsledku: B 12 · S 3,5 · T 2 (chybějící hodnota = –) */
function MacroLine({ n }: { n: Nutrients }) {
  const v = (x: number | null) => (x == null ? '–' : fmtNum(x));
  if (n.protein == null && n.carbs == null && n.fat == null) return null;
  const item = (label: string, x: number | null) => (
    <Text style={{ fontFamily: fonts.bodySemi, fontSize: 13, color: colors.ink }}>
      <Text style={{ color: colors.muted }}>{label} </Text>{x == null ? '–' : `${v(x)} g`}
    </Text>
  );
  return (
    <View style={{ flexDirection: 'row', gap: 10, marginTop: 2 }} accessibilityLabel={tx('Na 100 gramů: bílkoviny {p0}, sacharidy {p1}, tuky {p2} gramů', { p0: v(n.protein), p1: v(n.carbs), p2: v(n.fat) })}>
      {item(tx('B'), n.protein)}{item(tx('S'), n.carbs)}{item(tx('T'), n.fat)}
    </View>
  );
}

function Search({ local, onPick, onScan, onCustom }: {
  local: { recent: FoodItem[]; mine: FoodItem[] } | null;
  onPick: (f: FoodItem) => void; onScan: () => void; onCustom: () => void;
}) {
  const [text, setText] = useState('');
  const [results, setResults] = useState<FoodItem[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);

  // Open Food Facts má přísný limit na hledání → až po chvíli bez psaní a od 3 znaků
  useEffect(() => {
    const q = text.trim();
    const my = ++seq.current; // starší rozběhnuté hledání se tím zahodí
    if (q.length < 3) return;
    const t = setTimeout(async () => {
      setSearching(true); setError(null);
      try { const r = await searchOff(q); if (my === seq.current) setResults(r); }
      catch (e) { if (my === seq.current) { setError(errorText(e)); setResults([]); } }
      finally { if (my === seq.current) setSearching(false); }
    }, 700);
    return () => clearTimeout(t);
  }, [text]);

  const q = text.trim().toLowerCase();
  const mineHits = (local?.mine ?? []).filter(f => !q || f.name.toLowerCase().includes(q) || (f.brand ?? '').toLowerCase().includes(q));

  return (
    <View>
      <Field value={text} onChangeText={setText} placeholder={tx('Hledat potravinu, např. tvaroh')} autoCorrect={false} returnKeyType="search" />
      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 6 }}>
        <Button kind="primary" title={tx('Skenovat kód')} onPress={onScan} style={{ flex: 1 }} />
        <Button title={tx('+ Vlastní')} onPress={onCustom} style={{ flex: 1 }} />
      </View>

      {!q && (local?.recent.length ?? 0) > 0 && <>
        <H2>{tx('Naposledy')}</H2>
        {local!.recent.map(f => <FoodRow key={f.key} f={f} onPress={() => onPick(f)} />)}
        <ListEnd />
      </>}

      {mineHits.length > 0 && <>
        <H2>{tx('Moje potraviny')}</H2>
        {mineHits.map(f => <FoodRow key={f.key} f={f} onPress={() => onPick(f)} />)}
        <ListEnd />
      </>}

      {q.length >= 3 && <>
        <Row style={{ marginTop: 22, marginBottom: 6 }}>
          <Text style={{ fontFamily: fonts.display, fontSize: 22, color: colors.ink, textTransform: 'uppercase' }}>{tx('Databáze výrobků')}</Text>
          {searching && <ActivityIndicator color={colors.accent} />}
        </Row>
        {error && <P small bold style={{ color: colors.bad, marginBottom: 6 }}>{error}</P>}
        {results?.map(f => <FoodRow key={f.key} f={f} onPress={() => onPick(f)} />)}
        {results && results.length > 0 && <ListEnd />}
        {results && results.length === 0 && !searching && !error && <Empty>{tx('Nic nenalezeno. Zkus jiný název, naskenuj kód, nebo přidej vlastní.')}</Empty>}
      </>}
      {!q && !local?.recent.length && !local?.mine.length && (
        <Empty>{tx('Napiš název potraviny, naskenuj čárový kód na obalu, nebo přidej vlastní.')}</Empty>
      )}
    </View>
  );
}

// ---------- čárový kód ----------

function Scanner({ onCode, onCancel }: { onCode: (code: string) => Promise<void>; onCancel: () => void }) {
  const [permission, requestPermission] = useCameraPermissions();
  const [busy, setBusy] = useState(false);
  const handled = useRef(false);
  return (
    <View>
      <P muted style={{ marginBottom: 10 }}>{tx('Namiř fotoaparát na čárový kód na obalu.')}</P>
      {!permission ? <ActivityIndicator color={colors.accent} /> : !permission.granted ? (
        <View style={{ borderWidth: 3, borderColor: colors.ink, padding: 16, gap: 10 }}>
          <P bold>{tx('Posilka potřebuje přístup k fotoaparátu.')}</P>
          <Button kind="primary" title={tx('Povolit fotoaparát')} onPress={requestPermission} />
          {!permission.canAskAgain && <P small muted>{tx('Přístup je zakázaný. Povol ho v Nastavení telefonu → Aplikace → Posilka → Oprávnění.')}</P>}
        </View>
      ) : (
        <View style={{ borderWidth: 3, borderColor: colors.ink, aspectRatio: 4 / 3, overflow: 'hidden', backgroundColor: colors.ink }}>
          <CameraView style={{ flex: 1 }} facing="back"
            barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e'] }}
            onBarcodeScanned={busy ? undefined : ({ data }) => {
              if (handled.current) return;
              handled.current = true; setBusy(true);
              onCode(data).finally(() => setBusy(false));
            }} />
          {busy && (
            <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: colors.accent, padding: 10 }}>
              <Text style={{ fontFamily: fonts.display, fontSize: 18, color: colors.ink, textTransform: 'uppercase' }}>{tx('Hledám výrobek…')}</Text>
            </View>
          )}
        </View>
      )}
      <Button title={tx('Zpět na hledání')} onPress={onCancel} block style={{ marginTop: 12 }} />
    </View>
  );
}

// ---------- vlastní potravina ----------

function CustomForm({ barcode, onSaved, onCancel }: { barcode: string | null; onSaved: (f: FoodItem) => void; onCancel: () => void }) {
  const [v, setV] = useState({ name: '', brand: '', kcal: '', protein: '', carbs: '', sugars: '', fat: '', fiber: '', serving: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof v) => (t: string) => setV(x => ({ ...x, [k]: t }));
  const opt = (t: string) => (t.trim() ? parseNum(t) : null);

  async function save() {
    if (!v.name.trim()) { setError(tx('Napiš název.')); return; }
    if (!v.kcal.trim()) { setError(tx('Kalorie na 100 g jsou povinné (najdeš je na obalu).')); return; }
    const per100: Nutrients = { kcal: parseNum(v.kcal), protein: opt(v.protein), carbs: opt(v.carbs), sugars: opt(v.sugars), fat: opt(v.fat), fiber: opt(v.fiber) };
    setSaving(true); setError(null);
    try { onSaved(await createFood({ name: v.name, brand: v.brand, barcode, per100, serving_g: opt(v.serving) })); }
    catch (e) { setError(errorText(e)); setSaving(false); }
  }

  const num = (label: string, k: keyof typeof v, ph: string) => (
    <Field label={label} value={v[k]} onChangeText={set(k)} keyboardType="decimal-pad" placeholder={ph} style={{ flex: 1 }} />
  );

  return (
    <View>
      <Pressable onPress={onCancel} accessibilityRole="button"
        style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 10, borderWidth: 2, borderColor: colors.ink, paddingHorizontal: 12, alignSelf: 'flex-start' }}>
        <Ionicons name="search" size={18} color={colors.ink} />
        <Text style={{ fontFamily: fonts.displayBold, fontSize: 15, color: colors.ink, textTransform: 'uppercase', letterSpacing: 1 }}>{tx('Hledat v databázi')}</Text>
      </Pressable>
      <H2>{tx('Vlastní potravina')}</H2>
      {barcode && <P small muted style={{ marginBottom: 8 }}>{tx('Čárový kód {code} – příště se načte sám.', { code: barcode })}</P>}
      <Field label={tx('Název')} value={v.name} onChangeText={set('name')} placeholder={tx('např. Tvaroh polotučný')} />
      <Field label={tx('Značka (nepovinné)')} value={v.brand} onChangeText={set('brand')} />
      <Kicker style={{ marginBottom: 6 }}>{tx('Hodnoty na 100 g')}</Kicker>
      <Row style={{ alignItems: 'flex-start' }}>{num(tx('Kalorie (kcal)'), 'kcal', '0')}{num(tx('Bílkoviny (g)'), 'protein', '0')}</Row>
      <Row style={{ alignItems: 'flex-start' }}>{num(tx('Sacharidy (g)'), 'carbs', '0')}{num(tx('z toho cukry (g)'), 'sugars', '0')}</Row>
      <Row style={{ alignItems: 'flex-start' }}>{num(tx('Tuky (g)'), 'fat', '0')}{num(tx('Vláknina (g)'), 'fiber', '0')}</Row>
      {num(tx('Obvyklá porce (g, nepovinné)'), 'serving', tx('např. 250'))}
      {error && <Flash text={error} kind="bad" />}
      <Button kind="primary" title={tx('Uložit a pokračovat')} onPress={save} loading={saving} block />
      <Button title={tx('Zpět na hledání')} onPress={onCancel} block style={{ marginTop: 8 }} />
    </View>
  );
}

// ---------- porce ----------

function Portion({ item, meal, onAdd, onCancel }: { item: FoodItem; meal: Meal; onAdd: (grams: number) => Promise<void>; onCancel: () => void }) {
  const [grams, setGrams] = useState(item.serving_g ? fmtNum(item.serving_g) : '100');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const g = parseNum(grams);
  const p = portion(item.per100, g > 0 ? g : 0);
  const quick = [...new Set([item.serving_g, 50, 100, 150, 200, 250].filter((x): x is number => !!x && x > 0).map(x => Math.round(x)))];

  async function add() {
    if (!(g > 0)) { setError(tx('Zadej množství v gramech.')); return; }
    setSaving(true); setError(null);
    try { await onAdd(g); } catch (e) { setError(tx('Neuloženo: {p0}', { p0: errorText(e) })); setSaving(false); }
  }

  const cell = (label: string, v: number | null) => (
    <View style={{ flex: 1, paddingVertical: 8, borderLeftWidth: 1, borderColor: colors.line, paddingLeft: 8 }}>
      <Text style={{ fontFamily: fonts.display, fontSize: 22, color: colors.ink }}>{v == null ? '–' : fmtNum(v)}</Text>
      <Text style={{ fontFamily: fonts.bodySemi, fontSize: 11, color: colors.ink, textTransform: 'uppercase', letterSpacing: 0.5 }}>{label}</Text>
    </View>
  );

  return (
    <View>
      <Text style={{ fontFamily: fonts.display, fontSize: 30, lineHeight: 32, color: colors.ink, textTransform: 'uppercase', marginTop: 4 }}>{item.name}</Text>
      <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', marginTop: 4, flexWrap: 'wrap' }}>
        {item.brand && <P small muted>{item.brand}</P>}
        <Tag>{item.source === 'off' ? tx('Open Food Facts') : tx('Vlastní')}</Tag>
      </View>
      <P small muted style={{ marginTop: 4 }}>
        Na 100 g: {Math.round(item.per100.kcal)} kcal
        {item.per100.protein != null ? ` · B ${fmtNum(item.per100.protein)}` : ''}
        {item.per100.carbs != null ? ` · S ${fmtNum(item.per100.carbs)}` : ''}
        {item.per100.fat != null ? ` · T ${fmtNum(item.per100.fat)}` : ''}
      </P>

      <H2>{tx('Kolik')}</H2>
      <Row style={{ alignItems: 'center' }}>
        <View style={{ flex: 1 }}>
          <Field value={grams} onChangeText={setGrams} keyboardType="decimal-pad" placeholder="100" style={{ marginBottom: 0 }} />
        </View>
        <Text style={{ fontFamily: fonts.display, fontSize: 24, color: colors.ink }}>g</Text>
      </Row>
      <View style={{ height: 10 }} />
      <Chips options={quick.map(x => ({ value: x, label: x === Math.round(item.serving_g ?? -1) ? tx('porce {x} g', { x: x }) : `${x} g` }))}
        value={g > 0 ? Math.round(g) : null} onChange={x => setGrams(String(x))} />

      <Kicker>{tx('Do {meal}', { meal: mealGenitive(meal) })}</Kicker>
      <Text style={{ fontFamily: fonts.display, fontSize: 64, lineHeight: 66, color: colors.ink }}>
        {Math.round(p.kcal)}<Text style={{ fontSize: 24 }}>{' '}{tx('KCAL')}</Text>
      </Text>
      <View style={{ flexDirection: 'row', borderTopWidth: 3, borderBottomWidth: 1, borderColor: colors.line, marginTop: 6 }}>
        {cell(tx('Bílk.'), p.protein)}{cell(tx('Sach.'), p.carbs)}{cell(tx('Cukry'), p.sugars)}{cell(tx('Tuky'), p.fat)}{cell(tx('Vlák.'), p.fiber)}
      </View>

      {error && <View style={{ marginTop: 10 }}><Flash text={error} kind="bad" /></View>}
      <Button kind="primary" block title={saving ? tx('Ukládám…') : tx('Přidat do {p0}', { p0: mealGenitive(meal) })} onPress={add} loading={saving} style={{ marginTop: 14 }} />
      <Pressable onPress={onCancel} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 12 }} accessibilityRole="button">
        <Ionicons name="arrow-back" size={18} color={colors.ink} />
        <Text style={{ fontFamily: fonts.displayBold, fontSize: 15, color: colors.ink, textTransform: 'uppercase', letterSpacing: 1 }}>{tx('Jiná potravina')}</Text>
      </Pressable>
    </View>
  );
}
