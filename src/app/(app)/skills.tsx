import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { AvatarSvg } from '@/components/Avatar';
import { Button, ErrorBox, Flash, Kicker, Loading, P, Screen } from '@/components/ui';
import { DEFAULT_LOOK, itemName, myWallet, type Body, type Look } from '@/lib/avatar';
import { useLoad } from '@/lib/data';
import { fmtShort, localDay } from '@/lib/format';
import { tn, tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';
import { BRANCHES, branchLevel, ON_BRANCH, mySkills, NODES, skillReset, skillUnlock, type Branch, type Node, type Skills } from '@/lib/skills';
import { errorText } from '@/lib/supabase';
import { titleLabel } from '@/lib/titles';
import { card, colors, fonts, radius } from '@/theme';
import { ModuleOff } from '@/components/ModuleOff';

/** Strom dovedností: 5 větví po 5 políčkách, body za XP, přerozdělení 1× za 30 dní */
export default function SkillsScreen() {
  const { on } = useModules();
  const { data, error, reload } = useLoad(async () => {
    const [s, w] = await Promise.all([mySkills(), myWallet()]);
    return { s, look: { ...DEFAULT_LOOK, ...(w.look ?? {}) } as Look, body: w.body };
  }, []);
  if (!on.gamification) return <ModuleOff text={tx('Strom dovedností patří ke gamifikaci. Zapneš ji v Nastavení → Části aplikace.')} />;
  if (error) return <Screen edges={['bottom']}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!data) return <Screen edges={['bottom']}><Loading /></Screen>;
  return <Tree initial={data.s} look={data.look} body={data.body} />;
}

function Tree({ initial, look, body }: { initial: Skills; look: Look; body?: Body }) {
  const [s, setS] = useState(initial);
  const [sel, setSel] = useState<Node | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; kind: 'ok' | 'bad' } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  async function unlock(n: Node) {
    setBusy(true); setMsg(null);
    try {
      setS(await skillUnlock(n.key));
      setMsg({ text: tx('Odemčeno ✓ {reward}', { reward: rewardName(n) }), kind: 'ok' });
    } catch (e) { setMsg({ text: errorText(e), kind: 'bad' }); } finally { setBusy(false); }
  }
  async function reset() {
    setBusy(true); setMsg(null);
    try { setS(await skillReset()); setSel(null); setConfirmReset(false); setMsg({ text: tx('Body jsou zpátky – rozděl je znovu.'), kind: 'ok' }); }
    catch (e) { setMsg({ text: errorText(e), kind: 'bad' }); } finally { setBusy(false); }
  }

  return (
    <Screen edges={['bottom']}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 6 }}>
        <Text style={{ fontFamily: fonts.display, fontSize: 52, lineHeight: 54, color: s.free ? colors.accent : colors.ink }}>{s.free}</Text>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: fonts.bodySemi, fontSize: 13, letterSpacing: 0.9, color: colors.ink, textTransform: 'uppercase' }}>
            {tn(s.free, 'volný bod|volné body|volných bodů')}
          </Text>
          <P small muted>{tx('Za každých 200 XP 1 bod · další za {n} XP', { n: s.next_in })}</P>
        </View>
      </View>
      <P small muted style={{ marginBottom: 10 }}>{tx('Klepni na políčko a uvidíš odměnu. Odměny jsou vzhled postavy a tituly – žádná výhoda v žebříčku.')}</P>
      <Flash text={msg?.text ?? null} kind={msg?.kind} />

      {BRANCHES.map(b => {
        const lv = branchLevel(s.owned, b.key);
        return (
          <View key={b.key} style={{ marginBottom: 14 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <Ionicons name={b.icon} size={20} color={b.color} />
              <Text style={{ fontFamily: fonts.displayBold, fontSize: 20, color: colors.ink }}>{b.name}</Text>
              <P small muted style={{ flex: 1 }}>{b.about}</P>
              <Text style={{ fontFamily: fonts.displayBold, fontSize: 15, color: colors.ink }}>{lv}/5</Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              {NODES.filter(n => n.branch === b.key).map((n, i) => {
                const own = s.owned.includes(n.key);
                const next = n.tier === lv + 1;
                const picked = sel?.key === n.key;
                return (
                  <View key={n.key} style={{ flexDirection: 'row', alignItems: 'center', flex: i ? 1 : undefined }}>
                    {i > 0 && <View style={{ flex: 1, height: 4, backgroundColor: own ? b.color : colors.line }} />}
                    <Pressable onPress={() => { setSel(picked ? null : n); setMsg(null); }} accessibilityRole="button"
                      accessibilityLabel={`${b.name} ${n.tier}: ${rewardName(n)}${own ? `, ${tx('odemčeno')}` : ''}`} accessibilityState={{ selected: picked }}
                      style={{ width: 46, height: 46, borderRadius: n.tier === 5 ? 4 : 23, borderWidth: picked ? 4 : 2,
                        borderColor: picked ? colors.ink : own ? colors.ink : next ? b.color : colors.line,
                        backgroundColor: own ? b.color : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                      {own ? <Ionicons name={n.reward.kind === 'title' ? 'ribbon' : 'shirt'} size={20} color={ON_BRANCH} />
                        : <Text style={{ fontFamily: fonts.displayBold, fontSize: 18, color: next ? colors.ink : colors.muted }}>{n.cost}</Text>}
                    </Pressable>
                  </View>
                );
              })}
            </View>
            {sel?.branch === b.key && <Detail n={sel} s={s} look={look} body={body} busy={busy} onUnlock={unlock} />}
          </View>
        );
      })}

      <View style={{ borderTopWidth: 1, borderColor: colors.line, paddingTop: 12, marginTop: 6, gap: 6 }}>
        <Kicker>{tx('Přerozdělit body')}</Kicker>
        {s.can_reset ? (
          <>
            <P small muted>{tx('Jednou za 30 dní můžeš všechny body vrátit a rozdělit znovu. Odemčené předměty a tituly ze stromu se sundají.')}</P>
            {s.owned.length > 0 && <Button small kind={confirmReset ? 'bad' : 'default'} title={confirmReset ? tx('Opravdu přerozdělit?') : tx('Přerozdělit')}
              loading={busy && confirmReset} onPress={() => (confirmReset ? reset() : setConfirmReset(true))} style={{ alignSelf: 'flex-start' }} />}
          </>
        ) : (
          <P small muted>{tx('Znovu přerozdělit půjde {d}.', { d: fmtShort(localDay(new Date(new Date(s.reset_at!).getTime() + 30 * 86400000).toISOString())) })}</P>
        )}
      </View>
    </Screen>
  );
}

function rewardName(n: Node) {
  return n.reward.kind === 'title' ? tx('titul „{t}“', { t: titleLabel(n.reward.key) ?? '' }) : itemName(n.reward.key);
}

function Detail({ n, s, look, body, busy, onUnlock }: { n: Node; s: Skills; look: Look; body?: Body; busy: boolean; onUnlock: (n: Node) => void }) {
  const b = BRANCHES.find(x => x.key === n.branch)!;
  const own = s.owned.includes(n.key);
  const lv = branchLevel(s.owned, n.branch as Branch);
  const slot = n.reward.kind === 'item' ? (n.reward.key.split('_')[0] as 'bg' | 'acc' | 'top') : null;
  let state: ReactNode;
  if (own) state = <P small bold>{n.reward.kind === 'title' ? tx('Odemčeno ✓ Titul si nastavíš v Odznaky → Titul u jména.') : tx('Odemčeno ✓ Oblékneš v Moje postava.')}</P>;
  else if (n.tier > lv + 1) state = <P small>{tx('Nejdřív odemkni předchozí políčko.')}</P>;
  else if (n.tier === 5 && !s.gates[n.branch]) state = (
    <P small>{tx('Mistrovské políčko chce i skutečný výkon: {what}.', { what: b.gate })}
      {n.branch === 'dis' ? ` ${tx('Teď: {n}', { n: s.quests_done })}` : ''}</P>
  );
  else if (s.free < n.cost) state = <P small>{tx('Chybí ti {n} – to je asi {xp} XP.', { n: tn(n.cost - s.free, '{n} bod|{n} body|{n} bodů'), xp: (n.cost - s.free - 1) * 200 + s.next_in })}</P>;
  else state = <Button kind="primary" title={tx('Odemknout za {n}', { n: tn(n.cost, '{n} bod|{n} body|{n} bodů') })} loading={busy} onPress={() => onUnlock(n)} />;

  return (
    <View style={{ ...card, padding: 10, marginTop: 8, flexDirection: 'row', gap: 10, alignItems: 'center' }}>
      {slot ? <View style={{ borderRadius: radius.md, overflow: 'hidden' }}><AvatarSvg look={{ ...look, [slot]: n.reward.key }} stage={body?.stage} form={body?.form} size={72} /></View>
        : <View style={{ width: 72, height: 72, borderWidth: 1, borderColor: colors.lineStrong, borderRadius: radius.sm, backgroundColor: b.color, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="ribbon" size={36} color={ON_BRANCH} />
          </View>}
      <View style={{ flex: 1, gap: 6 }}>
        <Text style={{ fontFamily: fonts.bodySemi, fontSize: 13, color: colors.ink, textTransform: 'uppercase' }}>{rewardName(n)}</Text>
        {state}
        {own && slot && <Button small title={tx('Moje postava')} onPress={() => router.push('/avatar')} style={{ alignSelf: 'flex-start' }} />}
      </View>
    </View>
  );
}
