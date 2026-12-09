-- Fáze 5d (2. část): sdílení receptu (uloženého jídla) ve feedu a uložení receptu od jiného k sobě.
-- Příspěvek nese kopii receptu v ref (název, porce, suroviny s živinami, postup) – pozdější úprava receptu ho nemění.

alter table public.posts drop constraint if exists posts_kind_check;
alter table public.posts add constraint posts_kind_check check (kind in ('text', 'workout', 'badge', 'recipe'));

-- Kopie uloženého jídla pro příspěvek: ref.title = název (moderátor ho vidí ve frontě), kcal a makra na 1 porci
create or replace function public._recipe_ref(m public.saved_meals)
returns jsonb language sql stable as $$
  select jsonb_build_object(
    'title', m.name, 'servings', m.servings, 'note', m.note, 'items', m.items,
    'kcal', round(sum(coalesce((i ->> 'kcal')::numeric, 0)) / m.servings),
    'protein', round(sum(coalesce((i ->> 'protein')::numeric, 0)) / m.servings, 1),
    'carbs', round(sum(coalesce((i ->> 'carbs')::numeric, 0)) / m.servings, 1),
    'fat', round(sum(coalesce((i ->> 'fat')::numeric, 0)) / m.servings, 1),
    'grams', round(sum(coalesce((i ->> 'grams')::numeric, 0)) / m.servings))
  from jsonb_array_elements(m.items) i;
$$;

-- create_post s přílohou recept (p_meal = id vlastního uloženého jídla)
drop function if exists public.create_post(text, text, uuid, text, text, text[]);
create or replace function public.create_post(p_kind text, p_body text, p_workout uuid, p_badge text, p_visibility text,
                                              p_photos text[] default '{}', p_meal uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  b text := public._clean_text(p_body, 1000);
  r jsonb := '{}'::jsonb;
  ph text[] := coalesce(p_photos, '{}');
  x text;
  id uuid;
  t int;
  m public.saved_meals;
begin
  if p_visibility not in ('friends', 'public') then p_visibility := 'friends'; end if;
  if (select count(*) from public.posts where author_id = me and created_at > now() - interval '1 day') >= 20 then
    raise exception 'Moc příspěvků za den – zkus to zítra.';
  end if;
  if cardinality(ph) > 4 then raise exception 'Nejvýš 4 fotky v jednom příspěvku.'; end if;
  foreach x in array ph loop
    if not public._own_media(me, x, 'posts') or exists (select 1 from public.posts where x = any (photos)) then
      raise exception 'Fotka nenalezena.';
    end if;
  end loop;
  if p_kind = 'workout' then
    if not exists (select 1 from public.workouts where workouts.id = p_workout and client_id = me) then
      raise exception 'Trénink nenalezen.';
    end if;
    if exists (select 1 from public.posts where workout_id = p_workout) then
      raise exception 'Tenhle trénink už je sdílený.';
    end if;
    r := public._workout_summary(p_workout);
  elsif p_kind = 'badge' then
    select max(tier) into t from public.achievements_earned where client_id = me and key = p_badge;
    if t is null or p_badge in ('kudos', 'goal_done', 'challenge') then raise exception 'Odznak nenalezen.'; end if;
    r := jsonb_build_object('key', p_badge, 'tier', t,
                            'tiers', (select count(*) from public.achievement_tiers where key = p_badge));
    p_workout := null;
  elsif p_kind = 'recipe' then
    select * into m from public.saved_meals where saved_meals.id = p_meal and owner_id = me;
    if not found then raise exception 'Recept nenalezen.'; end if;
    -- odkazy v postupu nejdou (stejně jako v textu příspěvku)
    if m.note ~* '(https?://|www\.)' then raise exception 'Odkazy v postupu nejdou – napiš ho vlastními slovy.'; end if;
    r := public._recipe_ref(m);
    p_workout := null;
  else
    p_kind := 'text'; p_workout := null;
    if b is null and cardinality(ph) = 0 then raise exception 'Napiš, co chceš sdílet.'; end if;
  end if;
  insert into public.posts (author_id, kind, body, workout_id, ref, visibility, photos)
  values (me, p_kind, b, case when p_kind = 'workout' then p_workout end, r, p_visibility, ph)
  returning posts.id into id;
  return id;
end $$;

-- Uložit si recept z příspěvku (který vidím) do svých uložených jídel
create or replace function public.save_recipe(p_post uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  p public.posts;
  id uuid;
begin
  select * into p from public.posts where posts.id = p_post;
  if not found or p.kind <> 'recipe' or p.hidden_at is not null or not public._can_view_post(me, p) then
    raise exception 'Recept nenalezen.';
  end if;
  insert into public.saved_meals (owner_id, name, servings, note, items)
  values (me, left(p.ref ->> 'title', 80), greatest(1, least(50, coalesce((p.ref ->> 'servings')::int, 1))),
          p.ref ->> 'note', p.ref -> 'items')
  returning saved_meals.id into id;
  return id;
end $$;

revoke execute on function public._recipe_ref(public.saved_meals) from public, anon, authenticated;
revoke execute on function public.create_post(text, text, uuid, text, text, text[], uuid), public.save_recipe(uuid) from public, anon;
grant execute on function public.create_post(text, text, uuid, text, text, text[], uuid), public.save_recipe(uuid) to authenticated;
