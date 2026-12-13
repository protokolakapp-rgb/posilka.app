import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Button, Chips, Field, Flash, Kicker, P, Screen } from '@/components/ui';
import { flashNext } from '@/lib/flash';
import { weekdayShort } from '@/lib/format';
import { tx } from '@/lib/i18n';
import { gymDetail, gymsSearch } from '@/lib/gyms';
import { useLoad } from '@/lib/data';
import { useModules } from '@/lib/modules';
import { ACTIVITIES, LEVELS_P, partnerCreate, TIMES, type PartnerActivity, type PartnerLevel, type PartnerTime } from '@/lib/partners';
import { errorText } from '@/lib/supabase';
import { colors, fonts, radius } from '@/theme';

/** Nový inzerát „Hledám parťáka“ ve skupině */
export default function PartnerNew() {
  const { group, gym: gymParam } = useLocalSearchParams<{ group: string; gym?: string }>();
  const { on } = useModules();
  // posilovna: z detailu posilovny, jinak nabídnout moji posilovnu
  const { data: myGyms } = useLoad(() => (on.social ? gymsSearch('') : Promise.resolve([])), [on.social]);
  const { data: fromParam } = useLoad(() => (gymParam ? gymDetail(gymParam) : Promise.resolve(null)), [gymParam]);
  const [gymId, setGymId] = useState<string | null>(gymParam ?? null);
  const gymOptions = [
    ...(fromParam ? [{ value: fromParam.id, label: fromParam.name }] : []),
    ...(myGyms ?? []).filter(g => g.home && g.id !== fromParam?.id).map(g => ({ value: g.id, label: tx('Moje: {name}', { name: g.name }) })),
  ];
  const [act, setAct] = useState<PartnerActivity>('gym');
  const [days, setDays] = useState<number[]>([]);
  const [times, setTimes] = useState<PartnerTime[]>([]);
  const [place, setPlace] = useState('');
  const [level, setLevel] = useState<PartnerLevel>('any');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter(x => x !== v) : [...list, v]);

  async function save() {
    setBusy(true); setErr(null);
    try {
      await partnerCreate({ group, activity: act, days, times, place, level, note, gym: gymId });
      flashNext(tx('Inzerát je venku ✓ Dáme ti vědět, až se někdo ozve.'));
      router.back();
    } catch (e) { setErr(errorText(e)); setBusy(false); }
  }

  const box = (on: boolean) => ({ paddingHorizontal: 12, paddingVertical: 10, borderWidth: 1, borderColor: on ? colors.accent : colors.lineStrong, borderRadius: radius.pill, backgroundColor: on ? colors.accentSoft : colors.surface });
  const boxText = { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.ink };

  return (
    <Screen edges={['bottom']} footer={<Button kind="primary" block title={tx('Zveřejnit ve skupině')} onPress={save} loading={busy} />}>
      <Flash text={err} kind="bad" />
      <Kicker style={{ marginBottom: 6 }}>{tx('Co chceš dělat')}</Kicker>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
        {ACTIVITIES.filter(a => a.key !== 'sparring' || on.sports).map(a => (
          <Pressable key={a.key} onPress={() => setAct(a.key)} accessibilityRole="button" accessibilityState={{ selected: act === a.key }}
            style={[box(act === a.key), { flexDirection: 'row', alignItems: 'center', gap: 6 }]}>
            <Ionicons name={a.icon} size={18} color={colors.ink} />
            <Text style={boxText}>{a.label}</Text>
          </Pressable>
        ))}
      </View>
      <Kicker style={{ marginBottom: 6 }}>{tx('Které dny (nepovinné)')}</Kicker>
      <View style={{ flexDirection: 'row', gap: 6, marginBottom: 14 }}>
        {[1, 2, 3, 4, 5, 6, 7].map(d => (
          <Pressable key={d} onPress={() => setDays(l => toggle(l, d))} accessibilityRole="button" accessibilityState={{ selected: days.includes(d) }}
            style={[box(days.includes(d)), { flex: 1, paddingHorizontal: 0, alignItems: 'center' }]}>
            <Text style={boxText}>{weekdayShort(d)}</Text>
          </Pressable>
        ))}
      </View>
      <Kicker style={{ marginBottom: 6 }}>{tx('Kdy (nepovinné)')}</Kicker>
      <View style={{ flexDirection: 'row', gap: 6, marginBottom: 14 }}>
        {TIMES.map(t => (
          <Pressable key={t.key} onPress={() => setTimes(l => toggle(l, t.key))} accessibilityRole="button" accessibilityState={{ selected: times.includes(t.key) }}
            style={[box(times.includes(t.key)), { flex: 1, alignItems: 'center' }]}>
            <Text style={boxText}>{t.label}</Text>
          </Pressable>
        ))}
      </View>
      {gymOptions.length > 0 && (
        <Chips label={tx('V posilovně (nepovinné)')} options={[{ value: '', label: tx('Bez posilovny') }, ...gymOptions]} value={gymId ?? ''}
          onChange={(v: string) => setGymId(v || null)} />
      )}
      <Field label={tx('Kde – město nebo čtvrť (nepovinné)')} value={place} onChangeText={setPlace} maxLength={60} placeholder={tx('např. Brno-střed')} />
      <P small muted style={{ marginTop: -6, marginBottom: 12 }}>{tx('Žádnou přesnou adresu – jen orientačně.')}</P>
      <Chips label={tx('Úroveň parťáka')} options={LEVELS_P.map(l => ({ value: l.key, label: l.label }))} value={level} onChange={setLevel} />
      <Field label={tx('Poznámka (nepovinné)')} value={note} onChangeText={setNote} multiline maxLength={300}
        placeholder={tx('např. Chodím na nohy a záda, hledám někoho na jištění u benče')} />
      <P small muted>{tx('Inzerát uvidí ti, kdo vidí skupinu. Platí 30 dní, uzavřít ho můžeš kdykoli.')}</P>
    </Screen>
  );
}
