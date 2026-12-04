import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Platform, Text, View } from 'react-native';
import { Button, Buttons, Card, Flash, P, Row } from '@/components/ui';
import { fmtInt, fmtMinutes, weekSummary } from '@/lib/activity';
import { useLoad } from '@/lib/data';
import { fmtDateTime, fmtShort } from '@/lib/format';
import {
  connectHealth, disconnectHealth, healthState, installHealthConnect, lastSync, openHealthSettings, syncActivity,
} from '@/lib/health';
import { sourceName, type ActivityDay } from '@/lib/health.types';
import { getLocal, setLocal } from '@/lib/local';
import { errorText } from '@/lib/supabase';
import { colors, fonts } from '@/theme';

/**
 * Propojení s hodinkami (Profil a obrazovka Aktivita). Co chybí, panel řekne a tlačítkem vede přímo tam:
 * nainstalovat Health Connect → propojit → synchronizovat.
 */
export function WatchPanel({ clientId, onSynced }: { clientId: string; onSynced?: () => void }) {
  const { data, reload } = useLoad(async () => ({ state: await healthState(), last: await lastSync() }), []);
  const [busy, setBusy] = useState<'connect' | 'sync' | null>(null);
  const [msg, setMsg] = useState<{ text: string; kind: 'ok' | 'bad' } | null>(null);

  async function sync() {
    setBusy('sync'); setMsg(null);
    try {
      const n = await syncActivity(clientId, { force: true });
      setMsg({ text: n === null ? 'Nic k synchronizaci.' : `Synchronizováno ✓ (${n} ${n === 1 ? 'den' : n >= 2 && n <= 4 ? 'dny' : 'dní'})`, kind: 'ok' });
      onSynced?.();
    } catch (e) { setMsg({ text: errorText(e), kind: 'bad' }); }
    finally { setBusy(null); reload(); }
  }

  async function connect() {
    setBusy('connect'); setMsg(null);
    try {
      const st = await connectHealth();
      if (st === 'connected') {
        setBusy('sync');
        const n = await syncActivity(clientId, { force: true, days: 30 });
        setMsg({ text: `Propojeno ✓ Načteno ${n ?? 0} dní.`, kind: 'ok' });
        onSynced?.();
      } else {
        setMsg({ text: 'Posilka zatím nemá povolené čtení. Zkus to znovu a povol aspoň kroky a cvičení.', kind: 'bad' });
      }
    } catch (e) { setMsg({ text: errorText(e), kind: 'bad' }); }
    finally { setBusy(null); reload(); }
  }

  async function disconnect() {
    await disconnectHealth();
    setMsg({ text: 'Hodinky odpojené. Už uložené dny zůstávají; oprávnění odebereš v Health Connect.', kind: 'ok' });
    reload();
  }

  if (!data) return null;
  const st = data.state;
  return <>
    {st === 'unsupported' && <P small muted>{Platform.OS === 'android'
      ? 'Propojení s hodinkami je v této verzi aplikace dočasně vypnuté. Brzy ho vrátíme.'
      : 'Hodinky se propojují v aplikaci Posilka v telefonu s Androidem (přes Health Connect).'}</P>}
    {st === 'unavailable' && <P small>Tenhle telefon Health Connect nepodporuje (potřeba Android 9 nebo novější).</P>}
    {st === 'update_required' && <>
      <P small>Pro propojení hodinek je potřeba aplikace <Text style={{ fontFamily: fonts.bodySemi }}>Health Connect</Text> od Googlu. Nainstaluj ji nebo aktualizuj a vrať se sem.</P>
      <Buttons><Button kind="primary" title="Nainstalovat Health Connect" onPress={installHealthConnect} /></Buttons>
    </>}
    {st === 'not_connected' && <>
      <P small>Posilka přečte z hodinek kroky, tep, spánek a cvičení. Funguje s Garminem, Samsungem, Fitbitem, Xiaomi, Amazfitem, Polarem a dalšími.</P>
      <P small style={{ marginTop: 6 }}>1. V aplikaci hodinek (Garmin Connect, Samsung Health…) zapni sdílení do <Text style={{ fontFamily: fonts.bodySemi }}>Health Connect</Text>.</P>
      <P small>2. Klepni na Propojit a povol, co Posilka smí číst.</P>
      <Buttons><Button kind="primary" title="Propojit hodinky" onPress={connect} loading={busy === 'connect'} /></Buttons>
    </>}
    {st === 'connected' && <>
      <P small bold>Propojeno přes Health Connect ✓</P>
      <P small muted>{data.last ? `Naposledy synchronizováno ${fmtDateTime(data.last)}` : 'Zatím nesynchronizováno'} · synchronizuje se samo při otevření přehledu</P>
      <Buttons>
        <Button kind="primary" title="Synchronizovat" onPress={sync} loading={busy === 'sync'} />
        <Button title="Oprávnění" onPress={openHealthSettings} />
        <Button title="Odpojit" onPress={disconnect} />
      </Buttons>
    </>}
    <Flash text={msg?.text ?? null} kind={msg?.kind} />
  </>;
}

const WATCH_PROMPT = 'watch-prompt-dismissed';

/** Nabídka na přehledu klienta: jen Android s Health Connect, nepropojeno, nezavřeno. */
export function ConnectWatchCard({ clientId, onConnected }: { clientId: string; onConnected: () => void }) {
  const { data } = useLoad(async () => ({ state: await healthState(), dismissed: (await getLocal(WATCH_PROMPT)) === '1' }), []);
  const [hidden, setHidden] = useState(false);
  const [busy, setBusy] = useState(false);
  if (hidden || !data || data.dismissed || data.state !== 'not_connected') return null;

  async function connect() {
    setBusy(true);
    try {
      if ((await connectHealth()) === 'connected') { await syncActivity(clientId, { force: true, days: 30 }); setHidden(true); onConnected(); }
    } catch { /* uživatel zavřel dialog */ }
    finally { setBusy(false); }
  }

  return (
    <Card style={{ marginTop: 12 }}>
      <Row style={{ gap: 10, justifyContent: 'flex-start' }}>
        <Ionicons name="watch" size={24} color={colors.ink} />
        <Text style={{ fontFamily: fonts.display, fontSize: 20, textTransform: 'uppercase', color: colors.ink, flex: 1 }}>Máš chytré hodinky?</Text>
      </Row>
      <P small style={{ marginTop: 4 }}>Propoj je a trenér uvidí tvoje kroky, spánek a cvičení mimo posilovnu.</P>
      <Buttons>
        <Button kind="primary" title="Propojit" onPress={connect} loading={busy} />
        <Button title="Teď ne" onPress={async () => { await setLocal(WATCH_PROMPT, '1'); setHidden(true); }} />
      </Buttons>
    </Card>
  );
}

/** Souhrn z hodinek: dnes / poslední den, průměr za 7 dní */
export function ActivitySummary({ list, onPress }: { list: ActivityDay[]; onPress?: () => void }) {
  if (!list.length) return null;
  const last = list[0];
  const w = weekSummary(list);
  const cell = (value: string, label: string) => (
    <View style={{ flex: 1 }}>
      <Text style={{ fontFamily: fonts.display, fontSize: 26, color: colors.ink }}>{value}</Text>
      <Text style={{ fontFamily: fonts.displaySemi, fontSize: 12, letterSpacing: 1.2, textTransform: 'uppercase', color: colors.muted }}>{label}</Text>
    </View>
  );
  return (
    <Card onPress={onPress}>
      <Row>
        <Text style={{ fontFamily: fonts.displaySemi, fontSize: 13, letterSpacing: 1.5, textTransform: 'uppercase', color: colors.muted }}>
          Z hodinek · {fmtShort(last.date)}
        </Text>
        {onPress && <Ionicons name="chevron-forward" size={18} color={colors.ink} />}
      </Row>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
        {cell(fmtInt(last.steps), 'kroků')}
        {cell(last.sleep_min !== null ? fmtMinutes(last.sleep_min) : '–', 'spánek')}
        {cell(last.resting_hr !== null ? `${last.resting_hr}` : last.avg_hr !== null ? `${last.avg_hr}` : '–', last.resting_hr !== null ? 'klidový tep' : 'průměrný tep')}
      </View>
      <P small muted style={{ marginTop: 6 }}>
        Průměr 7 dní: {fmtInt(w.steps)} kroků · spánek {fmtMinutes(w.sleep)} · cvičení celkem {fmtMinutes(w.exercise)}
      </P>
    </Card>
  );
}

/** Jeden den v seznamu na obrazovce Aktivita */
export function ActivityRow({ d }: { d: ActivityDay }) {
  return (
    <View style={{ borderTopWidth: 1, borderColor: colors.line, paddingVertical: 10 }}>
      <Row>
        <P bold>{fmtShort(d.date)}</P>
        <P small muted>{d.sources.map(sourceName).join(', ')}</P>
      </Row>
      <P small>
        {fmtInt(d.steps)} kroků · spánek {fmtMinutes(d.sleep_min)}
        {d.resting_hr !== null ? ` · klidový tep ${d.resting_hr}` : d.avg_hr !== null ? ` · tep Ø ${d.avg_hr}` : ''}
        {d.active_kcal !== null ? ` · ${fmtInt(d.active_kcal)} kcal aktivně` : ''}
      </P>
      {d.exercises.map((e, i) => (
        <P key={`${e.start}-${i}`} small style={{ marginTop: 2 }}>
          <Ionicons name="fitness" size={13} color={colors.accent} /> {e.title || e.type} · {fmtMinutes(e.minutes)}
        </P>
      ))}
    </View>
  );
}
