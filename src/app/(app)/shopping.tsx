import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, Share, Text, View } from 'react-native';
import { Button, Card, Empty, ErrorBox, Field, Flash, Loading, P, Row, Screen } from '@/components/ui';
import { useLoad } from '@/lib/data';
import { dayOffset, fmtNum, fmtShort } from '@/lib/format';
import { tx } from '@/lib/i18n';
import {
  addShoppingItem, clearCheckedShopping, deleteShoppingItem, setShoppingChecked, shoppingFromPlan, shoppingList, shoppingRange, type ShoppingItem,
} from '@/lib/mealPlan';
import { addDays } from '@/lib/planLogic';
import { errorText } from '@/lib/supabase';
import { colors, fonts, radius } from '@/theme';

const amount = (g: number | null) => (g == null ? '' : g >= 1000 ? `${fmtNum(Math.round(g / 100) / 10)} kg` : `${fmtNum(Math.round(g))} g`);

/** Nákupní seznam: suroviny z plánu na 7 dní (sečtené) + vlastní položky; odškrtávání, sdílení. */
export default function Shopping() {
  const { data, error, reload } = useLoad(async () => {
    const [items, range] = await Promise.all([shoppingList(), shoppingRange()]);
    return { items, range };
  }, []);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; kind: 'ok' | 'bad' } | null>(null);
  const [text, setText] = useState('');
  // zaškrtnutí hned na obrazovce, databáze dobíhá
  const [local, setLocal] = useState<Record<string, boolean>>({});

  async function act(key: string, fn: () => Promise<string | void>) {
    setBusy(key); setMsg(null);
    try { const t = await fn(); if (t) setMsg({ text: t, kind: 'ok' }); await reload(); setLocal({}); }
    catch (e) { setMsg({ text: errorText(e), kind: 'bad' }); }
    finally { setBusy(null); }
  }

  if (error) return <Screen edges={['bottom']}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!data) return <Screen edges={['bottom']}><Loading /></Screen>;

  const from = dayOffset(0), to = addDays(from, 6);
  const isChecked = (i: ShoppingItem) => local[i.id] ?? i.checked;
  const open = data.items.filter(i => !isChecked(i));
  const done = data.items.filter(isChecked);
  const fromPlan = data.items.some(i => i.from_plan);
  const build = () => act('plan', async () => {
    const n = await shoppingFromPlan(from, to);
    return n ? tx('Seznam sestavený z plánu ✓') : tx('V plánu na příštích 7 dní nic není – nejdřív naplánuj jídla.');
  });

  function toggle(i: ShoppingItem) {
    const v = !isChecked(i);
    setLocal(l => ({ ...l, [i.id]: v }));
    setShoppingChecked(i.id, v).catch(e => { setLocal(l => ({ ...l, [i.id]: !v })); setMsg({ text: errorText(e), kind: 'bad' }); });
  }

  function share() {
    const lines = open.map(i => `• ${i.name}${i.amount_g ? ` – ${amount(i.amount_g)}` : ''}`);
    Share.share({ message: `${tx('Nákupní seznam')}\n${lines.join('\n')}` }).catch(() => {});
  }

  return (
    <Screen edges={['bottom']}>
      {fromPlan ? (
        <Row style={{ marginBottom: 8 }}>
          <P small muted style={{ flex: 1 }}>
            {data.range ? tx('Z plánu {a} – {b}', { a: fmtShort(data.range.from), b: fmtShort(data.range.to) }) : tx('Z plánu')}
          </P>
          <Button small title={tx('Aktualizovat z plánu')} loading={busy === 'plan'} onPress={build} />
        </Row>
      ) : (
        <Card panel style={{ marginBottom: 12 }}>
          <P>{tx('Sečtu suroviny ze všeho, co máš naplánované na příštích 7 dní (kromě toho, co už je v deníku).')}</P>
          <Button kind="primary" title={tx('Sestavit z plánu')} loading={busy === 'plan'} onPress={build} style={{ marginTop: 10 }} />
        </Card>
      )}
      <Flash text={msg?.text ?? null} kind={msg?.kind} />

      {/* vlastní položka */}
      <Row style={{ alignItems: 'center' }}>
        <View style={{ flex: 1 }}>
          <Field value={text} onChangeText={setText} placeholder={tx('Přidat vlastní, např. mléko')} returnKeyType="done"
            onSubmitEditing={() => text.trim() && act('add', async () => { await addShoppingItem(text); setText(''); })} style={{ marginBottom: 0 }} />
        </View>
        <Pressable onPress={() => text.trim() && act('add', async () => { await addShoppingItem(text); setText(''); })} disabled={!text.trim() || busy === 'add'}
          accessibilityRole="button" accessibilityLabel={tx('Přidat na seznam')}
          style={{ width: 48, height: 48, borderRadius: radius.md, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center', opacity: text.trim() ? 1 : 0.4 }}>
          <Ionicons name="add" size={26} color={colors.inverse} />
        </Pressable>
      </Row>

      <View style={{ marginTop: 14 }}>
        {open.map(i => <ItemRow key={i.id} i={i} checked={false} onToggle={() => toggle(i)} onDelete={() => act(i.id, () => deleteShoppingItem(i.id))} />)}
        {!data.items.length && <Empty>{tx('Seznam je prázdný.')}</Empty>}
        {data.items.length > 0 && !open.length && <Empty>{tx('Všechno nakoupeno 🎉')}</Empty>}
      </View>

      {done.length > 0 && (
        <View style={{ marginTop: 16 }}>
          <Row style={{ marginBottom: 4 }}>
            <Text style={{ fontFamily: fonts.displayBold, fontSize: 18, color: colors.muted }}>{tx('V košíku ({n})', { n: done.length })}</Text>
            <Button small title={tx('Smazat odškrtnuté')} loading={busy === 'clear'} onPress={() => act('clear', () => clearCheckedShopping())} />
          </Row>
          {done.map(i => <ItemRow key={i.id} i={i} checked onToggle={() => toggle(i)} />)}
        </View>
      )}

      {open.length > 0 && <Button title={tx('Sdílet seznam')} onPress={share} block style={{ marginTop: 18 }} />}
    </Screen>
  );
}

function ItemRow({ i, checked, onToggle, onDelete }: { i: ShoppingItem; checked: boolean; onToggle: () => void; onDelete?: () => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderTopWidth: 1, borderColor: colors.line }}>
      <Pressable onPress={onToggle} accessibilityRole="checkbox" accessibilityState={{ checked }} accessibilityLabel={i.name}
        style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Ionicons name={checked ? 'checkmark-circle' : 'ellipse-outline'} size={26} color={checked ? colors.ok : colors.lineStrong} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: fonts.bodySemi, fontSize: 16, color: checked ? colors.muted : colors.ink, textDecorationLine: checked ? 'line-through' : 'none' }}>{i.name}</Text>
          {(i.amount_g || i.from_plan) && (
            <P small muted>{[i.amount_g ? amount(i.amount_g) : null, i.from_plan && i.uses > 1 ? tx('{n}× v plánu', { n: i.uses }) : null].filter(Boolean).join(' · ')}</P>
          )}
        </View>
      </Pressable>
      {onDelete && !i.from_plan && (
        <Pressable onPress={onDelete} accessibilityRole="button" accessibilityLabel={tx('Smazat {name}', { name: i.name })} hitSlop={8}>
          <Ionicons name="trash-outline" size={19} color={colors.muted} />
        </Pressable>
      )}
    </View>
  );
}
