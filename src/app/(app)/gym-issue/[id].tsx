import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { IssueRow, ISSUE_CATS, issueCatLabel } from '@/components/Issues';
import { ModuleOff } from '@/components/ModuleOff';
import { Button, Chips, Empty, ErrorBox, Field, Flash, H1, H2, Loading, P, Screen } from '@/components/ui';
import { gymIssueCreate, gymIssuesPublic, type IssueCategory } from '@/lib/clubs';
import { useLoad } from '@/lib/data';
import { gymDetail } from '@/lib/gyms';
import { tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';
import { errorText } from '@/lib/supabase';

/** Nahlásit závadu v posilovně: nejdřív otevřená hlášení (ať se nehlásí dvakrát), pak formulář a moje vyřízená */
export default function GymIssueScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { on } = useModules();
  const { data, error, reload } = useLoad(async () => {
    const [g, s] = await Promise.all([gymDetail(id), gymIssuesPublic(id)]);
    return { g, s };
  }, [id]);
  const [cat, setCat] = useState<IssueCategory>('equipment');
  const [what, setWhat] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; kind: 'ok' | 'bad' } | null>(null);
  if (!on.clubs || !on.social) return <ModuleOff text={tx('Účty posiloven teď nejsou zapnuté.')} />;
  if (error) return <Screen edges={['bottom']}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!data) return <Screen edges={['bottom']}><Loading /></Screen>;
  const { g, s } = data;

  async function send() {
    setBusy(true); setMsg(null);
    try {
      await gymIssueCreate(id, cat, what, note);
      setWhat(''); setNote('');
      setMsg({ text: tx('Nahlášeno ✓ Posilovna ti dá vědět, až to vyřeší.'), kind: 'ok' });
      reload();
    } catch (e) { setMsg({ text: errorText(e), kind: 'bad' }); } finally { setBusy(false); }
  }

  return (
    <Screen edges={['bottom']} onRefresh={reload}>
      <H1>{g.name}</H1>
      {s.open.length > 0 && <>
        <H2>{tx('Už nahlášené')}</H2>
        <P small muted style={{ marginBottom: 6 }}>{tx('Je tu to, co chceš nahlásit? Klepni na „Taky mi to vadí“ a upozornění o opravě dostaneš taky.')}</P>
        {s.open.map(i => <IssueRow key={i.id} i={i} onChanged={reload} />)}
      </>}
      {s.can_report ? <>
        <H2>{tx('Nahlásit závadu')}</H2>
        <Chips<IssueCategory> label={tx('Druh')} value={cat} onChange={setCat} options={ISSUE_CATS.map(c => ({ value: c, label: issueCatLabel(c) }))} />
        <Field label={tx('Co nefunguje')} value={what} onChangeText={setWhat} maxLength={80} placeholder={tx('např. Běžecký pás č. 2 se zastavuje')} />
        <Field label={tx('Podrobnosti (nepovinné)')} value={note} onChangeText={setNote} maxLength={500} multiline placeholder={tx('Kde přesně, od kdy, co se děje')} />
        <P small muted style={{ marginBottom: 8 }}>{tx('Tým posilovny uvidí tvoje jméno, ostatní jen hlášení.')}</P>
        <Flash text={msg?.text ?? null} kind={msg?.kind} />
        <Button kind="primary" block title={tx('Nahlásit')} disabled={what.trim().length < 2} loading={busy} onPress={send} />
      </> : <Empty>{tx('Závadu nahlásí člen posilovny nebo ten, kdo ji má jako svou.')}</Empty>}
      {s.mine.length > 0 && <>
        <H2>{tx('Moje vyřízená hlášení')}</H2>
        {s.mine.map(i => <IssueRow key={i.id} i={i} onChanged={reload} />)}
      </>}
    </Screen>
  );
}
