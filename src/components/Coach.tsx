import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { HomeRow } from '@/components/HomeRow';
import { Button, Field, Flash, H2, P } from '@/components/ui';
import {
  myCoachUnseen, trainerAttention, workoutCommentAdd, workoutCommentDelete, workoutComments, workoutCommentsSeen,
  type Attention, type AttentionItem,
} from '@/lib/coach';
import { useLoad } from '@/lib/data';
import { dayLabel, fmtDateTime, fmtNum } from '@/lib/format';
import { tn, tx, u } from '@/lib/i18n';
import { getLocal, setLocal } from '@/lib/local';
import { useModules } from '@/lib/modules';
import { errorText } from '@/lib/supabase';
import { colors, fonts, radius } from '@/theme';

/** jedna věta k důvodu */
export function attentionText(i: AttentionItem) {
  switch (i.kind) {
    case 'reply': return tn(i.n, 'odpověděl/a na komentář|odpověděl/a {n}× na komentář|odpověděl/a {n}× na komentář');
    case 'idle': return i.days == null ? tx('ještě nezapsal/a žádný trénink') : tx('necvičí {n} dní', { n: i.days });
    case 'food': return tx('{n} dny nezapsal/a jídlo', { n: i.days });
    case 'stall': return tx('{ex} {kg} {u} už {w} týdny beze změny', { ex: i.exercise, kg: fmtNum(i.kg), u: u('kg'), w: i.weeks });
    case 'record': return tx('nový rekord: {ex} {kg} {u}', { ex: i.exercise, kg: fmtNum(i.kg), u: u('kg') });
  }
}
const ICON: Record<AttentionItem['kind'], 'chatbubble-ellipses' | 'hourglass' | 'restaurant' | 'trending-up' | 'trophy'> = {
  reply: 'chatbubble-ellipses', idle: 'hourglass', food: 'restaurant', stall: 'trending-up', record: 'trophy',
};
/** podpis důvodů – ✕ schová klienta, dokud se důvody nezmění */
const sig = (a: Attention) => a.items.map(i => JSON.stringify(i)).join('|');
const seenKey = (id: string) => `attn:${id}`;

/** Přehled trenéra: „Kdo potřebuje pozornost“ – jeden řádek na klienta, klepnutí = odpověď nebo detail klienta */
export function AttentionSection() {
  const { on } = useModules();
  const { data } = useLoad(async () => {
    if (!on.trainers) return null;
    const list = await trainerAttention().catch((): Attention[] => []);
    const seen: Record<string, string | null> = {};
    for (const a of list) seen[a.client.id] = await getLocal(seenKey(a.client.id));
    return { list, seen };
  }, [on.trainers]);
  const [gone, setGone] = useState<string[]>([]);
  if (!data) return null;
  const list = data.list.filter(a => data.seen[a.client.id] !== sig(a) && !gone.includes(a.client.id));
  if (!list.length) return null;
  return (
    <View testID="attention">
      <H2>{tx('Kdo potřebuje pozornost')}</H2>
      {list.slice(0, 8).map(a => {
        const first = a.items[0];
        return (
          <HomeRow key={a.client.id} icon={ICON[first.kind]} accent={first.kind === 'reply'} testID="attention-row"
            title={a.client.name} sub={a.items.map(attentionText).join(' · ')}
            onPress={() => first.kind === 'reply'
              ? router.push({ pathname: '/workout/[id]', params: { id: first.workout_id } })
              : router.push({ pathname: '/client/[id]', params: { id: a.client.id } })}
            onDismiss={() => { setGone(g => [...g, a.client.id]); setLocal(seenKey(a.client.id), sig(a)); }} />
        );
      })}
      {list.length > 8 && <P small muted>{tx('a další: {n}', { n: list.length - 8 })}</P>}
    </View>
  );
}

/** Přehled klienta: „Trenér okomentoval trénink“ */
export function CoachUnseenRow() {
  const { on } = useModules();
  const { data } = useLoad(() => (on.trainers ? myCoachUnseen().catch(() => []) : Promise.resolve([])), [on.trainers]);
  const w = data?.[0];
  if (!w) return null;
  return (
    <HomeRow icon="chatbubble-ellipses" accent testID="coach-unseen"
      title={data.length > 1 ? tn(data.length, 'Trenér okomentoval {n} trénink|Trenér okomentoval {n} tréninky|Trenér okomentoval {n} tréninků') : tx('Trenér okomentoval trénink')}
      sub={`${w.title} · ${dayLabel(w.date).toLowerCase()}`}
      onPress={() => router.push({ pathname: '/workout/[id]', params: { id: w.workout_id } })} />
  );
}

/** Odkaz z karty tréninku klienta (trenér) do vlákna */
export function CommentLink({ workoutId }: { workoutId: string }) {
  return (
    <Pressable onPress={() => router.push({ pathname: '/workout/[id]', params: { id: workoutId } })} accessibilityRole="link" testID="comment-link"
      style={{ flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginTop: -6, marginBottom: 14, paddingVertical: 4 }}>
      <Ionicons name="chatbubble-outline" size={16} color={colors.muted} />
      <Text style={{ fontFamily: fonts.bodySemi, color: colors.muted, fontSize: 14 }}>{tx('Komentovat')}</Text>
    </Pressable>
  );
}

/** Detail tréninku: soukromé vlákno trenér ↔ klient (jen když má klient trenéra, nebo už vlákno existuje) */
export function WorkoutComments({ workoutId }: { workoutId: string }) {
  const { on } = useModules();
  const { data, reload } = useLoad(() => (on.trainers ? workoutComments(workoutId).catch(() => null) : Promise.resolve(null)), [workoutId, on.trainers]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const unseen = !!data?.items.some(c => !c.mine && !c.seen);
  useEffect(() => { if (unseen) workoutCommentsSeen(workoutId).catch(() => {}); }, [unseen, workoutId]);
  if (!data || (!data.can && !data.items.length)) return null;
  const send = async () => {
    setBusy(true); setErr(null);
    try { await workoutCommentAdd(workoutId, text); setText(''); reload(); } catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
  };
  return (
    <View testID="workout-comments">
      <H2>{tx('Komentáře')}</H2>
      {data.items.map(c => (
        <View key={c.id} style={{ alignSelf: c.mine ? 'flex-end' : 'flex-start', maxWidth: '86%', marginBottom: 8 }}>
          <View style={{ backgroundColor: c.mine ? colors.accentSoft : colors.surface2, borderRadius: radius.md, paddingVertical: 8, paddingHorizontal: 12 }}>
            <Text selectable style={{ fontFamily: fonts.body, fontSize: 15, color: colors.ink }}>{c.body}</Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2, alignSelf: c.mine ? 'flex-end' : 'flex-start' }}>
            <P small muted>{c.mine ? fmtDateTime(c.created_at) : `${c.author.name} · ${fmtDateTime(c.created_at)}`}</P>
            {c.mine && (
              <Pressable onPress={() => workoutCommentDelete(c.id).then(reload).catch(e => setErr(errorText(e)))} hitSlop={8}
                accessibilityRole="button" accessibilityLabel={tx('Smazat komentář')}>
                <Ionicons name="trash-outline" size={15} color={colors.muted} />
              </Pressable>
            )}
          </View>
        </View>
      ))}
      {!data.items.length && <P small muted>{tx('Soukromé komentáře mezi trenérem a klientem k tomuto tréninku.')}</P>}
      {data.can && (
        <View style={{ marginTop: 6 }}>
          <Field label={data.items.length ? tx('Odpovědět') : tx('Komentář k tréninku')} value={text} onChangeText={setText}
            maxLength={500} multiline placeholder={tx('např. Pěkně! Příště zkus +2,5 kg.')} />
          <View testID="comment-send"><Button kind="primary" small title={tx('Poslat')} loading={busy} disabled={!text.trim()} onPress={send} style={{ alignSelf: 'flex-start' }} /></View>
        </View>
      )}
      {!data.can && <P small muted>{tx('Odpovídat jde jen svému současnému trenérovi.')}</P>}
      {err && <View style={{ marginTop: 8 }}><Flash text={err} kind="bad" /></View>}
    </View>
  );
}
