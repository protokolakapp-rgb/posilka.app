import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Image, Pressable, Text, View } from 'react-native';
import { Button, P } from '@/components/ui';
import { useLoad } from '@/lib/data';
import { fmtNum } from '@/lib/format';
import { tn, tx } from '@/lib/i18n';
import { discount, listProducts, openProduct, type Product } from '@/lib/shop';
import { box, card, colors, fonts, radius } from '@/theme';

export const price = (n: number) => tx('{n} Kč', { n: fmtNum(n) });

/** Řádek na Přehledu – jen když je modul zapnutý a v obchodě něco je */
export function ShopStrip() {
  const { data } = useLoad(listProducts, []);
  if (!data?.length) return null;
  const sale = data.filter(p => discount(p) != null).length;
  const label = tx('Obchod Posilky');
  const sub = [tn(data.length, '{n} produkt|{n} produkty|{n} produktů'), sale ? tn(sale, '{n} ve slevě|{n} ve slevě|{n} ve slevě') : null].filter(Boolean).join(' · ');
  return (
    <Pressable onPress={() => router.push('/shop')} accessibilityRole="button" accessibilityLabel={`${label}, ${sub}`}
      style={({ pressed }) => [{ ...box, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14, marginBottom: 8 }, pressed && { opacity: 0.75 }]}>
      <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="bag-handle" size={20} color={colors.ink} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: fonts.displayBold, fontSize: 18, color: colors.ink }}>{label}</Text>
        <P small style={{ color: sale ? colors.accentInk : colors.muted }}>{sub}</P>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.faint} />
    </Pressable>
  );
}

/** Karta produktu: fotka, název, popis, cena (se slevou), Koupit v e-shopu */
export function ProductCard({ p }: { p: Product }) {
  const d = discount(p);
  return (
    <View style={{ ...card, padding: 12, marginBottom: 10, flexDirection: 'row', gap: 12 }}>
      <View style={{ width: 96, height: 96, borderRadius: radius.sm, overflow: 'hidden', backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' }}>
        {p.image_url
          ? <Image source={{ uri: p.image_url }} style={{ width: '100%', height: '100%' }} resizeMode="cover" accessibilityIgnoresInvertColors />
          : <Ionicons name={p.kind === 'supplement' ? 'nutrition' : 'barbell'} size={36} color={colors.faint} />}
        {d != null && (
          <Text style={{ position: 'absolute', top: 6, left: 6, fontFamily: fonts.bodySemi, fontSize: 11, color: colors.onAccent, backgroundColor: colors.accent, borderRadius: radius.xs, paddingHorizontal: 5, paddingVertical: 1, overflow: 'hidden' }}>−{d} %</Text>
        )}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        {p.kind === 'supplement' && (
          <Text style={{ fontFamily: fonts.bodySemi, fontSize: 11, letterSpacing: 0.8, textTransform: 'uppercase', color: colors.muted }}>{tx('Doplněk stravy')}</Text>
        )}
        <Text style={{ fontFamily: fonts.displayBold, fontSize: 18, lineHeight: 21, color: colors.ink }}>{p.name}</Text>
        {p.short ? <P small muted style={{ marginTop: 2 }}>{p.short}</P> : null}
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: 6 }}>
          <Text style={{ fontFamily: fonts.displayBold, fontSize: 20, color: d != null ? colors.accentInk : colors.ink }}>{price(p.price_czk)}</Text>
          {p.old_price_czk != null && d != null && (
            <Text style={{ fontFamily: fonts.body, fontSize: 14, color: colors.muted, textDecorationLine: 'line-through' }}>{price(p.old_price_czk)}</Text>
          )}
        </View>
        {!p.in_stock && <P small style={{ color: colors.bad, marginTop: 2 }}>{tx('Teď není skladem')}</P>}
        <Button kind="primary" small title={tx('Koupit v e-shopu')} onPress={() => { openProduct(p); }} style={{ marginTop: 8, alignSelf: 'flex-start' }} />
      </View>
    </View>
  );
}
