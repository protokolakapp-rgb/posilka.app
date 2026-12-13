import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { AvatarBox, RecipeBox, WorkoutBox } from '@/components/Feed';
import { PickedThumbs } from '@/components/Media';
import { IconBtn } from '@/components/Social';
import { Button, Chips, ErrorBox, Field, Flash, H2, Loading, P, Screen } from '@/components/ui';
import { achName, isKnown } from '@/lib/achievements';
import { useMe } from '@/lib/auth';
import { getWorkouts, useLoad } from '@/lib/data';
import { myWallet, stageName } from '@/lib/avatar';
import { groupRows } from '@/lib/workouts';
import { createPost, shareSuggestion, workoutDraft, type AvatarRef, type Post, type ShareSuggestion, type WorkoutRef } from '@/lib/feed';
import { flashNext } from '@/lib/flash';
import { groupGet, type Group } from '@/lib/groups';
import { mealPortion, mealTotals, savedMeals, type SavedMeal } from '@/lib/meals';
import { pickPhotos, removeMedia, uploadPhoto, type Picked } from '@/lib/media';
import { fmtShort } from '@/lib/format';
import { tx } from '@/lib/i18n';
import { errorText, supabase } from '@/lib/supabase';
import type { Workout } from '@/lib/types';

type Kind = Post['kind'];

/** Souhrn tréninku pro náhled (konečné číslo spočítá databáze při zveřejnění) */
const basePreview = (w: Workout): WorkoutRef => ({
  date: w.date, title: w.title, exercises: groupRows(w.exercises).length,
  sets: w.exercises.reduce((s, e) => s + (Number(e.sets) || 0), 0),
  tonnage: w.exercises.reduce((s, e) => s + (Number(e.sets) || 0) * (Number(e.reps) || 0) * (Number(e.weight) || 0), 0),
  names: groupRows(w.exercises).map(g => g.name), records: [],
  kind: w.kind ?? 'strength', sport: w.sport ?? null, rpe: w.rpe ?? null, distance: w.distance_km ?? null, duration: w.duration_min ?? null, combat: w.combat ?? null,
});

/**
 * Nový příspěvek: text, volitelně trénink nebo odznak, komu (přátelé / všichni).
 * Z nabídky po tréninku přijde ?workout=id – text je jen návrh, zveřejní ho až tlačítko.
 */
export default function PostNew() {
  const me = useMe();
  const { workout, meal, group, avatar } = useLocalSearchParams<{ workout?: string; meal?: string; group?: string; avatar?: string }>();
  const { data, error, loading, reload } = useLoad(async () => {
    const [workouts, earned, suggestion, meals, grp, wallet] = await Promise.all([
      getWorkouts([me.id]),
      supabase.from('achievements_earned').select('key, tier, earned_at').eq('client_id', me.id).order('earned_at', { ascending: false }).limit(40),
      workout ? shareSuggestion().catch(() => null) : Promise.resolve(null),
      savedMeals().catch(() => [] as SavedMeal[]),
      group ? groupGet(group).catch(() => null) : Promise.resolve(null),
      myWallet().catch(() => null),
    ]);
    const mine = workouts.filter(w => w.created_by === me.id || w.client_id === me.id).slice(0, 6);
    const seen = new Set<string>();
    const badges = ((earned.data ?? []) as { key: string; tier: number }[])
      .filter(b => isKnown(b.key) && !['kudos', 'goal_done', 'challenge'].includes(b.key) && !seen.has(b.key) && seen.add(b.key))
      .slice(0, 8);
    const look = wallet?.look ? { look: wallet.look, stage: wallet.body?.stage ?? 2, form: wallet.body?.form ?? 'normal' as const } : null;
    return { workouts: mine, badges, suggestion, meals, grp, look };
  }, [me.id, workout, group]);

  if (error) return <Screen edges={['bottom']}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!data) return <Screen edges={['bottom']}>{loading ? <Loading /> : null}</Screen>;
  return <Composer workouts={data.workouts} badges={data.badges} initialWorkout={workout} suggestion={data.suggestion}
    meals={data.meals} initialMeal={meal} group={data.grp} look={data.look} startAvatar={!!avatar && !!data.look} />;
}

/** Náhled receptu jako v příspěvku (stejné počty jako spočítá databáze) */
const recipePreview = (m: SavedMeal) => {
  const one = mealPortion(m, 1);
  return { title: m.name, servings: m.servings, note: m.note, items: m.items, kcal: Math.round(one.kcal),
    protein: one.protein ?? 0, carbs: one.carbs ?? 0, fat: one.fat ?? 0, grams: Math.round(mealTotals(m.items).grams / m.servings) };
};

function Composer({ workouts, badges, initialWorkout, suggestion, meals, initialMeal, group, look, startAvatar }: {
  workouts: Workout[]; badges: { key: string; tier: number }[]; initialWorkout?: string; suggestion: ShareSuggestion | null;
  meals: SavedMeal[]; initialMeal?: string; group: Group | null; look: AvatarRef | null; startAvatar: boolean;
}) {
  const me = useMe();
  // rekordy zná databáze (návrh po tréninku); u ostatních tréninků je dopočítá až při zveřejnění
  const preview = (w: Workout) => (suggestion?.workout_id === w.id ? suggestion : basePreview(w));
  const start = initialWorkout ? workouts.find(w => w.id === initialWorkout) : undefined;
  const startMeal = initialMeal ? meals.find(m => m.id === initialMeal) : undefined;
  const [kind, setKind] = useState<Kind>(startAvatar ? 'avatar' : start ? 'workout' : startMeal ? 'recipe' : 'text');
  const [mealId, setMealId] = useState<string | null>(startMeal?.id ?? meals[0]?.id ?? null);
  const sm = meals.find(m => m.id === mealId);
  const [workoutId, setWorkoutId] = useState<string | null>(start?.id ?? workouts[0]?.id ?? null);
  const [badge, setBadge] = useState<string | null>(badges[0]?.key ?? null);
  const [body, setBody] = useState(start ? workoutDraft(preview(start)) : startAvatar && look ? tx('Moje postava vyrostla – stupeň {n} · {name} 💪', { n: look.stage, name: stageName(look.stage) }) : '');
  const [visibility, setVisibility] = useState<Post['visibility']>('friends');
  const [photos, setPhotos] = useState<Picked[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const w = workouts.find(x => x.id === workoutId);

  async function addPhotos(camera: boolean) {
    setErr(null);
    try {
      const got = await pickPhotos({ camera, limit: 4 - photos.length });
      if (got) setPhotos(old => [...old, ...got].slice(0, 4));
    } catch (e) { setErr(errorText(e)); }
  }

  async function publish() {
    setBusy(true); setErr(null);
    const uploaded: string[] = [];
    try {
      for (const p of photos) uploaded.push(await uploadPhoto(me.id, 'posts', p));
      await createPost({ kind, body, workoutId: kind === 'workout' ? workoutId : null, badge: kind === 'badge' ? badge : null,
        mealId: kind === 'recipe' ? mealId : null, groupId: group?.id ?? null, visibility, photos: uploaded });
      flashNext(tx('Zveřejněno ✓'));
      router.back();
    } catch (e) {
      await removeMedia(uploaded).catch(() => {});      // nepovedlo se → nenechat v úložišti sirotky
      setErr(errorText(e)); setBusy(false);
    }
  }

  const kinds: { value: Kind; label: string }[] = [
    { value: 'text', label: tx('Jen text') },
    ...(workouts.length ? [{ value: 'workout' as Kind, label: tx('Trénink') }] : []),
    ...(badges.length ? [{ value: 'badge' as Kind, label: tx('Odznak') }] : []),
    ...(meals.length ? [{ value: 'recipe' as Kind, label: tx('Recept') }] : []),
    ...(look ? [{ value: 'avatar' as Kind, label: tx('Postava') }] : []),
  ];

  return (
    <Screen edges={['bottom']} footer={
      <Button kind="primary" block title={tx('Zveřejnit')} onPress={publish} loading={busy}
        disabled={(kind === 'text' && !body.trim() && photos.length === 0) || (kind === 'workout' && !workoutId) || (kind === 'badge' && !badge) || (kind === 'recipe' && !mealId)} />
    }>
      <Flash text={err} kind="bad" />
      <Field label={tx('Co chceš sdílet?')} value={body} onChangeText={setBody} multiline maxLength={1000}
        placeholder={tx('např. Dnes poprvé 100 kg na dřep!')} />
      <PickedThumbs items={photos} onRemove={i => setPhotos(old => old.filter((_, k) => k !== i))} />
      {photos.length < 4 && (
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', marginBottom: 14 }}>
          <IconBtn icon="camera" label={tx('Vyfotit')} onPress={() => addPhotos(true)} />
          <IconBtn icon="images" label={tx('Přidat fotky z galerie')} onPress={() => addPhotos(false)} />
          <P small muted>{photos.length ? tx('Fotky: {n} ze 4', { n: photos.length }) : tx('Fotky (nejvýš 4)')}</P>
        </View>
      )}
      {kinds.length > 1 && <Chips label={tx('Příloha')} options={kinds} value={kind} onChange={setKind} />}
      {kind === 'workout' && <>
        <Chips options={workouts.map(x => ({ value: x.id, label: `${fmtShort(x.date)} · ${x.title}` }))} value={workoutId} onChange={id => {
          setWorkoutId(id);
          const nw = workouts.find(x => x.id === id);
          if (nw && (!body.trim() || workouts.some(o => workoutDraft(preview(o)) === body))) setBody(workoutDraft(preview(nw)));
        }} />
        {w && <WorkoutBox w={preview(w)} />}
        <P small muted style={{ marginTop: 6 }}>{tx('Čísla a rekordy spočítá Posilka z tvého zápisu.')}</P>
      </>}
      {kind === 'avatar' && look && <>
        <AvatarBox a={look} />
        <P small muted style={{ marginTop: 6 }}>{tx('Sdílí se postava, jak vypadá teď – i se stupněm a formou.')}</P>
      </>}
      {kind === 'badge' && <Chips options={badges.map(b => ({ value: b.key, label: achName(b.key as never) }))} value={badge} onChange={setBadge} />}
      {kind === 'recipe' && <>
        <Chips options={meals.map(m => ({ value: m.id, label: m.name }))} value={mealId} onChange={setMealId} />
        {sm && <RecipeBox r={recipePreview(sm)} detail />}
        <P small muted style={{ marginTop: 6 }}>{tx('Přátelé si recept uloží k sobě jedním klepnutím. Pozdější úprava receptu příspěvek nezmění.')}</P>
      </>}

      {group ? <>
        <H2>{tx('Kdo to uvidí')}</H2>
        <P small muted>{tx('Jen členové skupiny „{name}“.', { name: group.name })}</P>
      </> : <>
      <H2>{tx('Kdo to uvidí')}</H2>
      <Chips options={[{ value: 'friends', label: tx('Přátelé') }, { value: 'public', label: tx('Všichni') }]} value={visibility} onChange={setVisibility} />
      <P small muted>{visibility === 'public'
        ? tx('Uvidí každý v komunitě (záložka Všichni). Smazat ho můžeš kdykoli.')
        : tx('Uvidí jen tvoji přátelé. Smazat ho můžeš kdykoli.')}</P>
      </>}
    </Screen>
  );
}
