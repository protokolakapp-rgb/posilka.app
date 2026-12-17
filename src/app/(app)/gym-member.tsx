import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { PassList, PersonLine, VisitList, passSummary } from '@/components/Members';
import { ModuleOff } from '@/components/ModuleOff';
import { useBranchCount } from '@/components/Network';
import { Button, Card, Chips, ErrorBox, Field, Flash, H2, Loading, P, Screen, Toggle } from '@/components/ui';
import { gymCheckin, gymMemberGet, gymMemberRemove, gymPassAdd, gymPassCancel, type PassInput } from '@/lib/clubs';
import { useLoad } from '@/lib/data';
import { dayOffset, fmtDate, isValidDate } from '@/lib/format';
import { tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';
import { errorText } from '@/lib/supabase';
import { MemberRewardsBox } from '@/components/Rewards';

/** Člen posilovny (tým): permanentky (prodat / zrušit), ruční vstup, návštěvy, ukončení členství */
export default function GymMemberScreen() {
  const { gym, user } = useLocalSearchParams<{ gym: string; user: string }>();
  const { on } = useModules();
  const { data: m, error, reload } = useLoad(() => gymMemberGet(gym, user), [gym, user]);
  const [busy, setBusy] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const [msg, setMsg] = useState<{ text: string; kind: 'ok' | 'bad' } | null>(null);
  if (!on.social || !on.clubs) return <ModuleOff text={tx('Účty posiloven teď nejsou zapnuté.')} />;
  if (error) return <Screen edges={['bottom']}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!m) return <Screen edges={['bottom']}><Loading /></Screen>;
  async function run(key: string, fn: () => Promise<unknown>, ok?: string) {
    setBusy(key); setMsg(null);
    try { await fn(); if (ok) setMsg({ text: ok, kind: 'ok' }); reload(); } catch (e) { setMsg({ text: errorText(e), kind: 'bad' }); } finally { setBusy(null); }
  }
  return (
    <Screen edges={['bottom']} onRefresh={reload}>
      <Card><PersonLine m={m} sub={[passSummary(m.passes), m.joined_at ? tx('členem od {d}', { d: fmtDate(m.joined_at.slice(0, 10)) }) : null].filter(Boolean).join(' · ')} /></Card>
      <Button kind="primary" block title={tx('Zapsat vstup')} loading={busy === 'in'} style={{ marginTop: 10 }}
        onPress={() => run('in', async () => {
          const r = await gymCheckin(gym, { user });
          setMsg({ kind: r.result === 'no_pass' ? 'bad' : 'ok',
            text: r.result === 'again' ? tx('Vstup už je zapsaný (před chvílí).') : r.result === 'no_pass' ? tx('Vstup zapsaný – bez platné permanentky.') : tx('Vstup zapsaný ✓') });
        })} />
      <Flash text={msg?.text ?? null} kind={msg?.kind} />
      <MemberRewardsBox key={m.last_visit ?? ''} gymId={gym} userId={user} />

      <H2>{tx('Permanentky')}</H2>
      <PassList passes={m.passes} onCancel={m.can_sell ? p => run(`c${p.id}`, () => gymPassCancel(p.id), tx('Permanentka zrušená.')) : undefined} />
      {m.can_sell && <NewPass gymId={gym} onSave={p => run('pass', () => gymPassAdd(gym, user, p), tx('Permanentka zapsaná. Člen dostal upozornění.'))} busy={busy === 'pass'} />}

      <H2>{tx('Návštěvy')}</H2>
      <VisitList visits={m.visits} />

      {m.can_sell && <Button kind={sure ? 'bad' : 'default'} title={sure ? tx('Opravdu ukončit členství?') : tx('Ukončit členství')} loading={busy === 'rm'}
        style={{ alignSelf: 'flex-start', marginTop: 16 }}
        onPress={() => { if (!sure) { setSure(true); return; } run('rm', async () => { await gymMemberRemove(gym, user); router.back(); }); }} />}
    </Screen>
  );
}

function NewPass({ gymId, onSave, busy }: { gymId: string; onSave: (p: PassInput) => void; busy: boolean }) {
  const branches = useBranchCount(gymId);
  const [network, setNetwork] = useState(false);
  const [kind, setKind] = useState<'entries' | 'time'>('entries');
  const [title, setTitle] = useState(tx('10 vstupů'));
  const [entries, setEntries] = useState('10');
  const [until, setUntil] = useState(dayOffset(30));
  const [note, setNote] = useState('');
  return (
    <View style={{ marginTop: 6 }} testID="new-pass">
      <P bold>{tx('Nová permanentka')}</P>
      <Chips<'entries' | 'time'> value={kind} onChange={k => { setKind(k); setTitle(k === 'entries' ? tx('10 vstupů') : tx('Měsíční')); }}
        options={[{ value: 'entries', label: tx('Vstupová') }, { value: 'time', label: tx('Časová') }]} />
      <Field label={tx('Název')} value={title} onChangeText={setTitle} maxLength={60} />
      {kind === 'entries'
        ? <Field label={tx('Počet vstupů')} value={entries} onChangeText={t => setEntries(t.replace(/[^0-9]/g, ''))} keyboardType="number-pad" maxLength={3} />
        : <>
          <Chips<string> label={tx('Platí do')} value={until} onChange={setUntil}
            options={[30, 90, 180, 365].map(n => ({ value: dayOffset(n), label: tx('{n} dní', { n }) }))} />
          <Field label={tx('Nebo datum (RRRR-MM-DD)')} value={until} onChangeText={setUntil} maxLength={10} />
        </>}
      <Field label={tx('Poznámka (nepovinné)')} value={note} onChangeText={setNote} maxLength={200} placeholder={tx('např. zaplaceno hotově')} />
      {branches > 0 && (
        <Toggle label={tx('Platí ve všech pobočkách')} value={network} onChange={setNetwork}
          hint={tx('Člen s ní může přijít do kterékoli pobočky sítě ({n} další), tam se stane i jejím členem.', { n: branches })} />
      )}
      <Button title={tx('Zapsat permanentku')} loading={busy} style={{ alignSelf: 'flex-start' }}
        disabled={title.trim().length < 2 || (kind === 'entries' ? !Number(entries) : !isValidDate(until))}
        onPress={() => onSave(kind === 'entries' ? { kind, title, entries: Number(entries), note, network: branches > 0 && network }
          : { kind, title, valid_until: until, note, network: branches > 0 && network })} />
    </View>
  );
}
