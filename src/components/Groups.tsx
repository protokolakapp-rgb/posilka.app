import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Button, Empty, Field, Flash, H2, ListEnd, Loading, P, Row } from '@/components/ui';
import { useLoad } from '@/lib/data';
import { groupsList, joinGroupByCode, roleName, type Group } from '@/lib/groups';
import { tn, tx } from '@/lib/i18n';
import { errorText } from '@/lib/supabase';
import { card, colors, fonts, radius } from '@/theme';

export function GroupIconBox({ g, size = 44 }: { g: Pick<Group, 'icon'>; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderWidth: 1, borderColor: colors.lineStrong, borderRadius: radius.sm, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={g.icon} size={Math.round(size * 0.55)} color={colors.ink} />
    </View>
  );
}

export const groupMeta = (g: Group) => [
  g.kind === 'private' ? tx('soukromá') : tx('veřejná'),
  tn(g.members, '{n} člen|{n} členové|{n} členů'),
  g.role ? roleName(g.role) : g.requested ? tx('čeká na schválení') : null,
  g.requests ? tn(g.requests, '{n} žádost|{n} žádosti|{n} žádostí') : null,
].filter(Boolean).join(' · ');

export function GroupRow({ g, first }: { g: Group; first?: boolean }) {
  return (
    <Pressable onPress={() => router.push({ pathname: '/group/[id]', params: { id: g.id } })} accessibilityRole="button" accessibilityLabel={g.name}
      style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderTopWidth: first ? 0 : 1, borderColor: colors.lineSoft },
        pressed && { backgroundColor: colors.surface2 }]}>
      <GroupIconBox g={g} />
      <View style={{ flex: 1 }}>
        <P bold style={{ fontSize: 16 }} numberOfLines={1}>{g.name}</P>
        <P small muted numberOfLines={1}>{groupMeta(g)}</P>
      </View>
      <Ionicons name="chevron-forward" size={20} color={colors.ink} />
    </Pressable>
  );
}

/** Komunita → Skupiny: moje skupiny, založit, přidat se kódem, hledat veřejné */
export function GroupsSection() {
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => { const t = setTimeout(() => setQuery(q.trim()), 400); return () => clearTimeout(t); }, [q]);
  const { data, loading, reload } = useLoad(() => groupsList(query), [query]);

  async function join() {
    if (!code?.trim()) return;
    setBusy(true); setErr(null);
    try {
      const r = await joinGroupByCode(code); setCode(null);
      if (r.status === 'requested') { setNote(tx('Žádost odeslaná ✓ Správce skupiny ji musí schválit – dáme ti vědět.')); reload(); }
      else router.push({ pathname: '/group/[id]', params: { id: r.id } });
    }
    catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
  }

  const mine = (data ?? []).filter(g => g.role || g.requested);
  const others = (data ?? []).filter(g => !g.role && !g.requested);
  return (
    <View>
      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
        <Button kind="primary" title={tx('+ Založit skupinu')} onPress={() => router.push('/group-edit')} style={{ flex: 1 }} />
        <Button title={tx('Mám kód')} onPress={() => setCode(c => (c === null ? '' : null))} style={{ flex: 1 }} />
      </View>
      <Flash text={note} kind="ok" />
      {code !== null && (
        <View style={{ ...card, padding: 12, marginBottom: 12 }}>
          <Field label={tx('Kód pozvánky')} value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} maxLength={8} placeholder="ABCD2345" />
          <Flash text={err} kind="bad" />
          <Button kind="primary" title={tx('Přidat se')} loading={busy} onPress={join} disabled={code.trim().length < 8} />
          <P small muted style={{ marginTop: 6 }}>{tx('Do soukromé skupiny se dostaneš, až žádost schválí její správce.')}</P>
        </View>
      )}

      {!query && <>
        <H2>{tx('Moje skupiny')}</H2>
        {!data && loading ? <Loading /> : mine.length === 0
          ? <Empty>{tx('Zatím nejsi v žádné skupině. Přidej se k veřejné níže, založ vlastní, nebo zadej kód od kamaráda.')}</Empty>
          : mine.map((g, i) => <GroupRow key={g.id} g={g} first={i === 0} />)}
        {mine.length > 0 && <ListEnd />}
      </>}

      <H2>{query ? tx('Výsledky') : tx('Veřejné skupiny')}</H2>
      <Field value={q} onChangeText={setQ} placeholder={tx('Hledat skupinu, např. běh, trojboj')} autoCorrect={false} />
      {data && (query ? data : others).length === 0 && <Empty>{query ? tx('Nic nenalezeno. Zkus jiné slovo, nebo skupinu založ.') : tx('Zatím žádné veřejné skupiny – založ první!')}</Empty>}
      {(query ? data ?? [] : others).map((g, i) => <GroupRow key={g.id} g={g} first={i === 0} />)}
    </View>
  );
}

/** Skupina skrytá moderátorem */
export function HiddenGroupNote() {
  return (
    <Row style={{ borderWidth: 1, borderColor: colors.badLine, backgroundColor: colors.badSoft, borderRadius: radius.md, padding: 10, marginBottom: 10, gap: 8 }}>
      <Ionicons name="eye-off" size={20} color={colors.bad} />
      <Text style={{ flex: 1, fontFamily: fonts.body, fontSize: 14, color: colors.bad }}>{tx('Skupinu skryl moderátor – ostatní ji nenajdou a nové členy nepřijme.')}</Text>
    </Row>
  );
}
