import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { HomeRow } from '@/components/HomeRow';
import { Button, Card, Chips, Field, Flash, H2, P } from '@/components/ui';
import {
  gymMemberRewards, gymRewardEnd, gymRewardSave, gymRewardsList, gymVoucherUse, myGymRewards, myVouchers,
  type RewardProgram, type Rewards, type Voucher,
} from '@/lib/clubs';
import { useLoad } from '@/lib/data';
import { fmtShort, localDay } from '@/lib/format';
import { tn, tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';
import { errorText } from '@/lib/supabase';
import { card, colors, fonts, radius } from '@/theme';

/** Postup k odměně: pruh s dílky a „ještě N návštěv“ */
function Progress({ p }: { p: RewardProgram }) {
  const left = p.every - p.have;
  return (
    <View testID="reward-progress" style={{ marginBottom: 10 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
        <P bold style={{ flex: 1 }}>{p.title}</P>
        <P small muted>{p.have} / {p.every}</P>
      </View>
      <View style={{ flexDirection: 'row', gap: 3, marginVertical: 4 }}>
        {Array.from({ length: Math.min(p.every, 30) }, (_, i) => (
          <View key={i} style={{ flex: 1, height: 8, borderRadius: 4,
            backgroundColor: i < Math.round(p.have * Math.min(p.every, 30) / p.every) ? colors.accent : colors.surface2 }} />
        ))}
      </View>
      <P small muted>{tn(left, 'Ještě {n} návštěva|Ještě {n} návštěvy|Ještě {n} návštěv')}</P>
    </View>
  );
}

function VoucherLine({ v, onUse, busy }: { v: Voucher; onUse?: () => void; busy?: boolean }) {
  return (
    <View testID="voucher" style={{ ...card, padding: 12, marginBottom: 8, flexDirection: 'row', alignItems: 'center', gap: 10,
      borderColor: colors.accent, borderWidth: 1.5, backgroundColor: colors.accentSoft }}>
      <Ionicons name="gift" size={24} color={colors.accentInk} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ fontFamily: fonts.displayBold, fontSize: 17, color: colors.ink }}>{v.title}</Text>
        <P small muted>{onUse ? tx('Získáno {d}', { d: fmtShort(localDay(v.earned_at)) }) : tx('Ukaž na recepci · získáno {d}', { d: fmtShort(localDay(v.earned_at)) })}</P>
      </View>
      {onUse && <Button small kind="primary" title={tx('Uplatnit')} loading={busy} onPress={onUse} />}
    </View>
  );
}

/** Členská karta: moje poukazy a postup k odměnám (bez odměn nic) */
export function MyRewards({ gymId }: { gymId: string }) {
  const { data } = useLoad(() => myGymRewards(gymId).catch(() => null), [gymId]);
  if (!data || (!data.programs.length && !data.vouchers.length)) return null;
  return (
    <View testID="my-rewards">
      <H2>{tx('Odměny za věrnost')}</H2>
      {data.vouchers.map(v => <VoucherLine key={v.id} v={v} />)}
      {data.programs.length > 0 && (
        <Card>
          {data.programs.map(p => <Progress key={p.id} p={p} />)}
          <P small muted>{tx('Počítá se každý den, kdy ti recepce zapíše vstup.')}</P>
        </Card>
      )}
    </View>
  );
}

/** Recepce a detail člena: poukazy člena s „Uplatnit“ + postup */
export function MemberRewardsBox({ gymId, userId }: { gymId: string; userId: string }) {
  const { data, reload } = useLoad(() => gymMemberRewards(gymId, userId).catch(() => null as Rewards | null), [gymId, userId]);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; kind: 'ok' | 'bad' } | null>(null);
  if (!data || (!data.programs.length && !data.vouchers.length && !msg)) return null;
  async function use(id: string) {
    setBusy(id); setMsg(null);
    try { await gymVoucherUse(id); setMsg({ text: tx('Poukaz uplatněný ✓'), kind: 'ok' }); reload(); }
    catch (e) { setMsg({ text: errorText(e), kind: 'bad' }); } finally { setBusy(null); }
  }
  return (
    <View testID="member-rewards" style={{ marginTop: 10 }}>
      {data.vouchers.map(v => <VoucherLine key={v.id} v={v} busy={busy === v.id} onUse={() => use(v.id)} />)}
      <Flash text={msg?.text ?? null} kind={msg?.kind} />
      {data.programs.map(p => (
        <P key={p.id} small muted>{p.title}: {p.have} / {p.every}</P>
      ))}
    </View>
  );
}

/** Přehled: nevyužitý poukaz → členská karta */
export function VoucherHomeRow() {
  const { on } = useModules();
  const { data } = useLoad(() => (on.clubs && on.social ? myVouchers().catch(() => []) : Promise.resolve([])), [on.clubs, on.social]);
  const v = data?.[0];
  if (!v) return null;
  return <HomeRow icon="gift" accent testID="home-voucher" title={tx('Máš odměnu: {title}', { title: v.title })}
    sub={tx('{gym} · ukaž ji na recepci', { gym: v.gym.name })}
    onPress={() => router.push({ pathname: '/membership/[id]', params: { id: v.gym.id } })} />;
}

const EVERY = [5, 10, 15, 20, 30];

/** Moje posilovna → Členové: věrnostní odměny (vyhlásit, kolik poukazů vzniklo a uplatnilo se, ukončit) */
export function RewardsCard({ gymId }: { gymId: string }) {
  const { data, reload } = useLoad(() => gymRewardsList(gymId), [gymId]);
  const [title, setTitle] = useState('');
  const [every, setEvery] = useState(10);
  const [busy, setBusy] = useState<string | null>(null);
  const [ending, setEnding] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; kind: 'ok' | 'bad' } | null>(null);
  if (!data) return null;
  async function run(key: string, fn: () => Promise<unknown>, ok: string) {
    setBusy(key); setMsg(null);
    try { await fn(); setMsg({ text: ok, kind: 'ok' }); setTitle(''); setEnding(null); reload(); }
    catch (e) { setMsg({ text: errorText(e), kind: 'bad' }); } finally { setBusy(null); }
  }
  return (
    <Card style={{ marginTop: 12 }}>
      <View testID="rewards-card">
        <P bold>{tx('Věrnostní odměny')}</P>
        <P small muted style={{ marginBottom: 8 }}>{tx('Po každých N návštěvách dostane člen poukaz (např. vstup zdarma nebo nápoj). Ukáže ho na recepci a vy ho uplatníte při vstupu.')}</P>
        {data.list.map(r => (
          <View key={r.id} testID="reward-row" style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 }}>
            <Ionicons name="gift-outline" size={20} color={colors.ink} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <P bold>{r.title}</P>
              <P small muted>{tx('každých {n} návštěv · poukazů {e}, uplatněno {u}', { n: r.every, e: r.earned, u: r.used })}</P>
            </View>
            {data.can_edit && (ending === r.id
              ? <Button small kind="bad" title={tx('Ukončit')} loading={busy === r.id}
                  onPress={() => run(r.id, () => gymRewardEnd(r.id), tx('Odměna ukončená. Získané poukazy platí dál.'))} />
              : <Pressable onPress={() => setEnding(r.id)} accessibilityRole="button" accessibilityLabel={tx('Ukončit odměnu {title}', { title: r.title })}
                  hitSlop={6} style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill }}>
                  <Ionicons name="trash-outline" size={19} color={colors.bad} />
                </Pressable>)}
          </View>
        ))}
        {!data.list.length && <P small muted style={{ marginBottom: 6 }}>{tx('Zatím žádná odměna.')}</P>}
        {data.can_edit && data.list.length < 5 && <>
          <Field label={tx('Odměna')} value={title} onChangeText={setTitle} maxLength={60} placeholder={tx('např. Vstup zdarma, protein shake')} />
          <Chips<number> label={tx('Po kolika návštěvách')} value={every} onChange={setEvery} options={EVERY.map(n => ({ value: n, label: String(n) }))} />
          <Button title={tx('Vyhlásit odměnu')} disabled={title.trim().length < 2} loading={busy === 'new'} style={{ alignSelf: 'flex-start' }}
            onPress={() => run('new', () => gymRewardSave(gymId, title, every), tx('Odměna vyhlášená ✓ Návštěvy se počítají od teď.'))} />
        </>}
        <Flash text={msg?.text ?? null} kind={msg?.kind} />
      </View>
    </Card>
  );
}
