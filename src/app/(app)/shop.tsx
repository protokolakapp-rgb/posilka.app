import { useState } from 'react';
import { View } from 'react-native';
import { ProductCard } from '@/components/Shop';
import { Chips, Empty, ErrorBox, Loading, P, Screen } from '@/components/ui';
import { useLoad } from '@/lib/data';
import { tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';
import { listProducts, type ProductKind } from '@/lib/shop';
import { panelBox } from '@/theme';

/** Obchod Posilky: vybrané vybavení a doplňky stravy, nákup v e-shopu (Shoptet) */
export default function ShopScreen() {
  const { on } = useModules();
  const { data, error, reload } = useLoad(listProducts, []);
  const [kind, setKind] = useState<'all' | ProductKind>('all');
  if (!on.shop) return <Screen edges={['bottom']}><Empty>{tx('Obchod je teď vypnutý.')}</Empty></Screen>;
  if (error) return <Screen edges={['bottom']}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!data) return <Screen edges={['bottom']}><Loading /></Screen>;
  if (!data.length) return <Screen edges={['bottom']}><Empty>{tx('Obchod se připravuje. Brzy tu najdeš vybavení a doplňky stravy.')}</Empty></Screen>;
  const kinds = new Set(data.map(p => p.kind));
  const list = kind === 'all' ? data : data.filter(p => p.kind === kind);
  const supplements = list.some(p => p.kind === 'supplement');
  return (
    <Screen edges={['bottom']} onRefresh={reload}>
      {kinds.size > 1 && (
        <Chips value={kind} onChange={setKind} options={[
          { value: 'all', label: tx('Vše') }, { value: 'gear', label: tx('Vybavení') }, { value: 'supplement', label: tx('Doplňky stravy') },
        ]} />
      )}
      <View style={{ marginTop: 8 }}>{list.map(p => <ProductCard key={p.id} p={p} />)}</View>
      {supplements && (
        <View style={{ ...panelBox, padding: 12, marginTop: 4 }}>
          <P small>{tx('Doplněk stravy nenahrazuje pestrou a vyváženou stravu. Dodržuj doporučené denní dávkování na obalu, uchovávej mimo dosah dětí. Složení a všechny údaje najdeš u produktu v e-shopu.')}</P>
        </View>
      )}
      <P small muted style={{ marginTop: 12 }}>
        {tx('Nákup proběhne v e-shopu Posilky. Platba, doprava, vrácení i reklamace se řídí jeho obchodními podmínkami. Železo z aplikace se tu nepoužívá.')}
      </P>
    </Screen>
  );
}
