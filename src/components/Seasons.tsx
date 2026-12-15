import Ionicons from '@expo/vector-icons/Ionicons';
import { useState, type ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Bar } from '@/components/Gamification';
import { HomeRow } from '@/components/HomeRow';
import { IconBtn } from '@/components/Social';
import { Button, Card, Flash, P } from '@/components/ui';
import { daysLeft, leftText } from '@/lib/challenges';
import { gcMetric, gcProgress } from '@/lib/competitions';
import { useLoad } from '@/lib/data';
import { dayOffset, fmtShort } from '@/lib/format';
import { tn, tx } from '@/lib/i18n';
import { getLocal, setLocal } from '@/lib/local';
import { joinSeason, leaveSeason, listSeasons, type Season } from '@/lib/seasons';
import { errorText } from '@/lib/supabase';
import { colors, fonts } from '@/theme';

type IconName = keyof typeof Ionicons.glyphMap;

/** Karta sezóny: popis, cíle s postupem, přidat se / odejít */
export function SeasonCard({ s, onChanged, onDismiss, bare }: { s: Season; onChanged: () => void; onDismiss?: () => void; bare?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const today = dayOffset(0);
  const upcoming = s.starts_on > today;
  const ended = s.ends_on < today;
  const left = daysLeft(s.ends_on, today);
  async function run(fn: () => Promise<void>) {
    setBusy(true); setErr(null);
    try { await fn(); onChanged(); } catch (e) { setErr(errorText(e)); } finally { setBusy(false); setConfirm(false); }
  }
  return (
    <Wrap bare={bare} panel={!s.joined && !ended}>
      {!bare && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Ionicons name={(s.icon in Ionicons.glyphMap ? s.icon : 'snow') as IconName} size={26} color={colors.ink} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: fonts.bodySemi, fontSize: 11, letterSpacing: 0.9, textTransform: 'uppercase', color: colors.ink }}>
            {tx('Sezóna')} · {fmtShort(s.starts_on)} – {fmtShort(s.ends_on)}
          </Text>
          <Text style={{ fontFamily: fonts.displayBold, fontSize: 22, lineHeight: 26, color: colors.ink }}>{s.title}</Text>
        </View>
        {onDismiss && !s.joined ? <IconBtn icon="close" label={tx('Teď ne')} onPress={onDismiss} /> : null}
      </View>}
      {s.description ? <P small style={{ marginTop: bare ? 0 : 6 }}>{s.description}</P> : null}
      <View style={{ marginTop: 8, gap: 8 }}>
        {s.goals.map((g, i) => {
          const m = gcMetric(g.metric);
          return (
            <View key={i}>
              <P small bold>{m.amount(g.target)}</P>
              {g.value != null && <>
                <View style={{ marginTop: 3 }}><Bar ratio={g.value / g.target} dark={!s.joined} /></View>
                <P small muted>{gcProgress(g.metric, g.value, g.target)}{g.value >= g.target ? ' ✓' : ''}</P>
              </>}
            </View>
          );
        })}
      </View>
      <P small style={{ marginTop: 8 }}>
        {s.completed_at ? tx('Sezóna splněna! 🏆 +150 XP a odznak.')
          : upcoming ? tx('Začíná {d}.', { d: fmtShort(s.starts_on) })
          : ended ? tx('Sezóna skončila.') : leftText(left)}
        {' · '}{tn(s.members, '{n} účastník|{n} účastníci|{n} účastníků')}{s.finished ? ` · ${tn(s.finished, '{n} splnil|{n} splnili|{n} splnilo')}` : ''}
      </P>
      {!s.joined && !ended && !upcoming && s.goals.some(g => g.value != null) && (
        <P small muted style={{ marginTop: 4 }}>{tx('Počítá se od začátku sezóny – co už máš, se ti započítá.')}</P>
      )}
      {!s.joined && !ended && (
        <Button kind="primary" title={tx('Přidat se k sezóně')} loading={busy} onPress={() => run(() => joinSeason(s.id))} style={{ marginTop: 10, alignSelf: 'flex-start' }} />
      )}
      {s.joined && !s.completed_at && !ended && (
        <Pressable onPress={() => (confirm ? run(() => leaveSeason(s.id)) : setConfirm(true))} accessibilityRole="button" style={{ alignSelf: 'flex-start', marginTop: 8 }}>
          <Text style={{ fontFamily: fonts.body, fontSize: 13, color: colors.muted, textDecorationLine: 'underline' }}>
            {confirm ? tx('Opravdu odejít ze sezóny?') : tx('Odejít ze sezóny')}
          </Text>
        </Pressable>
      )}
      <Flash text={err} kind="bad" />
    </Wrap>
  );
}

const Wrap = ({ bare, panel, children }: { bare?: boolean; panel: boolean; children: ReactNode }) =>
  bare ? <View>{children}</View> : <Card panel={panel} style={{ marginBottom: 12 }}>{children}</Card>;

/** Sezóna na Přehledu jako jeden řádek: pozvánka (✕ = tuhle už nenabízet) nebo postup; klepnutím cíle a přidat se */
function SeasonRow({ s, onChanged, onDismiss }: { s: Season; onChanged: () => void; onDismiss: () => void }) {
  const [open, setOpen] = useState(false);
  const left = daysLeft(s.ends_on, dayOffset(0));
  const done = s.goals.filter(g => g.value != null && g.value >= g.target).length;
  const sub = s.completed_at ? tx('Sezóna splněna! 🏆')
    : s.joined ? `${tx('Cíle: {done}/{n}', { done, n: s.goals.length })} · ${leftText(left)}`
    : `${tx('Nová sezóna – přidej se')} · ${leftText(left)}`;
  return (
    <HomeRow icon={(s.icon in Ionicons.glyphMap ? s.icon : 'snow') as IconName} title={s.title} sub={sub} accent={!s.joined}
      expanded={open} onPress={() => setOpen(o => !o)} onDismiss={s.joined ? undefined : onDismiss} testID="season-row">
      <SeasonCard s={s} onChanged={onChanged} bare />
    </HomeRow>
  );
}

const DISMISS_KEY = 'seasonDismissed';

/**
 * Sezóny na Přehledu: běžící sezóna, ke které se člověk nepřidal → pozvánka (✕ = tuhle už nenabízet);
 * když je v ní, karta s postupem.
 */
export function SeasonHomeCards() {
  const [hidden, setHidden] = useState<string[]>([]);
  const { data, reload } = useLoad(async () => {
    const [list, dismissed] = await Promise.all([listSeasons().catch(() => [] as Season[]), getLocal(DISMISS_KEY)]);
    return { list, dismissed: (dismissed ?? '').split(',').filter(Boolean) };
  }, []);
  if (!data) return null;
  const today = dayOffset(0);
  const shown = data.list.filter(s => s.starts_on <= today && s.ends_on >= today
    && (s.joined || (!data.dismissed.includes(s.key) && !hidden.includes(s.key))));
  return <>{shown.map(s => (
    <SeasonRow key={s.id} s={s} onChanged={reload} onDismiss={() => {
      const next = [...data.dismissed, ...hidden, s.key];
      setHidden(next); setLocal(DISMISS_KEY, next.join(','));
    }} />
  ))}</>;
}

/** Sezóny v Komunitě → Výzvy (i nadcházející a nedávno skončené) */
export function SeasonsSection() {
  const { data, reload } = useLoad(() => listSeasons().catch(() => [] as Season[]), []);
  if (!data?.length) return null;
  return <>{data.map(s => <SeasonCard key={s.id} s={s} onChanged={reload} />)}</>;
}
