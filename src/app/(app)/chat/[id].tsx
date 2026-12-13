import Ionicons from '@expo/vector-icons/Ionicons';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, AppState, FlatList, KeyboardAvoidingView, Pressable, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ReportForm } from '@/components/Feed';
import { PersonAvatar } from '@/components/Media';
import { Bubble } from '@/components/Messages';
import { IconBtn } from '@/components/Social';
import { Button, ErrorBox, Flash, Loading, P } from '@/components/ui';
import { setActiveThread } from '@/lib/activeChat';
import { flashNext } from '@/lib/flash';
import { dayOffset, fmtDate, localDay } from '@/lib/format';
import { tx } from '@/lib/i18n';
import {
  dmClear, dmDelete, dmMessages, dmRead, dmSend, dmThread, reasonText, reportMessage, useDmEvents, useMessages,
  type DmInfo, type DmMessage,
} from '@/lib/messages';
import { errorText } from '@/lib/supabase';
import { uuid } from '@/lib/uuid';
import { colors, fonts, radius } from '@/theme';

const PAGE = 40;

/** Seřadit od nejnovější (seznam je obrácený – nejnovější dole) a sloučit podle id */
function merge(cur: DmMessage[], incoming: DmMessage[]) {
  const map = new Map(cur.map(m => [m.id, m]));
  for (const m of incoming) map.set(m.id, m);
  return [...map.values()].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
}

function dayText(day: string) {
  if (day === dayOffset(0)) return tx('Dnes');
  if (day === dayOffset(-1)) return tx('Včera');
  return fmtDate(day);
}

/** Konverzace s přítelem: zprávy živě (Realtime), psaní, smazání své zprávy, nahlášení cizí */
export default function Chat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const headerHeight = useHeaderHeight();
  const { refreshUnread } = useMessages();
  const [info, setInfo] = useState<DmInfo | null>(null);
  const [msgs, setMsgs] = useState<DmMessage[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [end, setEnd] = useState(false);
  const [older, setOlder] = useState(false);
  const [text, setText] = useState('');
  const [sel, setSel] = useState<DmMessage | null>(null);
  const [panel, setPanel] = useState<'report' | 'clear' | null>(null);
  const [msg, setMsg] = useState<{ text: string; kind: 'ok' | 'bad' } | null>(null);
  const [busy, setBusy] = useState(false);
  const focused = useRef(false);
  const tmp = useRef(0);
  const unsent = useRef<{ body: string; key: string } | null>(null);
  const first = useRef(true);

  const markRead = useCallback(() => {
    if (focused.current && AppState.currentState === 'active') dmRead(id).then(refreshUnread, () => {});
  }, [id, refreshUnread]);

  const refresh = useCallback(async () => {
    try {
      const [i, latest] = await Promise.all([dmThread(id), dmMessages(id, { limit: PAGE })]);
      setInfo(i);
      setMsgs(cur => merge((cur ?? []).filter(m => !m.pending || !latest.some(l => l.mine && l.body === m.body)), latest));
      if (first.current) { setEnd(latest.length < PAGE); first.current = false; }
      setError(null);
      markRead();
    } catch (e) { setError(e); }
  }, [id, markRead]);

  useFocusEffect(useCallback(() => {
    focused.current = true;
    setActiveThread(id);
    refresh();
    return () => { focused.current = false; setActiveThread(null); };
  }, [id, refresh]));
  useDmEvents(id, refresh);

  async function loadOlder() {
    if (end || older || !msgs?.length) return;
    setOlder(true);
    try {
      const real = msgs.filter(m => !m.pending);
      const next = await dmMessages(id, { before: real[real.length - 1]?.created_at, limit: PAGE });
      setMsgs(cur => merge(cur ?? [], next)); setEnd(next.length < PAGE);
    } catch { /* zkusí se znovu při dalším posunu */ } finally { setOlder(false); }
  }

  async function send() {
    const body = text.trim();
    if (!body) return;
    const temp: DmMessage = { id: `tmp-${++tmp.current}`, sender_id: '', mine: true, body, created_at: new Date().toISOString(),
      deleted: false, hidden: false, pending: true };
    // stejný text po chybě = stejná zpráva: pokud první pokus přece jen došel, neuloží se podruhé
    const key = unsent.current?.body === body ? unsent.current.key : uuid();
    unsent.current = { body, key };
    setText(''); setMsg(null);
    setMsgs(cur => merge(cur ?? [], [temp]));
    try {
      await dmSend(id, body, key);
      unsent.current = null;
      setMsgs(cur => (cur ?? []).filter(m => m.id !== temp.id));
      await refresh();
    } catch (e) {
      setMsgs(cur => (cur ?? []).filter(m => m.id !== temp.id));
      setText(t => t || body);
      setMsg({ text: errorText(e), kind: 'bad' });
    }
  }

  async function act(fn: () => Promise<void>, done: string) {
    setBusy(true);
    try { await fn(); setMsg({ text: done, kind: 'ok' }); setSel(null); setPanel(null); await refresh(); }
    catch (e) { setMsg({ text: errorText(e), kind: 'bad' }); } finally { setBusy(false); }
  }

  const title = info ? info.other.name.toUpperCase() : '';
  const header = (
    <Stack.Screen options={{
      title,
      headerRight: info ? () => (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <IconBtn icon="person" label={tx('Profil')} onPress={() => router.push({ pathname: '/person/[id]', params: { id: info.other.id } })} />
          <IconBtn icon="trash" label={tx('Smazat konverzaci')} onPress={() => { setSel(null); setPanel(p => (p === 'clear' ? null : 'clear')); }} />
        </View>
      ) : undefined,
    }} />
  );

  if (error && !msgs) return <View style={{ flex: 1, padding: 20 }}>{header}<ErrorBox error={error} onRetry={refresh} /></View>;
  if (!msgs || !info) return <View style={{ flex: 1, padding: 20 }}>{header}<Loading /></View>;

  const lastMine = msgs.find(m => m.mine && !m.pending);
  const readId = lastMine && info.other_read_at && Date.parse(info.other_read_at) >= Date.parse(lastMine.created_at) ? lastMine.id : null;

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior="padding" keyboardVerticalOffset={headerHeight}>
      {header}
      {msgs.length === 0 ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 }}>
          <PersonAvatar name={info.other.name} path={info.other.avatar} size={72} id={info.other.id} />
          <P muted style={{ textAlign: 'center' }}>
            {info.can_write ? tx('Napiš {name} první zprávu 👋', { name: info.other.name }) : reasonText(info.reason)}
          </P>
        </View>
      ) : (
        <FlatList
          inverted
          data={msgs}
          keyExtractor={m => m.id}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: 14, paddingVertical: 10 }}
          onEndReached={loadOlder}
          onEndReachedThreshold={0.3}
          ListFooterComponent={older ? <ActivityIndicator color={colors.accent} style={{ margin: 10 }} /> : undefined}
          renderItem={({ item, index }) => {
            const day = localDay(item.created_at);
            const olderMsg = msgs[index + 1];
            const newDay = !olderMsg || localDay(olderMsg.created_at) !== day;
            return (
              <View>
                {newDay && <Text style={{ alignSelf: 'center', fontFamily: fonts.display, fontSize: 13, letterSpacing: 1, color: colors.muted,
                  marginVertical: 10 }}>{dayText(day).toUpperCase()}</Text>}
                <Bubble m={item} selected={sel?.id === item.id} read={item.id === readId}
                  onLongPress={() => { setPanel(null); setMsg(null); setSel(s => (s?.id === item.id ? null : item)); }} />
              </View>
            );
          }}
        />
      )}

      <SafeAreaView edges={['bottom']} style={{ borderTopWidth: 2, borderColor: colors.ink, backgroundColor: colors.bg, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 8 }}>
        <Flash text={msg?.text ?? null} kind={msg?.kind} />
        {panel === 'clear' && (
          <View style={{ marginBottom: 8 }}>
            <P>{tx('Smazat celou konverzaci u tebe? {name} ji uvidí dál.', { name: info.other.name })}</P>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
              <Button kind="bad" title={tx('Smazat konverzaci')} loading={busy}
                onPress={() => act(async () => { await dmClear(id); flashNext(tx('Konverzace smazána.')); router.back(); }, '')} />
              <IconBtn icon="close" label={tx('Zrušit')} onPress={() => setPanel(null)} />
            </View>
          </View>
        )}
        {sel && panel !== 'report' && (
          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8, alignItems: 'center' }}>
            {sel.mine
              ? <Button small kind="bad" title={tx('Smazat zprávu')} loading={busy} onPress={() => act(() => dmDelete(sel.id), tx('Zpráva smazána.'))} />
              : <Button small kind="bad" title={tx('Nahlásit zprávu')} onPress={() => setPanel('report')} />}
            <IconBtn icon="close" label={tx('Zrušit')} onPress={() => setSel(null)} />
          </View>
        )}
        {sel && panel === 'report' && (
          <View style={{ marginBottom: 8 }}>
            <Pressable onPress={() => { setPanel(null); setSel(null); }} accessibilityRole="button" accessibilityLabel={tx('Zrušit')}
              style={{ alignSelf: 'flex-end' }} hitSlop={8}>
              <Ionicons name="close" size={24} color={colors.ink} />
            </Pressable>
            <ReportForm title={tx('Nahlásit zprávu od {name}', { name: info.other.name })}
              onSend={async (reason, note) => {
                await reportMessage(sel.id, reason, note);
                setSel(null); setPanel(null);
                setMsg({ text: tx('Díky, nahlášení jsme dostali. Kdo tě obtěžuje, toho můžeš i zablokovat (Profil).'), kind: 'ok' });
              }} />
          </View>
        )}
        {info.can_write ? (
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
            <TextInput value={text} onChangeText={setText} placeholder={tx('Zpráva…')} placeholderTextColor={colors.muted}
              multiline maxLength={2000} accessibilityLabel={tx('Zpráva')}
              style={{ flex: 1, minHeight: 44, maxHeight: 130, borderWidth: 1, borderColor: colors.lineStrong, borderRadius: radius.sm, backgroundColor: colors.surface,
                paddingHorizontal: 12, paddingVertical: 10, fontFamily: fonts.body, fontSize: 16, color: colors.ink }} />
            <IconBtn icon="send" label={tx('Odeslat')} primary onPress={send} disabled={!text.trim()} />
          </View>
        ) : (
          <View style={{ gap: 8 }}>
            <P muted>{reasonText(info.reason)}</P>
            {info.reason === 'not_friends' && (
              <Button title={tx('Profil')} onPress={() => router.push({ pathname: '/person/[id]', params: { id: info.other.id } })} />
            )}
          </View>
        )}
      </SafeAreaView>
    </KeyboardAvoidingView>
  );
}
