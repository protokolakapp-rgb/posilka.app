import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { HomeRow } from '@/components/HomeRow';
import { Button, Card, Chips, Field, Flash, H2, P } from '@/components/ui';
import { gymBranches, gymNetwork, gymNetworkLeave, gymNetworkLink, gymNetworkRename, type GymNetwork } from '@/lib/clubs';
import { useLoad } from '@/lib/data';
import { tx } from '@/lib/i18n';
import { errorText } from '@/lib/supabase';
import { colors } from '@/theme';

const place = (b: { name: string; city: string | null }) => (b.city ? `${b.name} · ${b.city}` : b.name);

/**
 * Moje posilovna → Profil: síť poboček. Majitel propojí své další ověřené posilovny (permanentka do všech poboček,
 * čísla za celou síť), přejmenuje síť nebo pobočku odpojí. Správce síť jen vidí.
 */
export function NetworkCard({ gymId }: { gymId: string }) {
  const { data: n, reload } = useLoad(() => gymNetwork(gymId).catch(() => null), [gymId]);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const [sure, setSure] = useState(false);
  const [edit, setEdit] = useState<string | null>(null);
  if (!n) return null;
  const run = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(key); setMsg(null);
    try { await fn(); setMsg({ text: ok }); setSure(false); setEdit(null); reload(); } catch (e) { setMsg({ text: errorText(e), bad: true }); } finally { setBusy(null); }
  };
  const inNet = !!n.id;
  const cands = n.candidates ?? [];
  return (
    <>
      <H2>{tx('Pobočky')}</H2>
      <Card>
        <View testID="gym-network">
          {!inNet ? (
            <P small muted style={{ marginBottom: 8 }}>
              {tx('Máš víc posiloven? Propoj je do sítě: permanentka pak může platit ve všech pobočkách a souhrn uvidíš za celou síť. Tým, rozvrh a novinky zůstanou u každé pobočky zvlášť.')}
            </P>
          ) : (
            <>
              {edit == null ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                  <P bold style={{ flex: 1 }}>{n.name}</P>
                  {n.can_edit && (
                    <Pressable onPress={() => setEdit(n.name ?? '')} accessibilityRole="button" accessibilityLabel={tx('Přejmenovat síť')} hitSlop={8}>
                      <Ionicons name="pencil" size={18} color={colors.muted} />
                    </Pressable>
                  )}
                </View>
              ) : (
                <View style={{ marginBottom: 6 }}>
                  <Field label={tx('Název sítě')} value={edit} onChangeText={setEdit} maxLength={60} />
                  <Button small title={tx('Uložit')} loading={busy === 'name'} disabled={edit.trim().length < 2} style={{ alignSelf: 'flex-start' }}
                    onPress={() => run('name', () => gymNetworkRename(gymId, edit), tx('Uloženo ✓'))} />
                </View>
              )}
              {n.branches.map(b => (
                <HomeRow key={b.id} icon={b.here ? 'location' : 'business'} testID="network-branch"
                  title={b.here ? tx('{name} (tahle)', { name: b.name }) : b.name} sub={b.city}
                  onPress={b.here || !b.manager ? undefined : () => router.push({ pathname: '/gym-manage/[id]', params: { id: b.id } })} />
              ))}
              {!n.all_mine && <P small muted style={{ marginTop: 4 }}>{tx('Čísla za celou síť vidí jen ten, kdo spravuje všechny pobočky.')}</P>}
            </>
          )}
          {n.can_edit && cands.length > 0 && <>
            <P small bold style={{ marginTop: inNet ? 10 : 0, marginBottom: 4 }}>{inNet ? tx('Přidat pobočku') : tx('Propojit s')}</P>
            {cands.map(c => (
              <View key={c.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 }} testID="network-candidate">
                <View style={{ flex: 1, minWidth: 0 }}>
                  <P numberOfLines={1}>{place(c)}</P>
                  {c.network ? <P small muted>{tx('Teď v síti {name}', { name: c.network })}</P> : null}
                </View>
                <Button small title={tx('Propojit')} loading={busy === c.id} disabled={!!c.network && inNet}
                  onPress={() => run(c.id, () => gymNetworkLink(gymId, c.id), tx('Pobočky jsou propojené ✓'))} />
              </View>
            ))}
          </>}
          {n.can_edit && cands.length === 0 && !inNet && (
            <HomeRow icon="add-circle" title={tx('Převzít další posilovnu')} sub={tx('Pobočky propojíš, až budou obě ověřené a ty jejich majitel.')}
              onPress={() => router.push('/gym-claim')} />
          )}
          {n.can_edit && inNet && (
            <Button kind={sure ? 'bad' : 'default'} small title={sure ? tx('Opravdu odpojit tuto pobočku?') : tx('Odpojit tuto pobočku ze sítě')}
              loading={busy === 'leave'} style={{ alignSelf: 'flex-start', marginTop: 10 }}
              onPress={() => { if (!sure) { setSure(true); return; } run('leave', () => gymNetworkLeave(gymId), tx('Pobočka je odpojená.')); }} />
          )}
          {msg && <View style={{ marginTop: 8 }}><Flash text={msg.text} kind={msg.bad ? 'bad' : 'ok'} /></View>}
        </View>
      </Card>
    </>
  );
}

/** Statistiky a souhrn: „Tato pobočka · Celá síť (N)“ – jen pro toho, kdo spravuje všechny pobočky sítě */
export function NetworkScope({ gymId, value, onChange }: { gymId: string; value: boolean; onChange: (v: boolean) => void }) {
  const { data: n } = useLoad(() => gymNetwork(gymId).catch((): GymNetwork | null => null), [gymId]);
  if (!n?.id || !n.all_mine) return null;
  return (
    <View testID="network-scope">
      <Chips options={[{ value: 'one', label: tx('Tato pobočka') }, { value: 'all', label: tx('Celá síť ({n})', { n: n.branches.length }) }]}
        value={value ? 'all' : 'one'} onChange={v => onChange(v === 'all')} />
    </View>
  );
}

/** Detail posilovny a členská karta: další pobočky stejné sítě */
export function BranchesRow({ gymId, note }: { gymId: string; note?: string }) {
  const { data } = useLoad(() => gymBranches(gymId).catch(() => []), [gymId]);
  const [open, setOpen] = useState(false);
  if (!data?.length) return null;
  return (
    <HomeRow icon="git-network" testID="gym-branches" expanded={open} onPress={() => setOpen(o => !o)}
      title={data.length === 1 ? tx('Další pobočka: {name}', { name: data[0].name }) : tx('Další pobočky: {n}', { n: data.length })}
      sub={note ?? data.map(b => b.city ?? b.name).join(', ')}>
      {data.map(b => (
        <Pressable key={b.id} onPress={() => router.push({ pathname: '/gym/[id]', params: { id: b.id } })} accessibilityRole="link"
          style={{ paddingVertical: 6 }}>
          <P>{place(b)}</P>
        </Pressable>
      ))}
    </HomeRow>
  );
}

/** Má posilovna další pobočky? (formulář permanentky nabídne „do všech poboček“) */
export function useBranchCount(gymId: string) {
  const { data } = useLoad(() => gymBranches(gymId).catch(() => []), [gymId]);
  return data?.length ?? 0;
}
