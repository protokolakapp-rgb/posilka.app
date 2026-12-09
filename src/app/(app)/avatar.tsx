import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { AvatarSvg } from '@/components/Avatar';
import { Button, Chips, Empty, ErrorBox, Flash, Loading, P, Screen } from '@/components/ui';
import { useMe } from '@/lib/auth';
import {
  buyCosmetic, cosmetics, DEFAULT_LOOK, ironText, itemName, myWallet, setAvatarLook, SLOTS,
  type Cosmetic, type Look, type Slot, type Wallet,
} from '@/lib/avatar';
import { useLoad } from '@/lib/data';
import { branch, NODES } from '@/lib/skills';
import { flashNext } from '@/lib/flash';
import { tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';
import { errorText } from '@/lib/supabase';
import { colors, fonts } from '@/theme';

const nodeOf = (key: string) => NODES.find(n => n.key === key)!;

/** Moje postava: vzhled po částech, předměty zdarma / za železo / od úrovně, uložení */
export default function AvatarScreen() {
  const { on } = useModules();
  const { data, error, reload } = useLoad(async () => {
    const [wallet, items] = await Promise.all([myWallet(), cosmetics()]);
    return { wallet, items };
  }, []);
  if (!on.gamification) return <Screen edges={['bottom']}><Empty>{tx('Postava a železo patří ke gamifikaci. Zapneš ji v Nastavení → Části aplikace.')}</Empty></Screen>;
  if (error) return <Screen edges={['bottom']}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!data) return <Screen edges={['bottom']}><Loading /></Screen>;
  return <Editor wallet={data.wallet} items={data.items} />;
}

function Editor({ wallet: initial, items }: { wallet: Wallet; items: Cosmetic[] }) {
  const me = useMe();
  const [wallet, setWallet] = useState(initial);
  const [look, setLook] = useState<Look>({ ...DEFAULT_LOOK, ...(initial.look ?? {}) });
  const [slot, setSlot] = useState<Slot>('hair');
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; kind: 'ok' | 'bad' | 'warn' } | null>(null);

  const owned = new Set(wallet.owned);
  const skills = new Set(wallet.skills ?? []);
  const has = (c: Cosmetic) => (c.skill_node ? skills.has(c.skill_node) : (c.price === 0 && c.min_level <= wallet.level) || owned.has(c.key));
  const byKey = new Map(items.map(c => [c.key, c]));
  const list = items.filter(c => c.slot === slot);
  const sel = byKey.get(look[slot] ?? '');
  // co z vybraného ještě nemám (koupit / odemknout úrovní)
  const missing = Object.values(look).map(k => byKey.get(k ?? '')).filter((c): c is Cosmetic => !!c && !has(c));

  async function buy(c: Cosmetic) {
    setBusy(c.key); setMsg(null);
    try { setWallet(await buyCosmetic(c.key)); setMsg({ text: tx('{name} je tvoje ✓', { name: itemName(c.key) }), kind: 'ok' }); }
    catch (e) { setMsg({ text: errorText(e), kind: 'bad' }); } finally { setBusy(null); }
  }

  async function save(clear?: boolean) {
    setBusy('save'); setMsg(null);
    try {
      await setAvatarLook(me.id, clear ? null : look);
      flashNext(clear ? tx('Postava odebraná.') : tx('Postava uložená ✓'));
      router.back();
    } catch (e) { setMsg({ text: errorText(e), kind: 'bad' }); setBusy(null); }
  }

  return (
    <Screen edges={['bottom']} footer={
      missing.length
        ? <P small bold style={{ textAlign: 'center', paddingVertical: 12 }}>{tx('Nejdřív odemkni: {items}', { items: missing.map(c => itemName(c.key)).join(', ') })}</P>
        : <Button kind="primary" block title={tx('Uložit postavu')} onPress={() => save()} loading={busy === 'save'} />
    }>
      <View style={{ flexDirection: 'row', gap: 16, alignItems: 'center', marginBottom: 12 }}>
        <View style={{ borderWidth: 3, borderColor: colors.ink }}><AvatarSvg look={look} size={140} /></View>
        <View style={{ flex: 1, gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Ionicons name="barbell" size={22} color={colors.ink} />
            <Text style={{ fontFamily: fonts.display, fontSize: 30, color: colors.ink }}>{wallet.iron}</Text>
          </View>
          <Text style={{ fontFamily: fonts.displayBold, fontSize: 14, letterSpacing: 1, color: colors.ink, textTransform: 'uppercase' }}>{tx('Železo')}</Text>
          <P small muted>{tx('Za každých 10 XP dostaneš 1 železo. Utrácíš ho jen za vzhled – za peníze nic.')}</P>
        </View>
      </View>
      {me.avatar_path ? <P small muted style={{ marginBottom: 8 }}>{tx('Máš fotku profilu – ostatní uvidí ji. Postava se ukáže, když fotku odebereš.')}</P> : null}
      <Flash text={msg?.text ?? null} kind={msg?.kind} />

      <Chips options={SLOTS.map(s => ({ value: s.slot, label: s.label }))} value={slot} onChange={setSlot} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {list.map(c => {
          const mine = has(c);
          const picked = look[slot] === c.key;
          const locked = c.min_level > wallet.level;
          const tree = !!c.skill_node;
          return (
            <Pressable key={c.key} onPress={() => { setLook(l => ({ ...l, [slot]: c.key })); setMsg(null); }}
              accessibilityRole="button" accessibilityState={{ selected: picked }}
              accessibilityLabel={`${itemName(c.key)}, ${mine ? tx('máš') : tree ? tx('ze stromu dovedností') : locked ? tx('od úrovně {n}', { n: c.min_level }) : ironText(c.price)}`}
              style={{ width: '31.5%', borderWidth: picked ? 3 : 2, borderColor: picked ? colors.accent : colors.ink, padding: picked ? 3 : 4, alignItems: 'center',
                backgroundColor: picked ? colors.surface2 : 'transparent' }}>
              <View style={{ opacity: mine ? 1 : 0.55 }}><AvatarSvg look={{ ...look, [slot]: c.key }} size={84} /></View>
              <Text style={{ fontFamily: fonts.bodySemi, fontSize: 12, color: colors.ink, marginTop: 3, textAlign: 'center' }} numberOfLines={1}>{itemName(c.key)}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                {!mine && tree && <Ionicons name="git-branch" size={12} color={colors.ink} />}
                {!mine && !tree && !locked && <Ionicons name="barbell" size={12} color={colors.ink} />}
                {!mine && !tree && locked && <Ionicons name="lock-closed" size={11} color={colors.ink} />}
                <Text style={{ fontFamily: fonts.displayBold, fontSize: 12, letterSpacing: 0.5, color: mine ? colors.muted : colors.ink }}>
                  {mine ? (c.price || tree ? '✓' : tx('ZDARMA')) : tree ? tx('STROM') : locked ? tx('ÚR. {n}', { n: c.min_level }) : c.price}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>

      {sel && !has(sel) && (
        <View style={{ borderWidth: 2, borderColor: colors.ink, padding: 12, marginTop: 12, gap: 8 }}>
          {sel.skill_node ? (
            <>
              <P>{tx('{name} odemkneš ve stromu dovedností ({branch}, {n}. políčko).', { name: itemName(sel.key), branch: branch(nodeOf(sel.skill_node).branch).name, n: nodeOf(sel.skill_node).tier })}</P>
              <Button kind="primary" title={tx('Strom dovedností')} onPress={() => router.push('/skills')} style={{ alignSelf: 'flex-start' }} />
            </>
          ) : sel.min_level > wallet.level ? (
            <P>{tx('{name} se odemkne na úrovni {n}. Sbírej XP – tréninky, úkoly a odznaky.', { name: itemName(sel.key), n: sel.min_level })}</P>
          ) : wallet.iron < sel.price ? (
            <P>{tx('{name} stojí {price}. Chybí ti {n} železa – to je asi {xp} XP.', { name: itemName(sel.key), price: ironText(sel.price), n: sel.price - wallet.iron, xp: (sel.price - wallet.iron) * 10 })}</P>
          ) : (
            <Button kind="primary" title={tx('Koupit {name} za {price}', { name: itemName(sel.key), price: ironText(sel.price) })}
              loading={busy === sel.key} onPress={() => buy(sel)} />
          )}
        </View>
      )}

      {initial.look && (
        <Button small title={tx('Odebrat postavu')} onPress={() => save(true)} loading={busy === 'save'} style={{ marginTop: 20, alignSelf: 'flex-start' }} />
      )}
    </Screen>
  );
}
