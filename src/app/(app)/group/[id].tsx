import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Share, Text, View } from 'react-native';
import { RankRows } from '@/components/Competitions';
import { PostCard, postKey, ReportForm } from '@/components/Feed';
import { GroupIconBox, groupMeta, HiddenGroupNote } from '@/components/Groups';
import { GroupPartners } from '@/components/Partners';
import { GroupTeams } from '@/components/Teams';
import { PersonAvatar } from '@/components/Media';
import { IconBtn } from '@/components/Social';
import { Button, Chips, Empty, ErrorBox, Flash, Loading, P, Row, Screen } from '@/components/ui';
import { RANK_CATEGORIES, type RankCategory } from '@/lib/competitions';
import { useLoad } from '@/lib/data';
import { useFlash } from '@/lib/flash';
import {
  answerGroupRequest, cancelGroupRequest, groupFeed, groupGet, groupMembers, groupRanking, groupRequests, inviteText, joinGroup, kickMember,
  leaveGroup, reportGroup, roleName, setGroupRanking, setGroupRole, type Group, type GroupMember,
} from '@/lib/groups';
import { tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';
import { errorText } from '@/lib/supabase';
import { colors, fonts } from '@/theme';

type Tab = 'posts' | 'teams' | 'partners' | 'ranking' | 'members';

/** Skupina: popis, přidat se / pozvat / opustit, příspěvky, žebříček, členové */
export default function GroupScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error, reload } = useLoad(() => groupGet(id), [id]);
  if (error) return <Screen edges={['bottom']}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!data) return <Screen edges={['bottom']}><Loading /></Screen>;
  return <GroupView g={data} reload={reload} />;
}

function GroupView({ g, reload }: { g: Group; reload: () => void }) {
  const { on } = useModules();
  const flash = useFlash();
  const [tab, setTab] = useState<Tab>('posts');
  const [menu, setMenu] = useState<null | 'menu' | 'leave' | 'report'>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; kind: 'ok' | 'bad' } | null>(null);
  const admin = g.role === 'owner' || g.role === 'admin';

  async function run(fn: () => Promise<unknown>, ok?: string) {
    setBusy(true); setMsg(null);
    try { await fn(); if (ok) setMsg({ text: ok, kind: 'ok' }); setMenu(null); reload(); }
    catch (e) { setMsg({ text: errorText(e), kind: 'bad' }); } finally { setBusy(false); }
  }

  const tabs: { value: Tab; label: string }[] = [
    { value: 'posts', label: tx('Příspěvky') },
    { value: 'teams', label: tx('Výzvy') },
    { value: 'partners', label: tx('Parťák') },
    ...(on.gamification ? [{ value: 'ranking' as Tab, label: tx('Žebříček') }] : []),
    { value: 'members', label: tx('Členové') },
  ];

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: g.name.toUpperCase() }} />
      <Flash text={flash.msg?.text ?? null} kind={flash.msg?.kind} />
      {g.hidden && <HiddenGroupNote />}
      <Row style={{ alignItems: 'flex-start', gap: 12 }}>
        <GroupIconBox g={g} size={64} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: fonts.display, fontSize: 26, lineHeight: 28, color: colors.ink, textTransform: 'uppercase' }}>{g.name}</Text>
          <P small muted>{groupMeta(g)}</P>
        </View>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {admin && <IconBtn icon="pencil" label={tx('Upravit skupinu')} onPress={() => router.push({ pathname: '/group-edit', params: { id: g.id } })} />}
          <IconBtn icon="ellipsis-horizontal" label={tx('Další možnosti')} onPress={() => setMenu(m => (m ? null : 'menu'))} />
        </View>
      </Row>
      {g.about ? <P style={{ marginTop: 8 }}>{g.about}</P> : null}
      <Flash text={msg?.text ?? null} kind={msg?.kind} />

      {menu === 'menu' && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
          {g.role && <Button small kind="bad" title={tx('Opustit skupinu')} onPress={() => setMenu('leave')} />}
          {g.role !== 'owner' && <Button small kind="bad" title={tx('Nahlásit skupinu')} onPress={() => setMenu('report')} />}
        </View>
      )}
      {menu === 'leave' && (
        <View style={{ borderWidth: 2, borderColor: colors.ink, padding: 12, marginTop: 10, gap: 8 }}>
          <P>{g.role === 'owner' ? tx('Odejít? Správu převezme nejdéle sloužící správce nebo člen. Když nikdo nezbude, skupina zanikne.') : tx('Opravdu opustit skupinu?')}</P>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button small kind="bad" title={tx('Opustit')} loading={busy} onPress={() => run(async () => { await leaveGroup(g.id); router.back(); })} />
            <IconBtn icon="close" label={tx('Zrušit')} onPress={() => setMenu(null)} />
          </View>
        </View>
      )}
      {menu === 'report' && (
        <ReportForm title={tx('Nahlásit skupinu {name}', { name: g.name })}
          onSend={async (reason, note) => { await reportGroup(g.id, reason, note); setMenu(null); setMsg({ text: tx('Díky, nahlášení jsme dostali.'), kind: 'ok' }); }} />
      )}

      {!g.role && g.requested ? (
        <View style={{ borderWidth: 2, borderColor: colors.ink, padding: 12, marginTop: 12, gap: 8 }}>
          <P>{tx('Tvoje žádost o vstup čeká na schválení správcem skupiny. Příspěvky a členy uvidíš, až tě přijme.')}</P>
          <Button small title={tx('Zrušit žádost')} loading={busy} onPress={() => run(async () => { await cancelGroupRequest(g.id); router.back(); })}
            style={{ alignSelf: 'flex-start' }} />
        </View>
      ) : !g.role ? (
        <View style={{ marginTop: 12, gap: 6 }}>
          <Button kind="primary" title={tx('Přidat se ke skupině')} loading={busy} onPress={() => run(() => joinGroup(g.id), tx('Jsi ve skupině ✓'))} />
          <P small muted>{tx('Ve skupině budeš i v jejím žebříčku – jde to vypnout. Ostatní uvidí tvé jméno a příspěvky, které do skupiny napíšeš.')}</P>
        </View>
      ) : (
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 12, alignItems: 'center' }}>
          <Button title={tx('Pozvat')} onPress={() => Share.share({ message: inviteText(g) }).catch(() => {})} />
          <P small muted style={{ flex: 1 }}>{tx('Kód pozvánky: {code}', { code: g.invite_code ?? '' })}</P>
        </View>
      )}

      {admin && !!g.requests && <Requests g={g} onChanged={reload} />}
      {(g.role || g.kind === 'public') && <>
      <View style={{ height: 14 }} />
      <Chips options={tabs} value={tab} onChange={setTab} />
      {tab === 'posts' && <GroupPosts g={g} />}
      {tab === 'teams' && <GroupTeams g={g} />}
      {tab === 'partners' && <GroupPartners g={g} />}
      {tab === 'ranking' && <GroupRankingView g={g} onChanged={reload} />}
      {tab === 'members' && <Members g={g} />}
      </>}
    </Screen>
  );
}

/** Správce: žádosti o vstup do soukromé skupiny – přijmout ✓ / odmítnout ✕ */
function Requests({ g, onChanged }: { g: Group; onChanged: () => void }) {
  const { data, reload } = useLoad(() => groupRequests(g.id), [g.id, g.requests]);
  const [msg, setMsg] = useState<string | null>(null);
  async function answer(user: string, accept: boolean) {
    setMsg(null);
    try { await answerGroupRequest(g.id, user, accept); reload(); onChanged(); } catch (e) { setMsg(errorText(e)); }
  }
  if (!data?.length) return null;
  return (
    <View style={{ borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.accent, padding: 12, marginTop: 12 }}>
      <Text style={{ fontFamily: fonts.display, fontSize: 18, color: colors.ink, textTransform: 'uppercase', marginBottom: 6 }}>
        {tx('Žádosti o vstup')}
      </Text>
      <Flash text={msg} kind="bad" />
      {data.map(r => (
        <Row key={r.id} style={{ gap: 10, paddingVertical: 6 }}>
          <PersonAvatar name={r.name} path={r.avatar} id={r.id} size={36} />
          <View style={{ flex: 1 }}>
            <P bold numberOfLines={1}>{r.name}</P>
            {r.nick ? <P small>@{r.nick}</P> : null}
          </View>
          <IconBtn icon="checkmark" label={tx('Přijmout {name}', { name: r.name })} primary onPress={() => answer(r.id, true)} />
          <IconBtn icon="close" label={tx('Odmítnout {name}', { name: r.name })} onPress={() => answer(r.id, false)} />
        </Row>
      ))}
    </View>
  );
}

function GroupPosts({ g }: { g: Group }) {
  const { data, error, reload } = useLoad(() => groupFeed(g.id), [g.id]);
  return (
    <View>
      {g.role && <Button kind="primary" small title={tx('+ Příspěvek do skupiny')} onPress={() => router.push({ pathname: '/post-new', params: { group: g.id } })}
        style={{ alignSelf: 'flex-start', marginBottom: 6 }} />}
      {error ? <ErrorBox error={error} onRetry={reload} /> : !data ? <Loading /> : data.length === 0
        ? <Empty>{g.role ? tx('Zatím tu nic není. Napiš první příspěvek – vidí ho jen lidé ze skupiny.') : tx('Zatím tu nic není.')}</Empty>
        : data.map(p => <PostCard key={postKey(p)} post={p} onRemoved={reload} />)}
    </View>
  );
}

function GroupRankingView({ g, onChanged }: { g: Group; onChanged: () => void }) {
  const [period, setPeriod] = useState<'week' | 'month'>('week');
  const [category, setCategory] = useState<RankCategory>('workouts');
  const [err, setErr] = useState<string | null>(null);
  const { data, error, reload } = useLoad(() => groupRanking(g.id, period, category), [g.id, period, category, g.ranking]);
  const cat = RANK_CATEGORIES.find(c => c.value === category)!;
  async function toggle(v: 'yes' | 'no') {
    setErr(null);
    try { await setGroupRanking(g.id, v === 'yes'); onChanged(); } catch (e) { setErr(errorText(e)); }
  }
  return (
    <View>
      {g.role && <>
        <Chips label={tx('Ukázat mě v žebříčku skupiny')} options={[{ value: 'yes' as const, label: tx('Ano') }, { value: 'no' as const, label: tx('Ne') }]}
          value={g.ranking === false ? 'no' : 'yes'} onChange={toggle} />
        <Flash text={err} kind="bad" />
      </>}
      <Chips options={[{ value: 'week' as const, label: tx('Tento týden') }, { value: 'month' as const, label: tx('Tento měsíc') }]} value={period} onChange={setPeriod} />
      <Chips options={RANK_CATEGORIES.map(c => ({ value: c.value, label: c.label }))} value={category} onChange={setCategory} />
      <P small muted style={{ marginTop: -4, marginBottom: 8 }}>{cat.hint}</P>
      {error ? <ErrorBox error={error} onRetry={reload} /> : !data ? <Loading /> : data.length === 0
        ? <Empty>{tx('Zatím tu nikdo není.')}</Empty> : <RankRows rows={data} category={category} />}
    </View>
  );
}

function Members({ g }: { g: Group }) {
  const { data, error, reload } = useLoad(() => groupMembers(g.id), [g.id]);
  const [open, setOpen] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  async function act(fn: () => Promise<void>) {
    setMsg(null);
    try { await fn(); setOpen(null); reload(); } catch (e) { setMsg(errorText(e)); }
  }
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const canManage = (m: GroupMember) => !m.me && (g.role === 'owner' || (g.role === 'admin' && m.role === 'member'));
  return (
    <View>
      <Flash text={msg} kind="bad" />
      {data.map((m, i) => (
        <View key={m.id} style={{ borderTopWidth: i ? 1 : 0, borderColor: colors.lineSoft, paddingVertical: 8 }}>
          <Row style={{ gap: 10 }}>
            <PersonAvatar name={m.name} path={m.avatar} id={m.id} size={40} />
            <View style={{ flex: 1 }}>
              <P bold numberOfLines={1}>{m.name}{m.me ? tx(' (ty)') : ''}</P>
              <P small muted>{[m.nick ? `@${m.nick}` : null, roleName(m.role)].filter(Boolean).join(' · ')}</P>
            </View>
            {canManage(m) && <IconBtn icon="ellipsis-horizontal" label={tx('Správa člena {name}', { name: m.name })} onPress={() => setOpen(o => (o === m.id ? null : m.id))} />}
          </Row>
          {open === m.id && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
              <Button small title={tx('Profil')} onPress={() => router.push({ pathname: '/person/[id]', params: { id: m.id } })} />
              {g.role === 'owner' && (m.role === 'admin'
                ? <Button small title={tx('Odebrat správce')} onPress={() => act(() => setGroupRole(g.id, m.id, 'member'))} />
                : <Button small title={tx('Jmenovat správcem')} onPress={() => act(() => setGroupRole(g.id, m.id, 'admin'))} />)}
              <Button small kind="bad" title={tx('Odebrat ze skupiny')} onPress={() => act(() => kickMember(g.id, m.id))} />
            </View>
          )}
        </View>
      ))}
    </View>
  );
}
