import Ionicons from '@expo/vector-icons/Ionicons';
import { router, type Href } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Bar } from '@/components/Gamification';
import { Button, Field, Flash } from '@/components/ui';
import { myGyms, myMemberships } from '@/lib/clubs';
import { createMeasurement, useLoad, type HomeSummary } from '@/lib/data';
import { dayLabel, dayOffset, fmtNum, parseNum } from '@/lib/format';
import { thousandsL, tn, tnWord, tx, u } from '@/lib/i18n';
import { useMessages } from '@/lib/messages';
import { useModules } from '@/lib/modules';
import { addWater } from '@/lib/nutrition';
import { errorText } from '@/lib/supabase';
import type { Profile } from '@/lib/types';
import { box, colors, fonts, radius } from '@/theme';

type IconName = keyof typeof Ionicons.glyphMap;

/** Voda jedním klepnutím z Přehledu (stejná sklenice jako v Jídle) */
const GLASS_ML = 250;

/** Dlaždice karty Dnes: popisek, velké číslo, případně pruh k cíli a řádek pod tím; vpravo nahoře malé „+“ */
function Tile({ label, value, unit, ratio, sub, onPress, add, addLabel, busy, testID, first, top }: {
  label: string; value: string; unit?: string; ratio?: number | null; sub?: string | null; onPress: () => void;
  add?: () => void; addLabel?: string; busy?: boolean; testID?: string; first?: boolean; top?: boolean;
}) {
  return (
    <View testID={testID} style={{ width: '50%', borderColor: colors.lineSoft, borderLeftWidth: first ? 0 : 1, borderTopWidth: top ? 0 : 1 }}>
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={[label, value, unit, sub].filter(Boolean).join(' ')}
        style={({ pressed }) => [{ padding: 12, paddingRight: add ? 48 : 12, minHeight: 92 }, pressed && { backgroundColor: colors.surface2 }]}>
        <Text numberOfLines={1} style={{ fontFamily: fonts.bodySemi, fontSize: 11, letterSpacing: 0.9, textTransform: 'uppercase', color: colors.muted }}>{label}</Text>
        <Text numberOfLines={1} style={{ fontFamily: fonts.display, fontSize: 30, lineHeight: 34, color: colors.ink, marginTop: 2 }}>
          {value}{unit ? <Text style={{ fontSize: 15 }}> {unit}</Text> : null}
        </Text>
        {ratio != null ? <View style={{ marginTop: 4, marginBottom: 2 }}><Bar ratio={ratio} height={5} /></View> : null}
        {sub ? <Text numberOfLines={1} style={{ fontFamily: fonts.body, fontSize: 12, color: colors.muted, marginTop: 2 }}>{sub}</Text> : null}
      </Pressable>
      {add ? (
        <Pressable onPress={add} disabled={busy} accessibilityRole="button" accessibilityLabel={addLabel} hitSlop={6}
          style={({ pressed }) => [{ position: 'absolute', top: 10, right: 10, width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center',
            backgroundColor: colors.accent, opacity: busy ? 0.5 : 1 }, pressed && { opacity: 0.7 }]}>
          <Ionicons name="add" size={22} color={colors.onAccent} />
        </Pressable>
      ) : null}
    </View>
  );
}

/**
 * Karta „Dnes“ nahoře na Přehledu: tréninky v týdnu, kalorie, voda, váha – všechno, co člověk denně kontroluje.
 * Voda (+250 ml) a vážení se zapíšou rovnou tady, bez přecházení jinam.
 */
export function TodayCard({ s, me, onChanged }: { s: HomeSummary; me: Profile; onChanged: (text: string, kind?: 'ok' | 'bad') => void }) {
  const [busy, setBusy] = useState(false);
  const [weighing, setWeighing] = useState(false);
  const [weight, setWeight] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const today = dayOffset(0);
  const t = s.today ?? { kcal: 0, protein: 0, entries: 0, water: 0 };
  const g = s.goals ?? null;
  const kcalLeft = g?.kcal ? g.kcal - t.kcal : null;

  async function water() {
    setBusy(true);
    try { await addWater(me.id, me.id, today, GLASS_ML); onChanged(tx('Voda +{ml} ml ✓', { ml: GLASS_ML })); }
    catch (e) { onChanged(errorText(e), 'bad'); }
    finally { setBusy(false); }
  }
  function openWeigh() {
    setErr(null);
    setWeight(s.weight ? fmtNum(Number(s.weight.weight)) : '');
    setWeighing(w => !w);
  }
  async function saveWeight() {
    const w = parseNum(weight);
    if (!w || w <= 20 || w >= 400) { setErr(tx('Zadej váhu v kg.')); return; }
    setBusy(true); setErr(null);
    try { await createMeasurement({ client_id: me.id, created_by: me.id, date: today, weight: w }); setWeighing(false); onChanged(tx('Váha uložena.')); }
    catch (e) { setErr(errorText(e)); }
    finally { setBusy(false); }
  }

  return (
    <View style={{ ...box, overflow: 'hidden', marginBottom: 10 }} testID="today">
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        <Tile first top label={tx('Tento týden')} value={String(s.week)} unit={tnWord(s.week, 'trénink|tréninky|tréninků')}
          sub={tx('celkem {n}', { n: s.workouts })} onPress={() => router.push('/workouts')} testID="today-week" />
        <Tile top label={tx('Jídlo')} value={thousandsL(t.kcal)} unit={u('kcal')} ratio={g?.kcal ? t.kcal / g.kcal : null}
          sub={kcalLeft == null ? (t.entries ? tn(t.entries, '{n} položka|{n} položky|{n} položek') : tx('Zatím nic'))
            : kcalLeft >= 0 ? tx('zbývá {n}', { n: thousandsL(kcalLeft) }) : tx('o {n} nad cílem', { n: thousandsL(-kcalLeft) })}
          onPress={() => router.push('/food')} testID="today-food" />
        <Tile first label={tx('Voda')} value={fmtNum(Math.round(t.water / 100) / 10)} unit={u('l')} ratio={g?.water_ml ? t.water / g.water_ml : null}
          sub={g?.water_ml ? tx('z {n}', { n: `${fmtNum(g.water_ml / 1000)} ${u('l')}` }) : null}
          onPress={() => router.push('/food')} add={water} addLabel={tx('Přidat {ml} ml vody', { ml: GLASS_ML })} busy={busy} testID="today-water" />
        <Tile label={tx('Váha')} value={s.weight ? fmtNum(Number(s.weight.weight)) : '–'} unit={s.weight ? u('kg') : undefined}
          sub={s.weight ? (s.weight.date === today ? tx('Dnes') : dayLabel(s.weight.date)) : tx('Zvaž se')}
          onPress={openWeigh} add={openWeigh} addLabel={tx('Zapsat váhu')} testID="today-weight" />
      </View>
      {weighing && (
        <View style={{ borderTopWidth: 1, borderColor: colors.lineSoft, padding: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
            <Field label={tx('Dnešní váha (kg)')} value={weight} onChangeText={setWeight} keyboardType="decimal-pad" autoFocus
              onSubmitEditing={saveWeight} style={{ flex: 1, marginBottom: 0 }} />
            <Button kind="primary" title={tx('Uložit')} loading={busy} onPress={saveWeight} />
          </View>
          <Flash text={err} kind="bad" />
        </View>
      )}
    </View>
  );
}

type Shortcut = { key: string; icon: IconName; label: string; href: Href; badge?: number };

/**
 * „Všechno v Posilce“: rozcestník na Přehledu, aby nic nebylo schované v podmenu.
 * Jen obrazovky, které nejsou ve spodní liště; vypnutý modul svoje dlaždice nemá.
 */
export function Shortcuts() {
  const { on } = useModules();
  const { unread } = useMessages();
  const { data: mine } = useLoad(() => (on.clubs && on.social ? myGyms() : Promise.resolve(null)), [on.clubs, on.social]);
  const { data: cards } = useLoad(() => (on.clubs && on.social ? myMemberships().catch(() => []) : Promise.resolve([])), [on.clubs, on.social]);
  const active = (cards ?? []).filter(c => c.status === 'active');
  const staff = mine?.staff ?? [];
  const competeGym = active[0]?.gym.id ?? staff.find(x => x.verified)?.id ?? null;
  const list: (Shortcut | false)[] = [
    staff.length > 0 && { key: 'mygym', icon: 'business', label: tx('Moje posilovna'),
      href: staff.length === 1 ? { pathname: '/gym-manage/[id]', params: { id: staff[0].id } } : '/settings?part=profil' },
    on.gamification && { key: 'avatar', icon: 'person-circle', label: tx('Postava'), href: '/avatar' },
    on.gamification && { key: 'skills', icon: 'git-network', label: tx('Strom'), href: '/skills' },
    on.gamification && { key: 'badges', icon: 'ribbon', label: tx('Odznaky'), href: '/badges' },
    on.social && { key: 'messages', icon: 'chatbubbles', label: tx('Zprávy'), href: '/messages', badge: unread },
    on.social && { key: 'friends', icon: 'people', label: tx('Přátelé'), href: '/friends' },
    on.social && { key: 'gyms', icon: 'location', label: tx('Posilovny'), href: '/gyms' },
    on.mealplan && { key: 'plan', icon: 'calendar', label: tx('Plán jídel'), href: '/meal-plan' },
    on.mealplan && { key: 'shopping', icon: 'cart', label: tx('Nákup'), href: '/shopping' },
    active.length > 0 && { key: 'card', icon: 'card', label: tx('Karta'),
      href: active.length === 1 ? { pathname: '/membership/[id]', params: { id: active[0].gym.id } } : '/settings?part=profil' },
    on.clubs && on.social && { key: 'classes', icon: 'calendar-number', label: tx('Lekce'), href: '/classes' },
    on.clubs && on.social && !!competeGym && { key: 'compete', icon: 'trophy', label: tx('Výzvy'),
      href: { pathname: '/gym-compete/[id]', params: { id: competeGym } } },
    { key: 'goals', icon: 'flag', label: tx('Cíle jídla'), href: '/nutrition-goals' },
    { key: 'body', icon: 'scale', label: tx('Tělo a cíl'), href: '/body' },
    { key: 'timeline', icon: 'time', label: tx('Časová osa'), href: '/timeline' },
    on.sports && { key: 'timer', icon: 'stopwatch', label: tx('Časovač'), href: '/round-timer' },
    on.sports && { key: 'belts', icon: 'medal', label: tx('Pásky'), href: '/belts' },
    on.shop && { key: 'shop', icon: 'bag-handle', label: tx('Obchod'), href: '/shop' },
  ];
  const items = list.filter((x): x is Shortcut => !!x);
  return (
    <View style={{ ...box, flexDirection: 'row', flexWrap: 'wrap', paddingVertical: 6, marginBottom: 10 }} testID="shortcuts">
      {items.map(it => (
        <Pressable key={it.key} onPress={() => router.push(it.href)} accessibilityRole="button"
          accessibilityLabel={it.badge ? `${it.label}, ${it.badge}` : it.label} testID={`go-${it.key}`}
          style={({ pressed }) => [{ width: '25%', alignItems: 'center', paddingVertical: 8, paddingHorizontal: 2, borderRadius: radius.md }, pressed && { backgroundColor: colors.surface2 }]}>
          <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={it.icon} size={22} color={colors.ink} />
            {it.badge ? <Dot>{it.badge > 9 ? '9+' : String(it.badge)}</Dot> : null}
          </View>
          <Text numberOfLines={1} style={{ fontFamily: fonts.bodySemi, fontSize: 12, color: colors.ink, marginTop: 4 }}>{it.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const Dot = ({ children }: { children: ReactNode }) => (
  <View style={{ position: 'absolute', top: -2, right: -4, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
    <Text style={{ fontFamily: fonts.bodySemi, fontSize: 11, color: colors.onAccent }}>{children}</Text>
  </View>
);
