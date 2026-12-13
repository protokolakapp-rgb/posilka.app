import Ionicons from '@expo/vector-icons/Ionicons';
import { sportIcon, sportLine } from '@/components/Sport';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { AvatarSvg } from '@/components/Avatar';
import { BadgeIcon } from '@/components/Badges';
import { IconBtn } from '@/components/Social';
import { TitleTag } from '@/components/Titles';
import { PersonAvatar, PhotoGrid } from '@/components/Media';
import { Button, Card, Chips, Field, Flash, P } from '@/components/ui';
import { achName, isKnown, isSpecial, specialTier, tierStyle } from '@/lib/achievements';
import { stageName } from '@/lib/avatar';
import { useLoad } from '@/lib/data';
import { deletePost, reactPost, REACTIONS, reportContent, saveRecipe, shareSuggestion, type AvatarRef, type Post, type ReactionKey, type RecipeRef, type WorkoutRef } from '@/lib/feed';
import { getLocal, setLocal } from '@/lib/local';
import { dayLabel, fmtNum, fmtTime, localDay } from '@/lib/format';
import { tn, tx, u } from '@/lib/i18n';
import { reportReasons, type ReportReason } from '@/lib/social';
import { errorText } from '@/lib/supabase';
import { card, colors, fonts, radius } from '@/theme';

/** Klíč příspěvku pro seznam: po obnovení feedu se karta překreslí s novými počty */
export const postKey = (p: Post) => `${p.id}:${p.my_reaction}:${JSON.stringify(p.reactions)}:${p.comments}:${p.hidden}`;

export const when = (ts: string) => `${dayLabel(localDay(ts))} ${fmtTime(ts)}`;
export const tons = (kg: number) => (kg >= 1000 ? `${fmtNum(Math.round(kg / 100) / 10)} ${u('t')}` : `${fmtNum(Math.round(kg))} ${u('kg')}`);

/** Shrnutí tréninku v příspěvku (počítá databáze) */
export function WorkoutBox({ w }: { w: Partial<WorkoutRef> }) {
  if (w.kind === 'sport') {
    return (
      <View style={{ ...card, padding: 12, marginTop: 8, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Ionicons name={sportIcon(w.sport)} size={20} color={colors.ink} />
          <Text style={{ fontFamily: fonts.displayBold, fontSize: 20, color: colors.ink, flex: 1 }} numberOfLines={1}>{w.title}</Text>
        </View>
        <P small>{sportLine(w)}</P>
      </View>
    );
  }
  return (
    <View style={{ ...card, padding: 12, marginTop: 8, gap: 2 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Ionicons name="barbell" size={20} color={colors.ink} />
        <Text style={{ fontFamily: fonts.displayBold, fontSize: 20, color: colors.ink, flex: 1 }} numberOfLines={1}>{w.title}</Text>
      </View>
      <P small>
        {[w.exercises != null && tn(w.exercises, '{n} cvik|{n} cviky|{n} cviků'), w.sets ? tn(w.sets, '{n} série|{n} série|{n} sérií') : null,
          w.tonnage ? tons(w.tonnage) : null].filter(Boolean).join(' · ')}
      </P>
      {w.names && w.names.length > 0 ? <P small muted numberOfLines={2}>{w.names.join(', ')}</P> : null}
      {w.records?.map((r, i) => (
        <Text key={i} style={{ fontFamily: fonts.bodySemi, fontSize: 15, color: colors.ink, backgroundColor: colors.accentSoft, alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, overflow: 'hidden', marginTop: 4 }}>
          🏆 {tx('Nový rekord: {name} {kg} kg', { name: r.name, kg: fmtNum(r.weight) })}
        </Text>
      ))}
    </View>
  );
}

/** Recept v příspěvku: kcal a makra na porci, suroviny (ve feedu prvních 5), postup v detailu, „Uložit k sobě“ */
export function RecipeBox({ r, detail, postId, mine }: { r: Partial<RecipeRef>; detail?: boolean; postId?: string; mine?: boolean }) {
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle');
  const [err, setErr] = useState<string | null>(null);
  const items = r.items ?? [];
  const shown = detail ? items : items.slice(0, 5);
  async function save() {
    if (!postId) return;
    setState('busy'); setErr(null);
    try { await saveRecipe(postId); setState('done'); } catch (e) { setErr(errorText(e)); setState('idle'); }
  }
  return (
    <View style={{ ...card, padding: 12, marginTop: 8, gap: 2 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Ionicons name="restaurant" size={20} color={colors.ink} />
        <Text style={{ fontFamily: fonts.displayBold, fontSize: 20, color: colors.ink, flex: 1 }} numberOfLines={2}>{r.title}</Text>
      </View>
      <P small>
        {[(r.servings ?? 1) > 1 ? tn(r.servings ?? 1, '{n} porce|{n} porce|{n} porcí') : null,
          tx('1 porce {kcal} kcal', { kcal: Math.round(r.kcal ?? 0) }),
          r.protein ? `B ${fmtNum(r.protein)}` : null, r.carbs ? `S ${fmtNum(r.carbs)}` : null, r.fat ? `T ${fmtNum(r.fat)}` : null].filter(Boolean).join(' · ')}
      </P>
      {shown.map((i, k) => <P key={k} small muted>• {i.name} {fmtNum(i.grams)} g</P>)}
      {items.length > shown.length && <P small muted>{tn(items.length - shown.length, 'a {n} další surovina|a {n} další suroviny|a {n} dalších surovin')}</P>}
      {detail && r.note ? <P small style={{ marginTop: 6 }}>{r.note}</P> : null}
      {!detail && r.note ? <P small muted>{tx('Postup najdeš v detailu.')}</P> : null}
      {err && <P small style={{ color: colors.bad }}>{err}</P>}
      {postId && !mine && (
        state === 'done'
          ? <P small bold style={{ marginTop: 6 }}>{tx('Uloženo do tvých uložených jídel ✓')}</P>
          : <Button small kind="primary" title={tx('Uložit k sobě')} loading={state === 'busy'} onPress={save} style={{ marginTop: 8, alignSelf: 'flex-start' }} />
      )}
    </View>
  );
}

/** Sdílená postava: velký obrázek + stupeň */
export function AvatarBox({ a }: { a: AvatarRef }) {
  return (
    <View style={{ marginTop: 8, alignItems: 'center', gap: 6 }}>
      <View style={{ borderRadius: radius.md, overflow: 'hidden' }}><AvatarSvg look={a.look} stage={a.stage} form={a.form} size={200} /></View>
      <Text style={{ fontFamily: fonts.bodySemi, fontSize: 13, letterSpacing: 0.9, color: colors.ink, textTransform: 'uppercase' }}>
        {tx('Stupeň {n} · {name}', { n: a.stage, name: stageName(a.stage) })}
      </Text>
    </View>
  );
}

function BadgeBox({ b }: { b: Post['ref'] }) {
  if (!b.key || !isKnown(b.key)) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, ...card, padding: 12, marginTop: 8 }}>
      <BadgeIcon badgeKey={b.key as never} tier={isSpecial(b.key) ? specialTier(b.key) : tierStyle(b.tier ?? 1, b.tiers ?? 1)} size={52} />
      <View style={{ flex: 1 }}>
        <P small muted>{tx('Nový odznak')}</P>
        <Text style={{ fontFamily: fonts.displayBold, fontSize: 20, color: colors.ink }}>{achName(b.key as never)}</Text>
      </View>
    </View>
  );
}

/** Reakce: jedna na člověka, klepnutí na stejnou ji zruší */
function Reactions({ post, onChanged }: { post: Post; onChanged: (p: Post) => void }) {
  async function tap(k: ReactionKey) {
    const next = post.my_reaction === k ? null : k;
    const counts = { ...post.reactions };
    if (post.my_reaction) counts[post.my_reaction] = Math.max(0, (counts[post.my_reaction] ?? 1) - 1);
    if (next) counts[next] = (counts[next] ?? 0) + 1;
    onChanged({ ...post, my_reaction: next, reactions: counts });          // hned, server dopíše
    try { await reactPost(post.id, next); } catch { onChanged(post); }
  }
  return (
    <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
      {REACTIONS.map(r => {
        const n = post.reactions[r.key] ?? 0;
        const mine = post.my_reaction === r.key;
        return (
          <Pressable key={r.key} onPress={() => tap(r.key)} accessibilityRole="button" accessibilityLabel={`${r.label}${n ? ` ${n}` : ''}`}
            accessibilityState={{ selected: mine }}
            style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 10, height: 34, borderRadius: 17, borderWidth: 1,
              borderColor: mine ? colors.accentLine : colors.line, backgroundColor: mine ? colors.accentSoft : colors.surface }, pressed && { opacity: 0.6 }]}>
            <Text style={{ fontSize: 17 }}>{r.emoji}</Text>
            {n > 0 && <Text style={{ fontFamily: fonts.bodySemi, fontSize: 14, color: colors.ink }}>{n}</Text>}
          </Pressable>
        );
      })}
    </View>
  );
}

/** Příspěvek ve feedu / na profilu / v detailu */
export function PostCard({ post: initial, detail, onRemoved }: { post: Post; detail?: boolean; onRemoved?: () => void }) {
  const [post, setPost] = useState(initial);
  const [menu, setMenu] = useState<null | 'menu' | 'report' | 'delete'>(null);
  const [msg, setMsg] = useState<{ text: string; kind?: 'ok' | 'bad' } | null>(null);
  const [busy, setBusy] = useState(false);

  async function remove() {
    setBusy(true);
    try { await deletePost(post.id); onRemoved?.(); } catch (e) { setMsg({ text: errorText(e), kind: 'bad' }); } finally { setBusy(false); }
  }

  return (
    <View style={{ borderBottomWidth: 1, borderColor: colors.line, paddingVertical: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Pressable onPress={() => router.push({ pathname: '/person/[id]', params: { id: post.author_id } })} accessibilityRole="button"
          style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
          <PersonAvatar name={post.name} path={post.avatar} id={post.author_id} />
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={{ fontFamily: fonts.bodySemi, fontSize: 16, color: colors.ink, flexShrink: 1 }} numberOfLines={1}>{post.name}</Text>
              <TitleTag titleKey={post.title} />
            </View>
            <Text style={{ fontFamily: fonts.body, fontSize: 13, color: colors.muted }} numberOfLines={1}>
              @{post.nick} · {when(post.created_at)} · {post.group_name ?? (post.visibility === 'public' ? tx('všichni') : tx('přátelé'))}
            </Text>
          </View>
        </Pressable>
        <IconBtn icon="ellipsis-horizontal" label={tx('Další možnosti')} onPress={() => setMenu(menu ? null : 'menu')} />
      </View>

      {post.hidden && <P small style={{ color: colors.bad, marginTop: 6 }}>{tx('Skryto moderátorem – vidíš ho jen ty.')}</P>}
      {post.body ? <P style={{ marginTop: 8 }} numberOfLines={detail ? undefined : 8}>{post.body}</P> : null}
      <PhotoGrid photos={post.photos ?? []} />
      {post.kind === 'workout' && <WorkoutBox w={post.ref} />}
      {post.kind === 'badge' && <BadgeBox b={post.ref} />}
      {post.kind === 'recipe' && <RecipeBox r={post.ref} detail={detail} postId={post.id} mine={post.mine} />}
      {post.kind === 'avatar' && post.ref.look && <AvatarBox a={post.ref as AvatarRef} />}

      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10, gap: 8, flexWrap: 'wrap' }}>
        <Reactions post={post} onChanged={setPost} />
        {!detail && (
          <Pressable onPress={() => router.push({ pathname: '/post/[id]', params: { id: post.id } })} accessibilityRole="button" hitSlop={6}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Ionicons name="chatbubble-outline" size={18} color={colors.ink} />
            <Text style={{ fontFamily: fonts.bodySemi, fontSize: 14, color: colors.ink }}>
              {post.comments ? tn(post.comments, '{n} komentář|{n} komentáře|{n} komentářů') : tx('Komentovat')}
            </Text>
          </Pressable>
        )}
      </View>

      <Flash text={msg?.text ?? null} kind={msg?.kind} />
      {menu === 'menu' && (
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
          {post.mine
            ? <Button small kind="bad" title={tx('Smazat příspěvek')} onPress={() => setMenu('delete')} />
            : <Button small kind="bad" title={tx('Nahlásit')} onPress={() => setMenu('report')} />}
        </View>
      )}
      {menu === 'delete' && (
        <Card style={{ marginTop: 10 }}>
          <P bold>{tx('Smazat příspěvek i s reakcemi a komentáři?')}</P>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
            <Button small kind="bad" title={tx('Smazat')} loading={busy} onPress={remove} />
            <Button small title={tx('Zrušit')} onPress={() => setMenu(null)} />
          </View>
        </Card>
      )}
      {menu === 'report' && (
        <ReportForm title={tx('Proč příspěvek nahlašuješ?')}
          onSend={async (reason, note) => { await reportContent('post', post.id, reason, note); setMenu(null); setMsg({ text: tx('Díky, nahlášení jsme dostali a podíváme se na to.') }); }} />
      )}
    </View>
  );
}

/** Formulář nahlášení (důvod + poznámka) */
export function ReportForm({ title, onSend }: { title: string; onSend: (reason: ReportReason, note: string) => Promise<void> }) {
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function send() {
    if (!reason) { setErr(tx('Vyber důvod nahlášení.')); return; }
    setBusy(true); setErr(null);
    try { await onSend(reason, note); } catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
  }
  return (
    <Card style={{ marginTop: 10 }}>
      <P bold style={{ marginBottom: 8 }}>{title}</P>
      <Chips options={reportReasons()} value={reason} onChange={setReason} />
      <Field label={tx('Co se stalo (nepovinné)')} value={note} onChangeText={setNote} multiline maxLength={500} />
      <Flash text={err} kind="bad" />
      <Button kind="primary" title={tx('Odeslat nahlášení')} loading={busy} onPress={send} />
    </Card>
  );
}

const SHARE_DISMISSED = 'shareDismissed';

/**
 * Nabídka „Pochlub se přátelům“ po tréninku (poslední 2 dny, ještě nesdílený).
 * Jen nabídne – příspěvek vznikne, až ho člověk v editoru sám zveřejní. ✕ = tenhle trénink už nenabízet.
 */
export function ShareSuggestionCard() {
  const [gone, setGone] = useState<string | null>(null);
  const { data } = useLoad(async () => {
    const [s, dismissed] = await Promise.all([shareSuggestion().catch(() => null), getLocal(SHARE_DISMISSED)]);
    return s && s.workout_id !== dismissed ? s : null;
  }, []);
  if (!data || gone === data.workout_id) return null;
  return (
    <Card panel style={{ marginTop: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Text style={{ fontFamily: fonts.displayBold, fontSize: 22, color: colors.ink, flex: 1 }}>{tx('Pochlub se přátelům')}</Text>
        <IconBtn icon="close" label={tx('Teď ne')} onPress={() => { setGone(data.workout_id); setLocal(SHARE_DISMISSED, data.workout_id); }} />
      </View>
      <P small>{[data.title, data.tonnage ? tons(data.tonnage) : null, data.records.length ? `🏆 ${data.records.map(r => r.name).join(', ')}` : null].filter(Boolean).join(' · ')}</P>
      <Button kind="primary" title={tx('Připravit příspěvek')} style={{ marginTop: 10, alignSelf: 'flex-start' }}
        onPress={() => router.push({ pathname: '/post-new', params: { workout: data.workout_id } })} />
    </Card>
  );
}
