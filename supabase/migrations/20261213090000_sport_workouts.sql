-- Sport v tréninku: vedle posilování (cviky × série) i „sportovní“ trénink – druh sportu, délka, náročnost (RPE 1–10),
-- u vytrvalostních vzdálenost. Tréninková zátěž = minuty × RPE (session-RPE); kde chybí, odhad 60 min a RPE 6.
-- Sportovní trénink se počítá všude jako trénink (XP, série, úkoly, postava, výzvy „tréninky“); tuny a rekordy jen posilování.
-- Nové metriky výzev a žebříčku: 'load' (zátěž) a 'minutes' (minuty tréninku).

alter table public.workouts add column if not exists kind text not null default 'strength';
alter table public.workouts add column if not exists sport text;
alter table public.workouts add column if not exists rpe smallint;
alter table public.workouts add column if not exists distance_km numeric(6, 2);
alter table public.workouts drop constraint if exists workouts_kind_check;
alter table public.workouts add constraint workouts_kind_check check (kind in ('strength', 'sport'));
alter table public.workouts drop constraint if exists workouts_sport_check;
alter table public.workouts add constraint workouts_sport_check check (
  (kind = 'strength' and sport is null)
  or (kind = 'sport' and sport ~ '^[a-z_]{2,30}$' and duration_min is not null and jsonb_array_length(exercises) = 0));
alter table public.workouts drop constraint if exists workouts_rpe_check;
alter table public.workouts add constraint workouts_rpe_check check (rpe is null or rpe between 1 and 10);
alter table public.workouts drop constraint if exists workouts_distance_check;
alter table public.workouts add constraint workouts_distance_check check (distance_km is null or (distance_km > 0 and distance_km <= 1000));

-- zátěž jednoho tréninku (session-RPE)
create or replace function public._workout_load(p_minutes int, p_rpe smallint)
returns int language sql immutable as $$
  select (coalesce(p_minutes, 60) * coalesce(p_rpe, 6))::int;
$$;

-- úprava sportovního tréninku (jen kdo ho zapsal)
create or replace function public.update_sport_workout(p_id uuid, p_date date, p_title text, p_note text, p_sport text,
                                                       p_duration int, p_rpe int, p_distance numeric default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  w public.workouts;
begin
  if me is null then raise exception 'Nejsi přihlášený/á.'; end if;
  select * into w from public.workouts where id = p_id;
  if not found or w.created_by <> me or w.kind <> 'sport' then raise exception 'Trénink nenalezen.'; end if;
  if p_date is null or p_date > public._today() + 1 then raise exception 'Trénink nemůže být v budoucnu.'; end if;
  if p_duration is null or p_duration not between 1 and 600 then raise exception 'Zadej, jak dlouho trénink trval (1–600 minut).'; end if;
  update public.workouts
     set date = p_date, title = left(coalesce(nullif(trim(p_title), ''), w.title), 80), note = left(p_note, 2000),
         sport = coalesce(p_sport, w.sport), duration_min = p_duration,
         rpe = case when p_rpe between 1 and 10 then p_rpe end,
         distance_km = case when p_distance > 0 and p_distance <= 1000 then p_distance end
   where id = p_id;
  begin
    perform public.evaluate_achievements(w.client_id);
  exception when others then
    raise warning 'evaluate_achievements selhalo: %', sqlerrm;
  end;
end $$;
revoke execute on function public.update_sport_workout(uuid, date, text, text, text, int, int, numeric) from public, anon;
grant execute on function public.update_sport_workout(uuid, date, text, text, text, int, int, numeric) to authenticated;

-- úprava posilování: navíc náročnost (stará verze aplikace volá bez p_rpe)
drop function if exists public.update_workout(uuid, date, text, text, jsonb, int);
create or replace function public.update_workout(p_id uuid, p_date date, p_title text, p_note text, p_exercises jsonb, p_duration int default null, p_rpe int default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  w public.workouts;
begin
  if me is null then raise exception 'Nejsi přihlášený/á.'; end if;
  select * into w from public.workouts where id = p_id;
  if not found or w.created_by <> me then raise exception 'Trénink nenalezen.'; end if;
  if p_date is null or p_date > public._today() + 1 then raise exception 'Trénink nemůže být v budoucnu.'; end if;
  if w.kind = 'sport' then raise exception 'Sportovní trénink se upravuje jinde.'; end if;
  if not public._valid_exercises(p_exercises) then raise exception 'Zkontroluj cviky – každý potřebuje název, série a opakování.'; end if;
  update public.workouts
     set date = p_date, title = left(coalesce(nullif(trim(p_title), ''), w.title), 80), note = left(p_note, 2000),
         exercises = p_exercises, duration_min = case when p_duration between 1 and 600 then p_duration else w.duration_min end,
         rpe = case when p_rpe between 1 and 10 then p_rpe else w.rpe end
   where id = p_id;
  begin
    perform public.evaluate_achievements(w.client_id);
  exception when others then
    raise warning 'evaluate_achievements selhalo: %', sqlerrm;
  end;
end $$;
revoke execute on function public.update_workout(uuid, date, text, text, jsonb, int, int) from public, anon;
grant execute on function public.update_workout(uuid, date, text, text, jsonb, int, int) to authenticated;

-- shrnutí tréninku pro feed / časovou osu: navíc druh, sport, náročnost, vzdálenost a zátěž
create or replace function public._workout_summary(p_workout uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  with ex as (
    select e, ord, lower(trim(e ->> 'name')) as k from public.workouts w, jsonb_array_elements(w.exercises) with ordinality x(e, ord) where w.id = p_workout),
  names as (
    select k, min(ord) as first, (array_agg(e ->> 'name' order by ord))[1] as name, max(coalesce((e ->> 'weight')::numeric, 0)) as top
      from ex group by k)
  select jsonb_build_object(
    'date', w.date, 'title', w.title, 'exercises', (select count(*) from names), 'duration', w.duration_min,
    'kind', w.kind, 'sport', w.sport, 'rpe', w.rpe, 'distance', w.distance_km, 'load', public._workout_load(w.duration_min, w.rpe),
    'sets', (select coalesce(sum(coalesce((e ->> 'sets')::int, 0)), 0) from ex),
    'tonnage', (select coalesce(sum(coalesce((e ->> 'sets')::numeric, 0) * coalesce((e ->> 'reps')::numeric, 0) * coalesce((e ->> 'weight')::numeric, 0)), 0) from ex),
    'names', (select coalesce(jsonb_agg(name order by first), '[]'::jsonb) from names),
    'records', (select coalesce(jsonb_agg(jsonb_build_object('name', n.name, 'weight', n.top) order by n.first), '[]'::jsonb)
                  from names n
                 where n.top > 0
                   and exists (select 1 from public.workouts o, jsonb_array_elements(o.exercises) oe
                                where o.client_id = w.client_id and o.created_at < w.created_at and lower(trim(oe ->> 'name')) = n.k)
                   and n.top > (select max(coalesce((oe ->> 'weight')::numeric, 0))
                                  from public.workouts o, jsonb_array_elements(o.exercises) oe
                                 where o.client_id = w.client_id and o.created_at < w.created_at and lower(trim(oe ->> 'name')) = n.k)))
  from public.workouts w where w.id = p_workout;
$$;

-- metriky výzev: zátěž a minuty
create or replace function public._metric_value(p_user uuid, p_metric text, p_from date, p_to date)
returns numeric language plpgsql stable security definer set search_path = public as $$
declare
  g public.nutrition_goals;
  v numeric;
begin
  select * into g from public.nutrition_goals where client_id = p_user;
  if p_metric = 'workouts' then
    select count(*) into v from public.workouts where client_id = p_user and date between p_from and p_to;
  elsif p_metric = 'active_days' then
    select count(*) into v from (
      select date from public.workouts where client_id = p_user and date between p_from and p_to
      union select date from public.food_entries where client_id = p_user and date between p_from and p_to
      union select date from public.measurements where client_id = p_user and date between p_from and p_to) d;
  elsif p_metric = 'food_days' then
    select count(distinct date) into v from public.food_entries where client_id = p_user and date between p_from and p_to;
  elsif p_metric = 'water_days' then
    if coalesce(g.water_ml, 0) <= 0 then return 0; end if;
    select count(*) into v from (select date from public.water_entries where client_id = p_user and date between p_from and p_to
      group by date having sum(ml) >= g.water_ml) d;
  elsif p_metric = 'protein_days' then
    if coalesce(g.protein, 0) <= 0 then return 0; end if;
    select count(*) into v from (select date from public.food_entries where client_id = p_user and date between p_from and p_to
      group by date having sum(coalesce(protein, 0)) >= g.protein) d;
  elsif p_metric = 'load' then
    select coalesce(sum(public._workout_load(w.duration_min, w.rpe)), 0) into v from public.workouts w
     where w.client_id = p_user and w.date between p_from and p_to;
  elsif p_metric = 'minutes' then
    select coalesce(sum(coalesce(w.duration_min, case when w.kind = 'strength' then 60 end, 0)), 0) into v from public.workouts w
     where w.client_id = p_user and w.date between p_from and p_to;
  elsif p_metric = 'tonnage' then
    select coalesce(sum(coalesce((e->>'sets')::numeric, 0) * coalesce((e->>'reps')::numeric, 0) * coalesce((e->>'weight')::numeric, 0)), 0)
      into v from public.workouts w, jsonb_array_elements(w.exercises) e
     where w.client_id = p_user and w.date between p_from and p_to;
  end if;
  return coalesce(round(v), 0);
end $$;
revoke execute on function public._metric_value(uuid, text, date, date) from public, anon, authenticated;

-- žebříček: kategorie Zátěž
create or replace function public._rank_value(p_user uuid, p_category text, p_period text, p_from date, p_to date)
returns numeric language plpgsql stable security definer set search_path = public as $$
declare
  len int := p_to - p_from + 1;
  prev_from date;
  prev_to date := p_from - 1;
  now_rate numeric;
  prev_rate numeric;
begin
  if p_category = 'xp' then
    return (select coalesce(sum(xp), 0) from public.xp_events(p_user) where day between p_from and p_to);
  elsif p_category = 'workouts' then
    return public._metric_value(p_user, 'workouts', p_from, p_to);
  elsif p_category = 'active_days' then
    return public._metric_value(p_user, 'active_days', p_from, p_to);
  elsif p_category = 'load' then
    return public._metric_value(p_user, 'load', p_from, p_to);
  elsif p_category = 'progress' then
    prev_from := case when p_period = 'week' then p_from - 7 else (p_from - interval '1 month')::date end;
    now_rate := public._metric_value(p_user, 'tonnage', p_from, p_to) / len;
    prev_rate := public._metric_value(p_user, 'tonnage', prev_from, prev_to) / (prev_to - prev_from + 1);
    if prev_rate <= 0 or now_rate <= 0 then return null; end if;   -- bez obou období se zlepšení nepočítá
    return round((now_rate - prev_rate) * 100 / prev_rate);
  end if;
  return null;
end $$;
revoke execute on function public._rank_value(uuid, text, text, date, date) from public, anon, authenticated;
create or replace function public.ranking(p_scope text, p_period text, p_category text)
returns table (rank int, user_id uuid, nick text, name text, avatar text, value numeric, me boolean, title text)
language plpgsql stable security definer set search_path = public as $$
declare
  v_me uuid := public._require_social();
  d date := public._today();
  ss public.seasons;
  f date;
  mine text;
begin
  if p_category not in ('xp', 'workouts', 'active_days', 'progress', 'load') then raise exception 'Neznámá volba.'; end if;
  if p_period = 'season' then
    select * into ss from public.seasons where starts_on <= d and ends_on >= d order by starts_on limit 1;
    if not found then return; end if;
    f := ss.starts_on;
  else
    f := case when p_period = 'week' then public._week_of(d) else date_trunc('month', d)::date end;
  end if;
  select ranking into mine from public.profiles where id = v_me;
  if mine = 'off' then return; end if;
  return query
    with people as (
      select p.id, p.nick, p.name, p.avatar_path
        from public.profiles p
       where (p.id = v_me
              or (p_scope = 'public' and mine = 'public' and p.ranking = 'public')
              or (p_scope <> 'public' and p.ranking in ('friends', 'public') and public._relation(v_me, p.id) = 'friend'))
         and public._social_ready(p.id) and not public._blocked(v_me, p.id)
         and (p_category <> 'xp' or public.module_on('gamification', p.id))
         and (p_period <> 'season' or exists (select 1 from public.season_members sm where sm.season_id = ss.id and sm.user_id = p.id))
    ),
    vals as (select pe.*, public._rank_value(pe.id, p_category, case when p_period = 'week' then 'week' else 'month' end, f, d) as v from people pe),
    ranked as (
      select (rank() over (order by v.v desc))::int as r, v.* from vals v where v.v is not null and (v.v > 0 or v.id = v_me)
    )
    select r.r, r.id, r.nick, r.name, r.avatar_path, r.v, r.id = v_me, public._shown_title(r.id)
      from ranked r
     where r.r <= 50 or r.id = v_me
     order by r.r, r.nick;
end $$;

-- výzvy mezi přáteli a týmové výzvy smí mít nové metriky (sezóny zatím ne)
alter table public.group_challenges drop constraint if exists group_challenges_metric_check;
alter table public.group_challenges add constraint group_challenges_metric_check check (metric in ('workouts', 'active_days', 'food_days', 'water_days', 'protein_days', 'tonnage', 'load', 'minutes'));
alter table public.team_challenges drop constraint if exists team_challenges_metric_check;
alter table public.team_challenges add constraint team_challenges_metric_check check (metric in ('workouts', 'active_days', 'food_days', 'water_days', 'protein_days', 'tonnage', 'load', 'minutes'));

create or replace function public.create_group_challenge(p_title text, p_metric text, p_target numeric, p_starts date,
                                                         p_days int, p_visibility text, p_invite uuid[])
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  t text := public._clean_text(p_title, 80);
  id uuid;
  f uuid;
  who record;
  L text;
  n int := 0;
begin
  if t is null then raise exception 'Napiš název výzvy.'; end if;
  if p_metric not in ('workouts', 'active_days', 'food_days', 'water_days', 'protein_days', 'tonnage', 'load', 'minutes') then raise exception 'Neznámý cíl výzvy.'; end if;
  if p_target is null or p_target <= 0 then raise exception 'Cíl musí být větší než 0.'; end if;
  if p_starts is null or p_starts < public._today() or p_starts > public._today() + 30 then
    raise exception 'Výzva může začít dnes nebo nejpozději za 30 dní.';
  end if;
  if p_days is null or p_days < 3 or p_days > 90 then raise exception 'Výzva může trvat 3 až 90 dní.'; end if;
  if p_metric <> 'tonnage' and p_target > p_days * 3 then raise exception 'Cíl je na tak krátkou výzvu moc vysoký.'; end if;
  if (select count(*) from public.group_challenges where creator_id = me and ends_on >= public._today()) >= 5 then
    raise exception 'Najednou můžeš mít nejvýš 5 vlastních výzev.';
  end if;
  insert into public.group_challenges (creator_id, title, metric, target, starts_on, ends_on, visibility)
  values (me, t, p_metric, p_target, p_starts, p_starts + p_days - 1, case when p_visibility = 'public' then 'public' else 'friends' end)
  returning group_challenges.id into id;
  insert into public.group_challenge_members (challenge_id, user_id, status, joined_at) values (id, me, 'joined', now());
  select name, nick into who from public.profiles where profiles.id = me;
  foreach f in array coalesce(p_invite, '{}') loop
    exit when n >= 30;
    if public._relation(me, f) = 'friend' and public._social_ready(f) and not public._blocked(me, f) then
      insert into public.group_challenge_members (challenge_id, user_id, status, invited_by) values (id, f, 'invited', me)
      on conflict do nothing;
      select coalesce(lang, 'cs') into L from public.profiles where profiles.id = f;
      perform public._notify(f, 'social',
        public._l(L, 'Výzva od ', 'Challenge from ', 'Виклик від ', 'Вызов от ') || who.name, t, '/challenge/' || id);
      n := n + 1;
    end if;
  end loop;
  return id;
end $$;

create or replace function public.team_create(p_group uuid, p_kind text, p_other uuid, p_title text, p_metric text,
                                              p_target numeric, p_starts date, p_days int)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  t text := public._clean_text(p_title, 60);
  id uuid;
  who text;
  a record;
  ga public.groups;
begin
  if not public._is_group_admin(p_group, me) then raise exception 'Týmovou výzvu zakládá jen správce skupiny.'; end if;
  if p_kind not in ('goal', 'battle') then raise exception 'Neznámá volba.'; end if;
  if t is null or length(t) < 3 then raise exception 'Název výzvy musí mít aspoň 3 znaky.'; end if;
  if p_metric not in ('workouts', 'active_days', 'food_days', 'water_days', 'protein_days', 'tonnage', 'load', 'minutes') then raise exception 'Neznámá volba.'; end if;
  if p_starts is null or p_starts < public._today() or p_starts > public._today() + 14 then raise exception 'Začátek může být dnes až za 14 dní.'; end if;
  if p_days is null or p_days < 3 or p_days > 60 then raise exception 'Výzva může trvat 3 až 60 dní.'; end if;
  if (select count(*) from public.team_challenges
       where (group_a = p_group or group_b = p_group) and status in ('pending', 'active') and ends_on >= public._today()) >= 3 then
    raise exception 'Skupina může mít nejvýš 3 běžící týmové výzvy.';
  end if;
  select * into ga from public.groups where groups.id = p_group;
  if ga.hidden_at is not null then raise exception 'Skupina nenalezena.'; end if;
  if p_kind = 'goal' then
    if p_target is null or p_target <= 0 or p_target > 10000000 then raise exception 'Zadej cíl výzvy.'; end if;
    insert into public.team_challenges (kind, group_a, title, metric, target, starts_on, ends_on, created_by)
    values ('goal', p_group, t, p_metric, p_target, p_starts, p_starts + p_days - 1, me) returning team_challenges.id into id;
  else
    if p_other is null or p_other = p_group or not public._group_visible(p_other, me)
       or exists (select 1 from public.groups where groups.id = p_other and hidden_at is not null) then
      raise exception 'Skupina nenalezena.';
    end if;
    insert into public.team_challenges (kind, group_a, group_b, title, metric, starts_on, ends_on, status, created_by)
    values ('battle', p_group, p_other, t, p_metric, p_starts, p_starts + p_days - 1,
            case when public._is_group_admin(p_other, me) then 'active' else 'pending' end, me)
    returning team_challenges.id into id;
    -- správcům druhé skupiny upozornění
    for a in select m.user_id, coalesce(p.lang, 'cs') as l from public.group_members m join public.profiles p on p.id = m.user_id
              where m.group_id = p_other and m.role in ('owner', 'admin') and m.user_id <> me loop
      perform public._notify(a.user_id, 'social',
        public._l(a.l, 'Výzva pro vaši skupinu', 'A challenge for your group', 'Виклик для вашої групи', 'Вызов для вашей группы'),
        ga.name || ' → ' || t, '/team/' || id);
    end loop;
  end if;
  return id;
end $$;
