import Ionicons from '@expo/vector-icons/Ionicons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Button, Chips, ErrorBox, Field, Flash, Kicker, Loading, P, Screen } from '@/components/ui';
import { useLoad } from '@/lib/data';
import { flashNext } from '@/lib/flash';
import { createGroup, deleteGroup, GROUP_ICONS, groupGet, updateGroup, type Group, type GroupIcon, type GroupKind } from '@/lib/groups';
import { tx } from '@/lib/i18n';
import { errorText } from '@/lib/supabase';
import { colors, radius } from '@/theme';

/** Založení a úprava skupiny: název, popis, veřejná / soukromá, ikona; smazání (zakladatel) */
export default function GroupEdit() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { data, error, reload } = useLoad(() => (id ? groupGet(id) : Promise.resolve(null)), [id]);
  if (error) return <Screen edges={['bottom']}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (id && !data) return <Screen edges={['bottom']}><Loading /></Screen>;
  return <Form g={data} />;
}

function Form({ g }: { g: Group | null }) {
  const [name, setName] = useState(g?.name ?? '');
  const [about, setAbout] = useState(g?.about ?? '');
  const [kind, setKind] = useState<GroupKind>(g?.kind ?? 'public');
  const [icon, setIcon] = useState<GroupIcon>(g?.icon ?? 'barbell');
  const [busy, setBusy] = useState(false);
  const [armed, setArmed] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function save() {
    setBusy(true); setErr(null);
    try {
      if (g) { await updateGroup(g.id, { name, about, kind, icon }); flashNext(tx('Skupina uložená ✓')); router.back(); }
      else { const id = await createGroup({ name, about, kind, icon }); flashNext(tx('Skupina založená ✓ Pozvi do ní kamarády.')); router.back(); router.push({ pathname: '/group/[id]', params: { id } }); }
    } catch (e) { setErr(errorText(e)); setBusy(false); }
  }
  async function remove() {
    if (!g) return;
    if (!armed) { setArmed(true); return; }
    setBusy(true);
    try { await deleteGroup(g.id); flashNext(tx('Skupina smazaná.')); router.dismissTo('/community'); }
    catch (e) { setErr(errorText(e)); setBusy(false); }
  }

  return (
    <Screen edges={['bottom']} footer={<Button kind="primary" block title={g ? tx('Uložit') : tx('Založit skupinu')} onPress={save} loading={busy && !armed} disabled={name.trim().length < 3} />}>
      <Stack.Screen options={{ title: g ? tx('UPRAVIT SKUPINU') : tx('NOVÁ SKUPINA') }} />
      <Flash text={err} kind="bad" />
      <Field label={tx('Název')} value={name} onChangeText={setName} maxLength={60} placeholder={tx('např. Ranní běžci Praha')} />
      <Field label={tx('O skupině (nepovinné)')} value={about} onChangeText={setAbout} multiline maxLength={500}
        placeholder={tx('Pro koho je, co spolu děláte…')} />
      <Chips label={tx('Kdo se může přidat')} options={[{ value: 'public' as const, label: tx('Kdokoli') }, { value: 'private' as const, label: tx('Se schválením') }]}
        value={kind} onChange={setKind} />
      <P small muted style={{ marginTop: -6, marginBottom: 12 }}>
        {kind === 'public' ? tx('Veřejnou skupinu najde každý v komunitě a uvidí její příspěvky.') : tx('Soukromou skupinu nikdo nenajde. Kdo dostane kód pozvánky, pošle žádost a ty (nebo správce) ji schválíš. Příspěvky vidí jen členové.')}
      </P>
      <Kicker style={{ marginBottom: 6 }}>{tx('Ikona')}</Kicker>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
        {GROUP_ICONS.map(i => (
          <Pressable key={i} onPress={() => setIcon(i)} accessibilityRole="button" accessibilityState={{ selected: icon === i }} accessibilityLabel={i}
            style={{ width: 48, height: 48, borderWidth: 1, borderColor: colors.lineStrong, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center',
              backgroundColor: icon === i ? colors.accent : 'transparent' }}>
            <Ionicons name={i} size={24} color={colors.ink} />
          </Pressable>
        ))}
      </View>
      {!g && <P small muted>{tx('Založit můžeš nejvýš 3 skupiny. Jako zakladatel můžeš jmenovat správce a odebírat členy.')}</P>}
      {g?.role === 'owner' && (
        <Button kind={armed ? 'bad' : 'default'} title={armed ? tx('Opravdu smazat skupinu i se všemi příspěvky?') : tx('Smazat skupinu')} onPress={remove}
          loading={busy && armed} block style={{ marginTop: 16 }} />
      )}
    </Screen>
  );
}
