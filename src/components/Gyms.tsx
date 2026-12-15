import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Button, Empty, Field, Flash, Loading, P } from '@/components/ui';
import { useLoad } from '@/lib/data';
import { fmtNum, fmtShort, localDay } from '@/lib/format';
import { VerifiedBadge } from '@/components/Clubs';
import { adminGymReview, adminGymsPending, gymAddress, gymsSearch, personGym, type Gym } from '@/lib/gyms';
import { tn, tx } from '@/lib/i18n';
import { errorText } from '@/lib/supabase';
import { box, card, colors, fonts } from '@/theme';

const openGym = (id: string) => router.push({ pathname: '/gym/[id]', params: { id } });

/** Hvězdičky: jen zobrazení, nebo klepnutím hodnotit */
export function Stars({ value, size = 16, onChange }: { value: number | null; size?: number; onChange?: (n: number) => void }) {
  const v = value ?? 0;
  return (
    <View style={{ flexDirection: 'row', gap: onChange ? 6 : 1 }}>
      {[1, 2, 3, 4, 5].map(n => {
        const icon = v >= n ? 'star' : v >= n - 0.5 ? 'star-half' : 'star-outline';
        const star = <Ionicons name={icon} size={size} color={v >= n - 0.5 ? colors.accent : colors.faint} />;
        return onChange
          ? <Pressable key={n} onPress={() => onChange(n)} hitSlop={4} accessibilityRole="button" accessibilityLabel={tn(n, 'Ohodnotit {n} hvězdičkou|Ohodnotit {n} hvězdičkami|Ohodnotit {n} hvězdičkami')}>{star}</Pressable>
          : <View key={n}>{star}</View>;
      })}
    </View>
  );
}

/** Řádek posilovny v seznamu */
export function GymRow({ g, onPress }: { g: Gym; onPress?: () => void }) {
  const addr = gymAddress(g);
  return (
    <Pressable onPress={onPress ?? (() => openGym(g.id))} accessibilityRole="button" accessibilityLabel={g.name}
      style={({ pressed }) => [{ ...card, padding: 12, marginBottom: 8, flexDirection: 'row', alignItems: 'center', gap: 12 },
        g.home && { borderColor: colors.accent, borderWidth: 1.5 }, pressed && { opacity: 0.75 }]}>
      <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: g.home ? colors.accent : colors.surface2, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="barbell" size={20} color={g.home ? colors.onAccent : colors.ink} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ fontFamily: fonts.displayBold, fontSize: 18, color: colors.ink }}>{g.name}</Text>
        {addr ? <P small muted numberOfLines={1}>{addr}</P> : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 2 }}>
          {g.ratings > 0 && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Stars value={g.rating} size={12} /><P small muted>{fmtNum(Number(g.rating))} ({g.ratings})</P>
          </View>}
          {g.friends > 0 && <P small style={{ color: colors.accentInk }}>{tn(g.friends, '{n} přítel tu cvičí|{n} přátelé tu cvičí|{n} přátel tu cvičí')}</P>}
          {g.verified && <VerifiedBadge small test={g.test} />}
          {g.home && <P small bold>{tx('Moje posilovna')}</P>}
          {g.status === 'pending' && <P small muted>{tx('Čeká na schválení')}</P>}
        </View>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.faint} />
    </Pressable>
  );
}

export const OsmNote = () => <P small muted style={{ marginTop: 10 }}>{tx('Seznam posiloven: © přispěvatelé OpenStreetMap (ODbL), doplněno lidmi z Posilky.')}</P>;

/** Hledání posiloven (Komunita → Posilovny a obrazovka Posilovny) */
export function GymsSection() {
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  useEffect(() => { const t = setTimeout(() => setQuery(q.trim()), 350); return () => clearTimeout(t); }, [q]);
  const { data, error, loading } = useLoad(() => gymsSearch(query), [query]);
  return (
    <View>
      <Button kind="primary" title={tx('Mapa posiloven')} onPress={() => router.push('/gym-map')} style={{ alignSelf: 'flex-start', marginBottom: 12 }} />
      <Field label={tx('Hledat posilovnu')} value={q} onChangeText={setQ} placeholder={tx('název, město nebo ulice')} autoCorrect={false} />
      {error ? <Flash text={errorText(error)} kind="bad" /> : null}
      {!data && loading ? <Loading /> : null}
      {data && !query && (data.length
        ? <P small muted style={{ marginBottom: 8 }}>{tx('Tvoje posilovna a posilovny, kde cvičí přátelé.')}</P>
        : <Empty>{tx('Najdi svou posilovnu – napiš název nebo město.')}</Empty>)}
      {data && query && !data.length && <Empty>{tx('Nic jsme nenašli. Chybí tu? Přidej ji.')}</Empty>}
      {data?.map(g => <GymRow key={g.id} g={g} />)}
      <Button title={tx('+ Přidat chybějící posilovnu')} onPress={() => router.push('/gym-new')} style={{ marginTop: 8, alignSelf: 'flex-start' }} />
      <OsmNote />
    </View>
  );
}

/** Řádek na Přehledu: moje posilovna, nebo pozvánka ji najít */
export function MyGymStrip() {
  const { data } = useLoad(() => gymsSearch(''), []);
  if (!data) return null;
  const home = data.find(g => g.home);
  const label = home ? home.name : tx('Najdi svou posilovnu');
  const sub = home
    ? (home.friends ? tn(home.friends, '{n} přítel tu cvičí|{n} přátelé tu cvičí|{n} přátel tu cvičí') : tx('Moje posilovna'))
    : tx('Uvidíš, kdo z přátel kde cvičí, hodnocení a vybavení');
  return (
    <Pressable onPress={() => (home ? openGym(home.id) : router.push('/gyms'))} accessibilityRole="button" accessibilityLabel={`${label}, ${sub}`}
      style={({ pressed }) => [{ ...box, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14, marginBottom: 8 }, pressed && { opacity: 0.75 }]}>
      <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: home ? colors.accent : colors.surface2, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={home ? 'barbell' : 'location'} size={20} color={home ? colors.onAccent : colors.ink} />
      </View>
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={{ fontFamily: fonts.displayBold, fontSize: 18, color: colors.ink }}>{label}</Text>
        <P small style={{ color: home?.friends ? colors.accentInk : colors.muted }}>{sub}</P>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.faint} />
    </Pressable>
  );
}

/** Posilovna na profilu člověka (podle jeho soukromí) */
export function PersonGym({ id }: { id: string }) {
  const { data } = useLoad(() => personGym(id), [id]);
  if (!data) return null;
  return (
    <Pressable onPress={() => openGym(data.id)} accessibilityRole="button" accessibilityLabel={tx('Cvičí v {name}', { name: data.name })}
      style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 }, pressed && { opacity: 0.7 }]}>
      <Ionicons name="barbell" size={16} color={colors.accentInk} />
      <P small>{tx('Cvičí v')} <Text style={{ fontFamily: fonts.bodySemi, color: colors.ink }}>{data.name}</Text>{data.city ? `, ${data.city}` : ''}</P>
    </Pressable>
  );
}

/** Admin: navržené posilovny ke schválení */
export function AdminGyms() {
  const { data, error, reload } = useLoad(adminGymsPending, []);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  async function review(id: string, ok: boolean) {
    setBusy(id); setErr(null);
    try { await adminGymReview(id, ok); reload(); } catch (e) { setErr(errorText(e)); } finally { setBusy(null); }
  }
  if (error) return <Flash text={errorText(error)} kind="bad" />;
  if (!data) return <Loading />;
  return (
    <View>
      <P small muted style={{ marginBottom: 8 }}>{tx('Posilovny navržené lidmi. Schválená se ukáže všem v hledání.')}</P>
      {!data.length && <Empty>{tx('Nic nečeká na schválení.')}</Empty>}
      {data.map(g => (
        <View key={g.id} style={{ ...card, padding: 12, marginBottom: 8, gap: 4 }}>
          <Text style={{ fontFamily: fonts.displayBold, fontSize: 18, color: colors.ink }}>{g.name}</Text>
          <P small>{gymAddress(g)}</P>
          <P small muted>{tx('Navrhl/a {who} · {d}', { who: g.author?.nick ? `@${g.author.nick}` : (g.author?.name ?? '–'), d: fmtShort(localDay(g.created_at)) })}</P>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
            <Button small kind="primary" title={tx('Schválit')} loading={busy === g.id} onPress={() => review(g.id, true)} />
            <Button small kind="bad" title={tx('Zamítnout')} disabled={busy === g.id} onPress={() => review(g.id, false)} />
          </View>
        </View>
      ))}
      <Flash text={err} kind="bad" />
    </View>
  );
}

