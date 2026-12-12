import Ionicons from '@expo/vector-icons/Ionicons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { ColorBar, colorLabel, colorOf, FitBadges, FitBar, HiddenToggle } from '@/components/FoodFit';
import { Button, Chips, Empty, Field, Flash, H2, Kicker, ListEnd, P, Row, Tag } from '@/components/ui';
import { useMe } from '@/lib/auth';
import { useLoad } from '@/lib/data';
import { fitFood, foodColor, neededColor, rankFoods, remaining, type Fit, type FoodColor, type Remaining } from '@/lib/foodFit';
import { fmtNum, parseNum } from '@/lib/format';
import { tx } from '@/lib/i18n';
import { getLocal, setLocal } from '@/lib/local';
import { planTotals } from '@/lib/mealPlan';
import { createFood, getDay, getGoals, myFoods, portion, productByBarcode, recentFoods, searchOff, sum, type FoodItem, type Nutrients } from '@/lib/nutrition';
import { errorText } from '@/lib/supabase';
import { card, colors, fonts, radius } from '@/theme';

type Mode = 'search' | 'scan' | 'custom' | 'portion';

/** Výběr potraviny: hledání (vlastní + naposledy + Open Food Facts), čárový kód, vlastní potravina → porce v gramech.
 *  Používá Přidat jídlo i editor uloženého jídla. */
export function FoodPicker({ target, addLabel, onAdd, extra, onNote, day, plan }: {
  /** nadpis nad kaloriemi porce („Do snídaně“) */
  target: string;
  /** text tlačítka („Přidat do snídaně“) */
  addLabel: (item: FoodItem) => string;
  onAdd: (item: FoodItem, grams: number) => Promise<void>;
  /** navíc nad výsledky (uložená jídla) – dostane hledaný text, co dnes zbývá (null = nehodnotit) a vybranou barvu */
  extra?: (q: string, rem: Remaining | null, color: FoodColor | null) => ReactNode;
  onNote?: (text: string | null) => void;
  /** den deníku → „Podle mých maker“ (hodnotí potraviny podle toho, co ten den zbývá do cílů); bez něj (recept) nic */
  day?: string;
  /** hodnotit podle plánu na `day` (Jídelníček), ne podle deníku */
  plan?: boolean;
}) {
  const me = useMe();
  const [mode, setMode] = useState<Mode>('search');
  const [picked, setPicked] = useState<FoodItem | null>(null);
  const [customBarcode, setCustomBarcode] = useState<string | null>(null);
  const note = (t: string | null) => onNote?.(t);

  const local = useLoad(async () => {
    const [recent, mine] = await Promise.all([recentFoods(me.id), myFoods()]);
    return { recent, mine };
  }, [me.id]);

  // co dnes zbývá do cílů; přepínač „Podle mých maker“ si telefon pamatuje (výchozí zapnuto)
  const day_ = useLoad(async () => {
    if (!day) return null;
    const [goals, eaten] = await Promise.all([getGoals(me.id), plan ? planTotals(day) : getDay(me.id, day).then(d => sum(d.food))]);
    return { rem: remaining(goals, eaten) };
  }, [me.id, day, plan]);
  const [fitOn, setFitOn] = useState(true);
  useEffect(() => { getLocal('foodFit').then(v => { if (v === 'off') setFitOn(false); }); }, []);
  const changeFit = (v: boolean) => { setFitOn(v); setLocal('foodFit', v ? null : 'off'); };
  const rem = fitOn ? day_.data?.rem ?? null : null;

  function pick(item: FoodItem) { setPicked(item); setMode('portion'); note(null); }

  async function onBarcode(code: string) {
    const own = local.data?.mine.find(f => f.barcode === code);
    if (own) { pick({ ...own, scanned: true }); return; }
    try {
      const item = await productByBarcode(code);
      if (item) { pick({ ...item, scanned: true }); return; }
      note(tx('Tenhle výrobek v databázi není (nebo nemá kalorie). Opiš hodnoty z obalu – uloží se ti na příště.'));
    } catch (e) {
      note(tx('Databázi výrobků se nepodařilo zeptat: {p0} Můžeš hodnoty opsat z obalu.', { p0: errorText(e) }));
    }
    setCustomBarcode(code); setMode('custom');
  }

  const back = () => { setMode('search'); setPicked(null); note(null); };

  return (
    <View>
      {mode === 'search' && <Search local={local.data} onPick={pick} extra={extra} rem={rem} needRem={day_.data?.rem ?? null} onScan={() => { note(null); setMode('scan'); }}
        onCustom={() => { setCustomBarcode(null); setMode('custom'); }}
        top={day_.data ? <FitBar rem={day_.data.rem} on={fitOn} onChange={changeFit} clientId={me.id} plan={plan} /> : null} />}
      {mode === 'scan' && <Scanner onCode={onBarcode} onCancel={back} />}
      {mode === 'custom' && <CustomForm barcode={customBarcode} onSaved={item => { local.reload(); pick(customBarcode ? { ...item, scanned: true } : item); }} onCancel={back} />}
      {mode === 'portion' && picked && (
        <Portion item={picked} target={target} addLabel={addLabel(picked)} onCancel={back} rem={day_.data?.rem ?? null}
          onAdd={async grams => { await onAdd(picked, grams); back(); }} />
      )}
    </View>
  );
}

// ---------- hledání ----------

export function FoodRow({ f, onPress, fit }: { f: FoodItem; onPress: () => void; fit?: Fit }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={f.name}
      style={({ pressed }) => [{ paddingVertical: 9, borderTopWidth: 1, borderColor: colors.line, flexDirection: 'row', alignItems: 'center', gap: 10 }, pressed && { backgroundColor: colors.surface2 }]}>
      <View style={{ flex: 1 }}>
        <P bold style={{ fontSize: 15 }}>{f.name}</P>
        <P small muted>{[f.brand, f.serving_g ? tx('porce {p0} g', { p0: fmtNum(f.serving_g) }) : null].filter(Boolean).join(' · ') || (f.source === 'custom' ? tx('vlastní') : tx('Open Food Facts'))}</P>
        <MacroLine n={f.per100} />
        {fit && <FitBadges fit={fit} />}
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

/** Seznam potravin; s `rem` seřazený podle toho, jak sedí do dneška, a co se nevejde ani v malé porci, je schované */
function FitList({ items, rem, onPick, view }: { items: FoodItem[]; rem: Remaining | null; onPick: (f: FoodItem) => void; view: 'grid' | 'list' }) {
  const [showHidden, setShowHidden] = useState(false);
  const ranked = rankFoods(items, rem);
  const shown = ranked ? ranked.shown : items.map(item => ({ item, fit: undefined as Fit | undefined }));
  const hidden = ranked?.hidden ?? [];
  const render = (list: { item: FoodItem; fit?: Fit }[]) => view === 'grid'
    ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', paddingTop: 4 }}>
        {list.map(({ item, fit }) => <FoodCard key={item.key} f={item} fit={fit} onPress={() => onPick(item)} />)}
      </View>
    : <>{list.map(({ item, fit }) => <FoodRow key={item.key} f={item} fit={fit} onPress={() => onPick(item)} />)}</>;
  return (
    <>
      {render(shown)}
      {hidden.length > 0 && <HiddenToggle n={hidden.length} open={showHidden} onToggle={() => setShowHidden(v => !v)} />}
      {showHidden && render(hidden)}
    </>
  );
}

/** Potravina jako karta (jako v MTG): rámeček a hlavička v barvě skupiny, kalorie na 100 g v kolečku, dole B / S / T */
export function FoodCard({ f, onPress, fit }: { f: FoodItem; onPress: () => void; fit?: Fit }) {
  const c = foodColor(f.per100);
  const col = colorOf(c);
  const stat = (label: string, x: number | null) => (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <Text style={{ fontFamily: fonts.display, fontSize: 20, lineHeight: 22, color: colors.ink }}>{x == null ? '–' : fmtNum(Math.round(x * 10) / 10)}</Text>
      <Text style={{ fontFamily: fonts.bodySemi, fontSize: 11, color: colors.muted }}>{label}</Text>
    </View>
  );
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={f.name}
      accessibilityHint={[c ? colorLabel(c) : null, tx('{kcal} kcal na 100 g', { kcal: Math.round(f.per100.kcal) })].filter(Boolean).join(', ')}
      style={({ pressed }) => [{ width: '48.5%', borderWidth: 2, borderColor: col, borderRadius: radius.sm, backgroundColor: colors.surface, overflow: 'hidden', marginBottom: 8 }, pressed && { opacity: 0.8 }]}>
      <View style={{ backgroundColor: col, paddingLeft: 8, paddingRight: 6, paddingVertical: 6, flexDirection: 'row', alignItems: 'flex-start', gap: 6, minHeight: 48 }}>
        <Text numberOfLines={2} style={{ flex: 1, fontFamily: fonts.displayBold, fontSize: 15, lineHeight: 17, color: colors.inverse }}>{f.name}</Text>
        <View style={{ minWidth: 34, height: 34, borderRadius: 17, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 }}>
          <Text style={{ fontFamily: fonts.display, fontSize: 15, color: colors.ink }}>{Math.round(f.per100.kcal)}</Text>
        </View>
      </View>
      <View style={{ paddingHorizontal: 8, paddingTop: 5, paddingBottom: 8 }}>
        <Text numberOfLines={1} style={{ fontFamily: fonts.bodySemi, fontSize: 11, color: col, textTransform: 'uppercase', letterSpacing: 0.6 }}>
          {c ? colorLabel(c) : tx('Bez maker')}
        </Text>
        <P small muted numberOfLines={1}>{[f.brand, f.serving_g ? tx('porce {p0} g', { p0: fmtNum(f.serving_g) }) : null].filter(Boolean).join(' · ') || (f.source === 'custom' ? tx('vlastní') : tx('Open Food Facts'))}</P>
        <View style={{ flexDirection: 'row', marginTop: 6, borderTopWidth: 1, borderColor: colors.lineSoft, paddingTop: 5 }}
          accessibilityLabel={tx('Na 100 gramů: bílkoviny {p0}, sacharidy {p1}, tuky {p2} gramů', { p0: f.per100.protein ?? '–', p1: f.per100.carbs ?? '–', p2: f.per100.fat ?? '–' })}>
          {stat(tx('B'), f.per100.protein)}{stat(tx('S'), f.per100.carbs)}{stat(tx('T'), f.per100.fat)}
        </View>
        {fit && <FitBadges fit={fit} />}
      </View>
    </Pressable>
  );
}

function Search({ local, onPick, onScan, onCustom, extra, rem, needRem, top }: {
  local: { recent: FoodItem[]; mine: FoodItem[] } | null;
  onPick: (f: FoodItem) => void; onScan: () => void; onCustom: () => void;
  extra?: (q: string, rem: Remaining | null, color: FoodColor | null) => ReactNode;
  /** co dnes zbývá (zapnuté „Podle mých maker“), jinak null */
  rem: Remaining | null;
  /** co dnes zbývá i s vypnutým přepínačem – jen kvůli „chybí X g“ u barvy */
  needRem: Remaining | null;
  /** nad tlačítky: Zbývá dnes + přepínač */
  top?: ReactNode;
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
  // barva (převažující makro) a zobrazení karty / seznam; zobrazení si telefon pamatuje
  const [color, setColor] = useState<FoodColor | null>(null);
  const [view, setView] = useState<'grid' | 'list'>('grid');
  useEffect(() => { getLocal('foodView').then(v => { if (v === 'list') setView('list'); }); }, []);
  const changeView = (v: 'grid' | 'list') => { setView(v); setLocal('foodView', v === 'grid' ? null : v); };
  const inColor = (items: FoodItem[]) => (color ? items.filter(f => foodColor(f.per100) === color) : items);

  const mineHits = inColor((local?.mine ?? []).filter(f => !q || f.name.toLowerCase().includes(q) || (f.brand ?? '').toLowerCase().includes(q)));
  // bez hledaného textu a s makry: naposledy + vlastní dohromady, seřazené podle dneška
  const recommend = !q && rem ? inColor(dedupe([...(local?.recent ?? []), ...(local?.mine ?? [])])) : null;
  const recent = inColor(local?.recent ?? []);
  const found = results ? inColor(results) : null;

  return (
    <View>
      {top}
      <Field value={text} onChangeText={setText} placeholder={tx('Hledat potravinu, např. tvaroh')} autoCorrect={false} returnKeyType="search" />
      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 6 }}>
        <Button kind="primary" title={tx('Skenovat kód')} onPress={onScan} style={{ flex: 1 }} />
        <Button title={tx('+ Vlastní')} onPress={onCustom} style={{ flex: 1 }} />
      </View>

      <ColorBar value={color} onChange={setColor} needed={neededColor(needRem)} view={view} onView={changeView} />

      {extra?.(q, rem, color)}

      {recommend && recommend.length > 0 && <>
        <H2>{tx('Doporučeno pro dnešek')}</H2>
        <FitList items={recommend} rem={rem} onPick={onPick} view={view} />
        <ListEnd />
      </>}

      {!recommend && !q && recent.length > 0 && <>
        <H2>{tx('Naposledy')}</H2>
        <FitList items={recent} rem={null} onPick={onPick} view={view} />
        <ListEnd />
      </>}

      {!recommend && mineHits.length > 0 && <>
        <H2>{tx('Moje potraviny')}</H2>
        <FitList items={mineHits} rem={rem} onPick={onPick} view={view} />
        <ListEnd />
      </>}

      {q.length >= 3 && <>
        <Row style={{ marginTop: 22, marginBottom: 6 }}>
          <Text style={{ fontFamily: fonts.displayBold, fontSize: 22, color: colors.ink }}>{tx('Databáze výrobků')}</Text>
          {searching && <ActivityIndicator color={colors.accent} />}
        </Row>
        {error && <P small bold style={{ color: colors.bad, marginBottom: 6 }}>{error}</P>}
        {found && <FitList items={found} rem={rem} onPick={onPick} view={view} />}
        {found && found.length > 0 && <ListEnd />}
        {results && results.length === 0 && !searching && !error && <Empty>{tx('Nic nenalezeno. Zkus jiný název, naskenuj kód, nebo přidej vlastní.')}</Empty>}
        {color && results && results.length > 0 && found?.length === 0 && <Empty>{tx('Mezi výsledky nic v barvě {c}. Klepni na Vše.', { c: colorLabel(color) })}</Empty>}
      </>}
      {color && !q && local && (recommend ?? [...recent, ...mineHits]).length === 0 && (
        <Empty>{tx('Ze tvých potravin nic v barvě {c}. Napiš, co hledáš, nebo klepni na Vše.', { c: colorLabel(color) })}</Empty>
      )}
      {!q && !local?.recent.length && !local?.mine.length && (
        <Empty>{tx('Napiš název potraviny, naskenuj čárový kód na obalu, nebo přidej vlastní.')}</Empty>
      )}
    </View>
  );
}

/** stejná potravina v Naposledy i v Moje potraviny jen jednou */
function dedupe(items: FoodItem[]) {
  const seen = new Set<string>();
  return items.filter(f => {
    const k = `${f.name.toLowerCase()}|${(f.brand ?? '').toLowerCase()}`;
    if (seen.has(f.key) || seen.has(k)) return false;
    seen.add(f.key); seen.add(k);
    return true;
  });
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
        <View style={{ ...card, padding: 16, gap: 10 }}>
          <P bold>{tx('Posilka potřebuje přístup k fotoaparátu.')}</P>
          <Button kind="primary" title={tx('Povolit fotoaparát')} onPress={requestPermission} />
          {!permission.canAskAgain && <P small muted>{tx('Přístup je zakázaný. Povol ho v Nastavení telefonu → Aplikace → Posilka → Oprávnění.')}</P>}
        </View>
      ) : (
        <View style={{ ...card, aspectRatio: 4 / 3, overflow: 'hidden', backgroundColor: colors.ink }}>
          <CameraView style={{ flex: 1 }} facing="back"
            barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e'] }}
            onBarcodeScanned={busy ? undefined : ({ data }) => {
              if (handled.current) return;
              handled.current = true; setBusy(true);
              onCode(data).finally(() => setBusy(false));
            }} />
          {busy && (
            <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: colors.accent, padding: 10 }}>
              <Text style={{ fontFamily: fonts.displayBold, fontSize: 18, color: colors.ink }}>{tx('Hledám výrobek…')}</Text>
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
        style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 10, ...card, paddingHorizontal: 12, alignSelf: 'flex-start' }}>
        <Ionicons name="search" size={18} color={colors.ink} />
        <Text style={{ fontFamily: fonts.bodySemi, fontSize: 13, color: colors.ink, textTransform: 'uppercase', letterSpacing: 0.9 }}>{tx('Hledat v databázi')}</Text>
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

function Portion({ item, target, addLabel, onAdd, onCancel, rem }: {
  item: FoodItem; target: string; addLabel: string; onAdd: (grams: number) => Promise<void>; onCancel: () => void;
  /** co dnes zbývá do cílů (i s vypnutým „Podle mých maker“ – tady jen informace) */
  rem: Remaining | null;
}) {
  const [grams, setGrams] = useState(item.serving_g ? fmtNum(item.serving_g) : '100');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const g = parseNum(grams);
  const p = portion(item.per100, g > 0 ? g : 0);
  const fit = rem && g > 0 ? fitFood(item.per100, g, rem) : null;
  // kolik se vejde do limitů (počítáno z celé porce, ať se nabídka nemění při psaní)
  const fitsMax = rem ? fitFood(item.per100, item.serving_g, rem).maxGrams : null;
  const quick = [...new Set([item.serving_g, 50, 100, 150, 200, 250].filter((x): x is number => !!x && x > 0).map(x => Math.round(x)))];
  if (fitsMax && fitsMax >= 5 && !quick.includes(fitsMax) && fitsMax < Math.max(...quick)) quick.unshift(fitsMax);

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
        {tx('Na 100 g: {kcal} kcal', { kcal: Math.round(item.per100.kcal) })}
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
      <Chips options={quick.map(x => ({ value: x, label: x === Math.round(item.serving_g ?? -1) ? tx('porce {x} g', { x: x }) : x === fitsMax ? tx('vejde se {g} g', { g: x }) : `${x} g` }))}
        value={g > 0 ? Math.round(g) : null} onChange={x => setGrams(String(x))} />

      <Kicker>{target}</Kicker>
      <Text style={{ fontFamily: fonts.display, fontSize: 64, lineHeight: 66, color: colors.ink }}>
        {Math.round(p.kcal)}<Text style={{ fontSize: 24 }}>{' '}{tx('KCAL')}</Text>
      </Text>
      <View style={{ flexDirection: 'row', borderTopWidth: 3, borderBottomWidth: 1, borderColor: colors.line, marginTop: 6 }}>
        {cell(tx('Bílk.'), p.protein)}{cell(tx('Sach.'), p.carbs)}{cell(tx('Cukry'), p.sugars)}{cell(tx('Tuky'), p.fat)}{cell(tx('Vlák.'), p.fiber)}
      </View>

      {rem && fit && <AfterAdd rem={rem} p={p} fit={fit} />}

      {error && <View style={{ marginTop: 10 }}><Flash text={error} kind="bad" /></View>}
      <Button kind="primary" block title={saving ? tx('Ukládám…') : addLabel} onPress={add} loading={saving} style={{ marginTop: 14 }} />
      <Pressable onPress={onCancel} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 12 }} accessibilityRole="button">
        <Ionicons name="arrow-back" size={18} color={colors.ink} />
        <Text style={{ fontFamily: fonts.bodySemi, fontSize: 13, color: colors.ink, textTransform: 'uppercase', letterSpacing: 0.9 }}>{tx('Jiná potravina')}</Text>
      </Pressable>
    </View>
  );
}

/** Pod porcí: kolik po přidání zbude do cílů; přes limit červeně */
function AfterAdd({ rem, p, fit }: { rem: Remaining; p: Nutrients; fit: Fit }) {
  const part = (k: 'kcal' | 'protein' | 'carbs' | 'fat', label: (v: string) => string) => {
    const left = rem.left[k];
    if (left == null) return null;
    const v = Math.round(left - (p[k] ?? 0));
    const over = v < 0 && k !== 'protein';
    return (
      <Text key={k} style={{ fontFamily: fonts.bodySemi, fontSize: 14, color: over && fit.over.includes(k as never) ? colors.bad : colors.ink }}>
        {v < 0 ? tx('přes {v}', { v: label(fmtNum(-v)) }) : label(fmtNum(v))}
      </Text>
    );
  };
  return (
    <View style={{ marginTop: 10 }} accessibilityLabel={tx('Po přidání zbude')}>
      <Kicker>{tx('Po přidání zbude')}</Kicker>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 2 }}>
        {[part('kcal', v => tx('{v} kcal', { v })), part('protein', v => tx('B {v} g', { v })),
          part('carbs', v => tx('S {v} g', { v })), part('fat', v => tx('T {v} g', { v }))]}
      </View>
      <FitBadges fit={fit} />
    </View>
  );
}
