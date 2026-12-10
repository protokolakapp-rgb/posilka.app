-- Sdílení postavy do feedu: příspěvek druhu 'avatar' (snímek vzhledu, stupně a formy v okamžiku sdílení).
alter table public.posts drop constraint if exists posts_kind_check;
alter table public.posts add constraint posts_kind_check check (kind in ('text', 'workout', 'badge', 'recipe', 'avatar'));

create or replace function public.create_post(p_kind text, p_body text, p_workout uuid, p_badge text, p_visibility text,
                                              p_photos text[] default '{}', p_meal uuid default null, p_group uuid default null)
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
  if p_group is not null then
    if public._group_role(p_group, me) is null then raise exception 'Do skupiny může psát jen člen.'; end if;
    p_visibility := 'group';
  elsif p_visibility not in ('friends', 'public') then p_visibility := 'friends';
  end if;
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
    if m.note ~* '(https?://|www\.)' then raise exception 'Odkazy v postupu nejdou – napiš ho vlastními slovy.'; end if;
    r := public._recipe_ref(m);
    p_workout := null;
  elsif p_kind = 'avatar' then
    select jsonb_build_object('look', pr.avatar_look) || jsonb_build_object('stage', (ab ->> 'stage')::int, 'form', ab ->> 'form')
      into r from public.profiles pr, public._avatar_body(me) ab where pr.id = me and pr.avatar_look is not null;
    if r is null then raise exception 'Nejdřív si vytvoř postavu.'; end if;
    p_workout := null;
  else
    p_kind := 'text'; p_workout := null;
    if b is null and cardinality(ph) = 0 then raise exception 'Napiš, co chceš sdílet.'; end if;
  end if;
  insert into public.posts (author_id, kind, body, workout_id, ref, visibility, photos, group_id)
  values (me, p_kind, b, case when p_kind = 'workout' then p_workout end, r, p_visibility, ph, p_group)
  returning posts.id into id;
  return id;
end $$;
