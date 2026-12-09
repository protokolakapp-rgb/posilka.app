import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { PersonAvatar } from '@/components/Media';
import { Button, Chips, ErrorBox, Field, Flash, H2, Loading, P, Screen } from '@/components/ui';
import { createGroupChallenge, GC_METRICS, GC_TEMPLATES, gcMetric, type GcMetric } from '@/lib/competitions';
import { useLoad } from '@/lib/data';
import { flashNext } from '@/lib/flash';
import { dayOffset, fmtShort, parseNum } from '@/lib/format';
import { tx } from '@/lib/i18n';
import { myFriends } from '@/lib/social';
import { errorText } from '@/lib/supabase';
import { colors } from '@/theme';

const LENGTHS = [7, 14, 30, 42] as const;

/** Nová výzva mezi přáteli: šablona nebo vlastní, cíl, délka, kdo uvidí, koho pozvat. */
export default function GroupChallengeNew() {
  const { data: friends, error, loading, reload } = useLoad(async () => (await myFriends()).filter(f => f.relation === 'friend'), []);
  const [title, setTitle] = useState('');
  const [metric, setMetric] = useState<GcMetric>('workouts');
  const [target, setTarget] = useState('');
  const [days, setDays] = useState<number>(7);
  const [start, setStart] = useState<'today' | 'monday'>('today');
  const [visibility, setVisibility] = useState<'friends' | 'public'>('friends');
  const [invite, setInvite] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const tons = metric === 'tonnage';
  const dow = new Date().getDay();
  const nextMonday = dayOffset(dow === 1 ? 7 : (8 - dow) % 7 || 7);

  function useTemplate(label: string) {
    const t = GC_TEMPLATES.find(x => x.label === label);
    if (!t) return;
    setTitle(t.title); setMetric(t.metric); setTarget(String(t.metric === 'tonnage' ? t.target / 1000 : t.target)); setDays(t.days);
  }

  async function save() {
    const n = parseNum(target);
    if (!title.trim()) { setErr(tx('Napiš název výzvy.')); return; }
    if (!(n > 0)) { setErr(tons ? tx('Zadej cíl v tunách.') : tx('Zadej cíl (počet).')); return; }
    setBusy(true); setErr(null);
    try {
      const id = await createGroupChallenge({ title: title.trim(), metric, target: tons ? Math.round(n * 1000) : Math.round(n),
        starts: start === 'today' ? dayOffset(0) : nextMonday, days, visibility, invite });
      flashNext(tx('Výzva založená ✓'));
      router.replace({ pathname: '/challenge/[id]', params: { id } });
    } catch (e) { setErr(errorText(e)); setBusy(false); }
  }

  return (
    <Screen edges={['bottom']} footer={<Button kind="primary" block title={tx('Založit výzvu')} onPress={save} loading={busy} />}>
      <Chips label={tx('Šablona')} options={GC_TEMPLATES.map(t => ({ value: t.label, label: t.label }))} value={null} onChange={useTemplate} />
      <Field label={tx('Název')} value={title} onChangeText={setTitle} maxLength={80} placeholder={tx('např. Prosinec bez výmluv')} />
      <Chips label={tx('Co se počítá')} options={GC_METRICS.map(m => ({ value: m.key, label: m.label }))} value={metric} onChange={setMetric} />
      <P small muted style={{ marginTop: -4, marginBottom: 10 }}>{gcMetric(metric).hint}</P>
      <Field label={tons ? tx('Cíl (tuny)') : tx('Cíl (počet)')} value={target} onChangeText={setTarget} keyboardType="decimal-pad" placeholder={tons ? '10' : '12'} />
      <Chips label={tx('Délka')} options={LENGTHS.map(d => ({ value: d, label: d === 7 ? tx('Týden') : d === 14 ? tx('2 týdny') : d === 30 ? tx('30 dní') : tx('6 týdnů') }))} value={days} onChange={setDays} />
      <Chips label={tx('Začátek')} options={[{ value: 'today', label: tx('Dnes') }, { value: 'monday', label: tx('Od pondělí {d}', { d: fmtShort(nextMonday) }) }]} value={start} onChange={setStart} />
      <Chips label={tx('Kdo ji uvidí')} options={[{ value: 'friends', label: tx('Přátelé') }, { value: 'public', label: tx('Všichni') }]} value={visibility} onChange={setVisibility} />
      <P small muted style={{ marginTop: -4 }}>{visibility === 'public' ? tx('Přidat se může kdokoli z komunity.') : tx('Přidat se můžou tvoji přátelé.')}</P>

      <H2>{tx('Pozvat přátele')}</H2>
      {error ? <ErrorBox error={error} onRetry={reload} /> : !friends ? (loading ? <Loading /> : null) : friends.length === 0
        ? <P small muted>{tx('Zatím nemáš přátele – výzvu můžeš založit i sama/sám a pozvat je později.')}</P>
        : friends.map(f => {
          const on = invite.includes(f.id);
          return (
            <Pressable key={f.id} onPress={() => setInvite(p => (on ? p.filter(x => x !== f.id) : [...p, f.id]))}
              accessibilityRole="checkbox" accessibilityState={{ checked: on }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 }}>
              <View style={{ width: 24, height: 24, borderWidth: 1.5, borderColor: on ? colors.accent : colors.lineStrong, borderRadius: 6, backgroundColor: on ? colors.accent : colors.surface, alignItems: 'center', justifyContent: 'center' }}>
                {on && <Text style={{ color: colors.ink, fontSize: 14 }}>✓</Text>}
              </View>
              <PersonAvatar name={f.name} path={f.avatar} size={30} id={f.id} />
              <P>{f.name} · @{f.nick}</P>
            </Pressable>
          );
        })}
      <Flash text={err} kind="bad" />
    </Screen>
  );
}
