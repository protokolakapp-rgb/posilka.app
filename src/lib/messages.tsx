/**
 * Zprávy mezi přáteli (modul Sociální síť). Všechno přes funkce v databázi (20261209130000_messages.sql).
 * Živě: odběr Supabase Realtime na řádky dm_threads (jen id a časy, žádný text) → při změně si obrazovka
 * načte nové zprávy. Když Realtime neběží (slabý signál, web), načítá se znovu každých 20 s a po návratu do aplikace.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { useAuth } from './auth';
import { dayOffset, fmtShort, fmtTime, localDay } from './format';
import { tx } from './i18n';
import { useModules } from './modules';
import type { ReportReason } from './social';
import { supabase } from './supabase';

export type DmThread = {
  id: string; other: string; name: string; nick: string | null; avatar: string | null;
  last_body: string | null; last_mine: boolean; last_removed: boolean; last_at: string; unread: number; can_write: boolean;
};
export type DmReason = 'blocked' | 'away' | 'not_friends';
export type DmInfo = {
  id: string; other: { id: string; name: string; nick: string | null; avatar: string | null };
  can_write: boolean; reason: DmReason | null; other_read_at: string | null;
};
export type DmMessage = {
  id: string; sender_id: string; mine: boolean; body: string | null; created_at: string; deleted: boolean; hidden: boolean;
  /** jen v telefonu: ještě se odesílá */
  pending?: boolean;
};

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data as T;
}

export const dmOpen = (userId: string) => rpc<string>('dm_open', { p_user: userId });
export const dmThreads = () => rpc<DmThread[]>('dm_threads');
export const dmThread = (id: string) => rpc<DmInfo>('dm_thread', { p_thread: id });
export const dmMessages = (id: string, opts: { before?: string; after?: string; limit?: number } = {}) =>
  rpc<DmMessage[]>('dm_messages', { p_thread: id, p_before: opts.before ?? null, p_after: opts.after ?? null, p_limit: opts.limit ?? 40 });
/** clientId = klíč zprávy: druhé odeslání se stejným klíčem (po výpadku signálu) už nic nového neuloží */
export const dmSend = (id: string, body: string, clientId: string) =>
  rpc<string>('dm_send', { p_thread: id, p_body: body, p_client_id: clientId });
export const dmRead = (id: string) => rpc<void>('dm_read', { p_thread: id });
export const dmDelete = (messageId: string) => rpc<void>('dm_delete', { p_id: messageId });
export const dmClear = (id: string) => rpc<void>('dm_clear', { p_thread: id });
export const dmUnread = () => rpc<number>('dm_unread');
export const reportMessage = (messageId: string, reason: ReportReason, note: string) =>
  rpc<void>('report_content', { p_kind: 'message', p_id: messageId, p_reason: reason, p_note: note });
export const modMessageContext = (messageId: string) =>
  rpc<{ sender: string; body: string | null; created_at: string; reported: boolean }[]>('mod_message_context', { p_id: messageId });

export const reasonText = (r: DmReason | null) =>
  r === 'not_friends' ? tx('Psát si můžete, jen když jste přátelé.')
    : r === 'away' ? tx('Tenhle člověk teď komunitu nepoužívá.')
      : r === 'blocked' ? tx('S tímhle člověkem si psát nejde.') : '';

/** Čas zprávy: dnes jen hodiny, včera „Včera 18:05“, jinak datum */
export function msgTime(ts: string) {
  const day = localDay(ts);
  if (day === dayOffset(0)) return fmtTime(ts);
  if (day === dayOffset(-1)) return tx('Včera {time}', { time: fmtTime(ts) });
  return `${fmtShort(day)} ${fmtTime(ts)}`;
}

// ---------- společný stav: nepřečtené + živé změny ----------
type Listener = (threadId: string | '*') => void;
type Ctx = { unread: number; refreshUnread: () => void; subscribe: (l: Listener) => () => void; live: boolean };
const MessagesContext = createContext<Ctx>({ unread: 0, refreshUnread: () => {}, subscribe: () => () => {}, live: false });

export function MessagesProvider({ children }: { children: ReactNode }) {
  const { profile } = useAuth();
  const { on } = useModules();
  const uid = profile?.id;
  const enabled = !!uid && on.social && !!profile?.nick && !!profile?.social_ok_at;
  const [unread, setUnread] = useState(0);
  const [live, setLive] = useState(false);
  const listeners = useRef(new Set<Listener>());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refreshUnread = useCallback(() => {
    if (!enabled) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { dmUnread().then(setUnread, () => {}); }, 250);
  }, [enabled]);
  const emit = useCallback((id: string | '*') => { listeners.current.forEach(l => l(id)); refreshUnread(); }, [refreshUnread]);

  useEffect(() => {
    refreshUnread();
    if (!enabled) return;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    try {
      channel = supabase.channel(`dm-${uid}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'dm_threads' }, payload => {
          const row = (payload.new && 'id' in payload.new ? payload.new : payload.old) as { id?: string } | undefined;
          emit(row?.id ?? '*');
        })
        .subscribe(status => setLive(status === 'SUBSCRIBED'));
    } catch { /* bez Realtime: záloha níž */ }
    const app = AppState.addEventListener('change', s => { if (s === 'active') emit('*'); });
    return () => {
      app.remove();
      setLive(false);
      if (channel) supabase.removeChannel(channel).catch(() => {});
    };
  }, [enabled, uid, emit, refreshUnread]);

  // záloha bez Realtime
  useEffect(() => {
    if (!enabled || live) return;
    const t = setInterval(() => { if (AppState.currentState === 'active') emit('*'); }, 20000);
    return () => clearInterval(t);
  }, [enabled, live, emit]);

  const subscribe = useCallback((l: Listener) => { listeners.current.add(l); return () => { listeners.current.delete(l); }; }, []);
  const value = useMemo(() => ({ unread: enabled ? unread : 0, refreshUnread, subscribe, live }), [enabled, unread, refreshUnread, subscribe, live]);
  return <MessagesContext.Provider value={value}>{children}</MessagesContext.Provider>;
}

export const useMessages = () => useContext(MessagesContext);

/** Volá fn při změně dané konverzace (nebo všech, když threadId chybí) */
export function useDmEvents(threadId: string | null, fn: () => void) {
  const { subscribe } = useMessages();
  const ref = useRef(fn);
  useEffect(() => { ref.current = fn; });
  useEffect(() => subscribe(id => { if (id === '*' || !threadId || id === threadId) ref.current(); }), [subscribe, threadId]);
}
