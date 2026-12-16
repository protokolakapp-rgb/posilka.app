import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { HomeRow } from '@/components/HomeRow';
import { PersonAvatar } from '@/components/Media';
import { Button, Empty, Field, Flash, H2, Loading, P } from '@/components/ui';
import { gymIssueFollow, gymIssuesPublic, gymIssuesStaff, gymIssueUpdate, type GymIssue, type IssueCategory, type IssueStatus } from '@/lib/clubs';
import { useLoad } from '@/lib/data';
import { fmtShort, localDay } from '@/lib/format';
import { tn, tx } from '@/lib/i18n';
import { errorText } from '@/lib/supabase';
import { card, colors, fonts } from '@/theme';

type IconName = keyof typeof Ionicons.glyphMap;
export const ISSUE_CATS: IssueCategory[] = ['equipment', 'locker', 'cleaning', 'climate', 'other'];
export const issueIcon = (c: IssueCategory): IconName =>
  ({ equipment: 'barbell', locker: 'water', cleaning: 'sparkles', climate: 'thermometer', other: 'help-circle' } as const)[c];
export const issueCatLabel = (c: IssueCategory) =>
  c === 'equipment' ? tx('Stroj a vybavení') : c === 'locker' ? tx('Šatna a sprchy') : c === 'cleaning' ? tx('Úklid')
  : c === 'climate' ? tx('Teplota a vzduch') : tx('Jiné');
export const issueStatusLabel = (s: IssueStatus) =>
  s === 'open' ? tx('Nahlášeno') : s === 'progress' ? tx('Řešíme') : s === 'resolved' ? tx('Opraveno ✓') : tx('Uzavřeno');
const manageHref = (id: string) => ({ pathname: '/gym-manage/[id]' as const, params: { id, tab: 'zavady' } });

/** Detail posilovny: „Nahlásit závadu“ (jen lidé z posilovny a tým) s počtem otevřených hlášení */
export function IssueGymRow({ gymId }: { gymId: string }) {
  const { data } = useLoad(() => gymIssuesPublic(gymId).catch(() => null), [gymId]);
  if (!data?.can_report) return null;
  const n = data.open.length;
  return <HomeRow icon="construct" testID="issue-gym-row" title={tx('Nahlásit závadu')}
    sub={n ? tn(n, '{n} otevřené hlášení|{n} otevřená hlášení|{n} otevřených hlášení') : tx('Rozbitý stroj, sprcha, úklid… Posilovna ti dá vědět, až to vyřeší.')}
    onPress={() => router.push({ pathname: '/gym-issue/[id]', params: { id: gymId } })} />;
}

/** Hlášení pro lidi z posilovny: co, druh, stav, kolik lidí se přidalo; „Taky mi to vadí“ */
export function IssueRow({ i, onChanged }: { i: GymIssue; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const open = i.status === 'open' || i.status === 'progress';
  return (
    <View testID="issue-row" style={{ ...card, padding: 12, marginBottom: 8, gap: 4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={issueIcon(i.category)} size={17} color={colors.ink} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontFamily: fonts.displayBold, fontSize: 17, color: colors.ink }}>{i.what}</Text>
          <P small muted>{[issueCatLabel(i.category), fmtShort(localDay(i.created_at)), i.mine ? tx('tvoje hlášení') : null].filter(Boolean).join(' · ')}</P>
        </View>
        <Text style={{ fontFamily: fonts.bodySemi, fontSize: 13, color: i.status === 'resolved' ? colors.accentInk : i.status === 'progress' ? colors.ink : colors.muted }}>
          {issueStatusLabel(i.status)}
        </Text>
      </View>
      {i.staff_note ? <P small>{tx('Posilovna: {note}', { note: i.staff_note })}</P> : null}
      {open && (i.followers > 0 || !i.mine) && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 2 }}>
          <P small muted style={{ flex: 1 }}>{i.followers ? tn(i.followers, 'Vadí to i {n} dalšímu|Vadí to i {n} dalším|Vadí to i {n} dalším') : ' '}</P>
          {!i.mine && (
            <Button small kind={i.following ? 'primary' : 'default'} loading={busy} title={i.following ? tx('Taky mi to vadí ✓') : tx('Taky mi to vadí')}
              onPress={async () => { setBusy(true); setErr(null); try { await gymIssueFollow(i.id); onChanged(); } catch (e) { setErr(errorText(e)); } finally { setBusy(false); } }} />
          )}
        </View>
      )}
      <Flash text={err} kind="bad" />
    </View>
  );
}

/** Moje posilovna → Závady: otevřená a řešená hlášení se jménem, stav + poznámka pro nahlašovatele */
export function IssuesManager({ gymId }: { gymId: string }) {
  const { data, error, reload } = useLoad(() => gymIssuesStaff(gymId), [gymId]);
  if (error) return <Flash text={errorText(error)} kind="bad" />;
  if (!data) return <Loading />;
  const open = data.filter(i => i.status === 'open' || i.status === 'progress');
  const done = data.filter(i => i.status === 'resolved' || i.status === 'rejected');
  return (
    <View testID="issues-manager">
      <H2>{tx('Nahlášené závady')}</H2>
      {!open.length && <Empty>{tx('Nic nečeká. Lidé z posilovny hlásí závady v jejím detailu.')}</Empty>}
      {open.map(i => <StaffIssue key={i.id} i={i} onChanged={reload} />)}
      {done.length > 0 && <>
        <H2>{tx('Vyřízené (30 dní)')}</H2>
        {done.map(i => <StaffIssue key={i.id} i={i} onChanged={reload} />)}
      </>}
    </View>
  );
}

function StaffIssue({ i, onChanged }: { i: GymIssue; onChanged: () => void }) {
  const [note, setNote] = useState(i.staff_note ?? '');
  const [busy, setBusy] = useState<IssueStatus | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const open = i.status === 'open' || i.status === 'progress';
  async function set(st: IssueStatus) {
    setBusy(st); setErr(null);
    try { await gymIssueUpdate(i.id, st, note); onChanged(); } catch (e) { setErr(errorText(e)); } finally { setBusy(null); }
  }
  return (
    <View testID="staff-issue" style={{ ...card, padding: 12, marginBottom: 8, gap: 6, opacity: open ? 1 : 0.7 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Ionicons name={issueIcon(i.category)} size={20} color={colors.ink} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontFamily: fonts.displayBold, fontSize: 17, color: colors.ink }}>{i.what}</Text>
          <P small muted>{[issueCatLabel(i.category), fmtShort(localDay(i.created_at)), issueStatusLabel(i.status),
            i.followers ? tn(i.followers, '+{n} člověk|+{n} lidé|+{n} lidí') : null].filter(Boolean).join(' · ')}</P>
        </View>
      </View>
      {i.note ? <P small>„{i.note}“</P> : null}
      {i.user && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <PersonAvatar name={i.user.name} path={i.user.avatar} id={i.user.id} size={24} />
          <P small muted>{tx('Nahlásil/a {name}', { name: i.user.name })}{i.handled_by ? ` · ${tx('řeší {name}', { name: i.handled_by.name })}` : ''}</P>
        </View>
      )}
      {open ? <>
        <Field label={tx('Poznámka pro nahlašovatele (nepovinné)')} value={note} onChangeText={setNote} maxLength={200}
          placeholder={tx('např. Technik přijde ve čtvrtek')} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {i.status === 'open' && <Button small title={tx('Řešíme')} loading={busy === 'progress'} onPress={() => set('progress')} />}
          <Button small kind="primary" title={tx('Opraveno ✓')} loading={busy === 'resolved'} onPress={() => set('resolved')} />
          <Button small kind="bad" title={tx('Zamítnout')} loading={busy === 'rejected'} onPress={() => set('rejected')} />
        </View>
      </> : i.staff_note ? <P small>{tx('Poznámka: {note}', { note: i.staff_note })}</P> : null}
      <Flash text={err} kind="bad" />
    </View>
  );
}

/** Režim Posilovna: kolik závad čeká */
export function IssuesWaitingRow({ gymId }: { gymId: string }) {
  const { data } = useLoad(() => gymIssuesStaff(gymId).catch(() => null), [gymId]);
  const n = (data ?? []).filter(i => i.status === 'open').length;
  if (!n) return null;
  return <HomeRow icon="construct" accent testID="gm-issues" title={tn(n, '{n} nahlášená závada|{n} nahlášené závady|{n} nahlášených závad')}
    sub={(data ?? []).filter(i => i.status === 'open').slice(0, 3).map(i => i.what).join(', ')} onPress={() => router.push(manageHref(gymId))} />;
}
