import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { HomeRow } from '@/components/HomeRow';
import { MemberConsent, PersonLine } from '@/components/Members';
import { Button, Card, Chips, Field, Flash, H2, P, Toggle } from '@/components/ui';
import {
  gymMemberNudge, gymMembersAtRisk, gymTrial, gymTrialClaim, gymTrialSet, gymTrialsList,
  type AtRisk, type GymTrial, type TrialRow,
} from '@/lib/clubs';
import { useLoad } from '@/lib/data';
import { fmtNum, fmtShort, localDay } from '@/lib/format';
import { tn, tx } from '@/lib/i18n';
import { errorText } from '@/lib/supabase';
import { card } from '@/theme';

const trialLine = (t: Pick<GymTrial, 'entries' | 'days'>) =>
  tn(t.entries, '{n} vstup zdarma|{n} vstupy zdarma|{n} vstupů zdarma') + ' · ' + tx('platí {n} dní', { n: t.days });
const toMember = (gym: string, user: string) => router.push({ pathname: '/gym-member', params: { gym, user } });
const toMembers = (gym: string) => router.push({ pathname: '/gym-manage/[id]', params: { id: gym, tab: 'clenove' } });

/** Detail posilovny: nováček si vezme zkušební vstup (jen když ho posilovna nabízí a člověk tu ještě nebyl) */
export function TrialGymRow({ gymId }: { gymId: string }) {
  const { data } = useLoad(() => gymTrial(gymId).catch(() => null), [gymId]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!data?.on || data.state !== 'available') return null;
  async function claim() {
    setBusy(true); setErr(null);
    try { await gymTrialClaim(gymId); router.push({ pathname: '/membership/[id]', params: { id: gymId } }); }
    catch (e) { setErr(errorText(e)); setBusy(false); }
  }
  return (
    <HomeRow icon="gift" accent title={tx('Vyzkoušej zdarma')} sub={trialLine(data)} expanded={open} onPress={() => setOpen(o => !o)} testID="trial-row">
      <View style={{ paddingHorizontal: 12, paddingBottom: 12 }}>
        <P small>{tx('Dostaneš členskou kartu do telefonu a zkušební vstup. U vstupu ukážeš kartu na recepci.')}</P>
        {data.note ? <P small bold style={{ marginTop: 6 }}>{data.note}</P> : null}
        <MemberConsent />
        <View testID="trial-claim">
          <Button kind="primary" block title={tx('Chci zkušební vstup')} loading={busy} onPress={claim} style={{ marginTop: 12 }} />
        </View>
        <Flash text={err} kind="bad" />
      </View>
    </HomeRow>
  );
}

const STATUS: Record<TrialRow['status'], () => string> = {
  waiting: () => tx('ještě nepřišel/a'),
  came: () => tx('byl/a tu, permanentku zatím nemá'),
  bought: () => tx('koupil/a permanentku ✓'),
  expired: () => tx('nepřišel/a, vypršelo'),
};

/** Moje posilovna → Členové: nastavení zkušebního vstupu (majitel / správce) a kdo ho využil (celý tým) */
export function TrialCard({ gymId }: { gymId: string }) {
  const { data, reload } = useLoad(async () => {
    const [t, list] = await Promise.all([gymTrial(gymId), gymTrialsList(gymId)]);
    return { t, list };
  }, [gymId]);
  if (!data?.t) return null;
  const canEdit = data.t.can_edit;
  if (!canEdit && !data.list.length) return null;
  return (
    <View testID="trial-card">
      <H2>{tx('Zkušební vstup')}</H2>
      {canEdit && <TrialSettings key={JSON.stringify(data.t)} gymId={gymId} t={data.t} onSaved={reload} />}
      {data.list.map(r => (
        <Pressable key={r.id} testID="trial-person" accessibilityRole="button" accessibilityLabel={r.name} disabled={!r.member}
          onPress={() => toMember(gymId, r.id)} style={({ pressed }) => [{ ...card, padding: 12, marginBottom: 8 }, pressed && { opacity: 0.7 }]}>
          <PersonLine m={r} sub={`${fmtShort(localDay(r.created_at))} · ${STATUS[r.status]()}`} />
        </Pressable>
      ))}
    </View>
  );
}

function TrialSettings({ gymId, t, onSaved }: { gymId: string; t: GymTrial; onSaved: () => void }) {
  const [entries, setEntries] = useState(t.entries);
  const [days, setDays] = useState(t.days);
  const [note, setNote] = useState(t.note ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function save(on: boolean) {
    setBusy(true); setErr(null);
    try { await gymTrialSet(gymId, on, entries, days, note.trim()); onSaved(); } catch (e) { setErr(errorText(e)); setBusy(false); }
  }
  const changed = t.on && (entries !== t.entries || days !== t.days || note.trim() !== (t.note ?? ''));
  return (
    <Card style={{ marginBottom: 10 }}>
      <Toggle label={tx('Nabízet zkušební vstup zdarma')} value={t.on} onChange={save}
        hint={tx('Nováček si ho vezme v detailu posilovny a je hned členem s permanentkou „Zkušební vstup“. Jednou na člověka.')} />
      {t.on && <>
        <Chips<number> label={tx('Počet vstupů')} value={entries} onChange={setEntries} options={[1, 2, 3].map(n => ({ value: n, label: String(n) }))} />
        <Chips<number> label={tx('Platí')} value={days} onChange={setDays} options={[7, 14, 30].map(n => ({ value: n, label: tx('{n} dní', { n }) }))} />
        <Field label={tx('Co vzít s sebou (nepovinné)')} value={note} onChangeText={setNote} maxLength={200} placeholder={tx('např. ručník a přezůvky')} />
        {changed && <Button small kind="primary" title={tx('Uložit')} loading={busy} onPress={() => save(true)} style={{ alignSelf: 'flex-start' }} />}
        {t.stats && t.stats.total > 0 && (
          <P small muted style={{ marginTop: 8 }}>
            {tx('Za 90 dní: {total} zkoušek · přišlo {came} · koupilo permanentku {bought}', { total: t.stats.total, came: t.stats.came, bought: t.stats.bought })}
          </P>
        )}
      </>}
      <Flash text={err} kind="bad" />
    </Card>
  );
}

const riskSub = (r: AtRisk) => [
  tx('chodil/a {n}× týdně', { n: fmtNum(r.per_week) }),
  tn(r.days, 'naposledy před {n} dnem|naposledy před {n} dny|naposledy před {n} dny'),
  r.pass ? tx('má platnou permanentku') : null,
].filter(Boolean).join(' · ');

/** Moje posilovna → Členové: pravidelní členové, kteří přestali chodit; „Chybíš nám“ jedním klepnutím */
export function AtRiskCard({ gymId }: { gymId: string }) {
  const { data, reload } = useLoad(() => gymMembersAtRisk(gymId), [gymId]);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; kind: 'ok' | 'bad' } | null>(null);
  if (!data?.length) return null;
  async function nudge(r: AtRisk) {
    setBusy(r.id); setMsg(null);
    try { await gymMemberNudge(gymId, r.id); setMsg({ text: tx('Odesláno: {name} dostane upozornění „Chybíš nám“.', { name: r.name }), kind: 'ok' }); reload(); }
    catch (e) { setMsg({ text: errorText(e), kind: 'bad' }); } finally { setBusy(null); }
  }
  return (
    <View testID="at-risk">
      <H2>{tx('Přestávají chodit')}</H2>
      <P small muted style={{ marginBottom: 8 }}>{tx('Chodili pravidelně a teď nepřišli 3× déle než obvykle. Ozvi se dřív, než jim skončí permanentka.')}</P>
      {data.map(r => (
        <View key={r.id} testID="at-risk-row" style={{ ...card, padding: 12, marginBottom: 8 }}>
          <Pressable onPress={() => toMember(gymId, r.id)} accessibilityRole="button" accessibilityLabel={r.name}>
            <PersonLine m={r} sub={riskSub(r)} />
          </Pressable>
          {r.can_nudge
            ? <Button small title={tx('Chybíš nám')} loading={busy === r.id} disabled={!!busy} onPress={() => nudge(r)} style={{ alignSelf: 'flex-start', marginTop: 8 }} />
            : r.nudged_at ? <P small muted style={{ marginTop: 6 }}>{tx('Připomínka odešla {d}', { d: fmtShort(localDay(r.nudged_at)) })}</P> : null}
        </View>
      ))}
      <Flash text={msg?.text ?? null} kind={msg?.kind} />
    </View>
  );
}

/** Režim Posilovna → co čeká: lidé po zkoušce bez permanentky a členové, kteří přestávají chodit */
export function TrialRiskWaitingRows({ gymId }: { gymId: string }) {
  const { data } = useLoad(async () => {
    const [list, risk] = await Promise.all([gymTrialsList(gymId).catch((): TrialRow[] => []), gymMembersAtRisk(gymId).catch((): AtRisk[] => [])]);
    return { came: list.filter(r => r.status === 'came'), risk };
  }, [gymId]);
  if (!data) return null;
  return <>
    {data.came.length > 0 && (
      <HomeRow icon="gift" accent testID="gm-trial" title={tn(data.came.length, '{n} člověk byl na zkoušku|{n} lidé byli na zkoušku|{n} lidí bylo na zkoušku')}
        sub={tx('Nabídni permanentku: {names}', { names: data.came.slice(0, 3).map(r => r.name).join(', ') })} onPress={() => toMembers(gymId)} />
    )}
    {data.risk.length > 0 && (
      <HomeRow icon="trending-down" testID="gm-at-risk" title={tn(data.risk.length, '{n} člen přestává chodit|{n} členové přestávají chodit|{n} členů přestává chodit')}
        sub={data.risk.slice(0, 3).map(r => r.name).join(', ')} onPress={() => toMembers(gymId)} />
    )}
  </>;
}
