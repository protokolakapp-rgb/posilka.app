import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Button } from '@/components/ui';
import { tx } from '@/lib/i18n';
import { dmOpen, msgTime, useMessages, type DmMessage } from '@/lib/messages';
import { errorText } from '@/lib/supabase';
import { colors, fonts } from '@/theme';

/** Oranžové číslo nepřečtených */
export function UnreadDot({ n, small }: { n: number; small?: boolean }) {
  const h = small ? 18 : 22;
  return (
    <View style={{ minWidth: h, height: h, paddingHorizontal: 4, backgroundColor: colors.accent, borderWidth: 2, borderColor: colors.ink,
      alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontFamily: fonts.display, fontSize: small ? 11 : 13, color: colors.ink }}>{n > 99 ? '99+' : n}</Text>
    </View>
  );
}

/** Tlačítko Zprávy (ikona bubliny) s počtem nepřečtených – Komunita */
export function MessagesButton() {
  const { unread } = useMessages();
  const label = unread > 0 ? tx('Zprávy, nepřečtené: {n}', { n: unread }) : tx('Zprávy');
  return (
    <Pressable onPress={() => router.push('/messages')} accessibilityRole="button" accessibilityLabel={label} hitSlop={6}
      style={({ pressed }) => [{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.ink },
        pressed && { backgroundColor: colors.surface2 }]}>
      <Ionicons name="chatbubbles" size={24} color={colors.ink} />
      {unread > 0 && <View style={{ position: 'absolute', top: -9, right: -9 }}><UnreadDot n={unread} small /></View>}
    </Pressable>
  );
}

/** Napsat zprávu (profil přítele) */
export function WriteButton({ userId, onError }: { userId: string; onError: (msg: string) => void }) {
  const [busy, setBusy] = useState(false);
  async function open() {
    setBusy(true);
    try { router.push({ pathname: '/chat/[id]', params: { id: await dmOpen(userId) } }); }
    catch (e) { onError(errorText(e)); } finally { setBusy(false); }
  }
  return <Button kind="primary" title={tx('Napsat zprávu')} loading={busy} onPress={open} />;
}

/** Bublina zprávy: moje vpravo oranžově, druhého vlevo bíle; podržením výběr (smazat / nahlásit) */
export function Bubble({ m, selected, onLongPress, read }: { m: DmMessage; selected: boolean; onLongPress: () => void; read?: boolean }) {
  const removed = m.deleted || m.hidden;
  const text = m.hidden ? tx('Skryto moderátorem') : m.deleted ? tx('Zpráva smazána') : m.body ?? '';
  return (
    <View style={{ alignItems: m.mine ? 'flex-end' : 'flex-start', marginVertical: 3 }}>
      <Pressable onLongPress={removed || m.pending ? undefined : onLongPress} delayLongPress={350}
        accessibilityHint={removed ? undefined : m.mine ? tx('Podržením zprávu smažeš') : tx('Podržením zprávu nahlásíš')}
        style={{ maxWidth: '82%', paddingHorizontal: 12, paddingTop: 8, paddingBottom: 6, borderWidth: 2,
          borderColor: colors.ink,
          backgroundColor: selected ? colors.surface2 : removed ? 'transparent' : m.mine ? colors.accent : colors.inverse,
          opacity: m.pending ? 0.6 : 1 }}>
        <Text style={{ fontFamily: fonts.body, fontSize: 16, lineHeight: 21, color: removed ? colors.muted : colors.ink,
          fontStyle: removed ? 'italic' : 'normal' }}>{text}</Text>
        <Text style={{ fontFamily: fonts.body, fontSize: 11, color: m.mine && !removed ? colors.ink : colors.muted, alignSelf: 'flex-end', marginTop: 2 }}>
          {m.pending ? tx('Odesílám…') : msgTime(m.created_at)}
        </Text>
      </Pressable>
      {read && <Text style={{ fontFamily: fonts.body, fontSize: 12, color: colors.muted, marginTop: 2 }}>{tx('Přečteno')}</Text>}
    </View>
  );
}
