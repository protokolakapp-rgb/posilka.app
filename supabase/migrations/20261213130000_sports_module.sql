-- Modul Sporty (`sports`): bojové speciality nad sportovním tréninkem (20261213090000_sport_workouts.sql).
-- - workouts.combat: kola, délka kola, kola sparingu, techniky (deník techniky)
-- - martial_belts: pásky a stupně (BJJ, judo, karate, taekwondo) – vlastní zápis, ostatní je vidí přes person_belts
--   se stejným soukromím jako tréninky (privacy 'workouts'), jen v komunitě a ne zablokovaní
-- - Hledám parťáka: nová aktivita 'sparring'
-- Kolový časovač je jen v aplikaci.

alter table public.app_modules drop constraint if exists app_modules_key_check;
alter table public.app_modules add constraint app_modules_key_check
  check (key in ('trainers', 'gamification', 'social', 'shop', 'mealplan', 'sports'));
insert into public.app_modules (key, enabled) values ('sports', true) on conflict (key) do nothing;
alter table public.profiles drop constraint if exists profiles_modules_off_check;
alter table public.profiles add constraint profiles_modules_off_check
  check (modules_off <@ array['gamification', 'social', 'shop', 'mealplan', 'sports']::text[]);

-- ---------- kola, sparing, techniky ----------
-- { rounds 1–50, round_min 0.25–15, sparring 0–50 (kol sparingu), techniques: [text 1–60 znaků] (nejvýš 20) }
create or replace function public._valid_combat(p jsonb)
returns boolean language sql immutable as $$
  select p is null or (
    jsonb_typeof(p) = 'object'
    and (p - array['rounds', 'round_min', 'sparring', 'techniques']) = '{}'::jsonb
    and (p -> 'rounds' is null or (jsonb_typeof(p -> 'rounds') = 'number' and (p ->> 'rounds')::numeric between 1 and 50))
    and (p -> 'round_min' is null or (jsonb_typeof(p -> 'round_min') = 'number' and (p ->> 'round_min')::numeric between 0.25 and 15))
    and (p -> 'sparring' is null or (jsonb_typeof(p -> 'sparring') = 'number' and (p ->> 'sparring')::numeric between 0 and 50))
    and (p -> 'techniques' is null or (jsonb_typeof(p -> 'techniques') = 'array' and jsonb_array_length(p -> 'techniques') <= 20
         and coalesce((select bool_and(jsonb_typeof(t) = 'string' and length(trim(t #>> '{}')) between 1 and 60)
                       from jsonb_array_elements(p -> 'techniques') t), true))));
$$;

alter table public.workouts add column if not exists combat jsonb;
alter table public.workouts drop constraint if exists workouts_combat_check;
alter table public.workouts add constraint workouts_combat_check check (combat is null or (kind = 'sport' and public._valid_combat(combat)));

drop function if exists public.update_sport_workout(uuid, date, text, text, text, int, int, numeric);
create or replace function public.update_sport_workout(p_id uuid, p_date date, p_title text, p_note text, p_sport text,
                                                       p_duration int, p_rpe int, p_distance numeric default null, p_combat jsonb default null)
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
         distance_km = case when p_distance > 0 and p_distance <= 1000 then p_distance end,
         combat = case when p_combat is null or p_combat = '{}'::jsonb then null else p_combat end
   where id = p_id;
  begin
    perform public.evaluate_achievements(w.client_id);
  exception when others then
    raise warning 'evaluate_achievements selhalo: %', sqlerrm;
  end;
end $$;
revoke execute on function public.update_sport_workout(uuid, date, text, text, text, int, int, numeric, jsonb) from public, anon;
grant execute on function public.update_sport_workout(uuid, date, text, text, text, int, int, numeric, jsonb) to authenticated;

-- shrnutí tréninku: navíc kola / sparing / techniky
create or replace function public._workout_summary(p_workout uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  with ex as (
    select e, ord, lower(trim(e ->> 'name')) as k from public.workouts w, jsonb_array_elements(w.exercises) with ordinality x(e, ord) where w.id = p_workout),
  names as (
    select k, min(ord) as first, (array_agg(e ->> 'name' order by ord))[1] as name, max(coalesce((e ->> 'weight')::numeric, 0)) as top
      from ex group by k)
  select jsonb_build_object(
    'date', w.date, 'title', w.title, 'exercises', (select count(*) from names), 'duration', w.duration_min,
    'kind', w.kind, 'sport', w.sport, 'rpe', w.rpe, 'distance', w.distance_km, 'load', public._workout_load(w.duration_min, w.rpe), 'combat', w.combat,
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

-- ---------- pásky ----------
create table if not exists public.martial_belts (
  user_id    uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  art        text not null check (art in ('bjj', 'judo', 'karate', 'taekwondo')),
  belt       text not null check (belt in ('white', 'yellow', 'orange', 'green', 'blue', 'purple', 'red', 'brown', 'black')),
  -- BJJ: proužky 0–4; ostatní: stupeň (kyu / dan) 0–10, 0 = neuvedeno
  degree     smallint not null default 0 check (degree between 0 and 10),
  since      date check (since is null or (since >= date '1950-01-01' and since <= current_date + 1)),
  updated_at timestamptz not null default now(),
  primary key (user_id, art)
);
alter table public.martial_belts enable row level security;
revoke all on public.martial_belts from anon;
grant select, insert, update, delete on public.martial_belts to authenticated;
drop policy if exists "martial_belts: own" on public.martial_belts;
create policy "martial_belts: own" on public.martial_belts for all to authenticated
  using (user_id = (select auth.uid()) and (select public.module_on('sports', (select auth.uid()))))
  with check (user_id = (select auth.uid()) and (select public.module_on('sports', (select auth.uid()))));

create or replace function public._belt_owner()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then new.user_id := auth.uid(); else new.user_id := old.user_id; end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists martial_belts_owner on public.martial_belts;
create trigger martial_belts_owner before insert or update on public.martial_belts
  for each row execute function public._belt_owner();
revoke execute on function public._belt_owner() from public, anon, authenticated;

-- pásky člověka: sám sebe vždy; ostatní jen v komunitě, nezablokovaní, podle soukromí tréninků a jen když má modul zapnutý
create or replace function public.person_belts(p_user uuid)
returns table (art text, belt text, degree smallint, since date)
language sql stable security definer set search_path = public as $$
  select b.art, b.belt, b.degree, b.since from public.martial_belts b
   where b.user_id = p_user and auth.uid() is not null
     and public.module_on('sports', p_user)
     and (p_user = auth.uid() or (
       public.module_on('social', auth.uid()) and public._social_ready(auth.uid()) and public._social_ready(p_user)
       and not public._blocked(auth.uid(), p_user) and public._can_see(auth.uid(), p_user, 'workouts')))
   order by array_position(array['bjj', 'judo', 'karate', 'taekwondo'], b.art);
$$;
revoke execute on function public.person_belts(uuid) from public, anon;
grant execute on function public.person_belts(uuid) to authenticated;

-- ---------- Hledám parťáka: sparing ----------
alter table public.partner_ads drop constraint if exists partner_ads_activity_check;
alter table public.partner_ads add constraint partner_ads_activity_check
  check (activity in ('gym', 'run', 'bike', 'swim', 'home', 'calisthenics', 'sparring', 'other'));

create or replace function public.partner_create(p_group uuid, p_activity text, p_days int[], p_times text[], p_place text, p_level text, p_note text,
                                                 p_gym uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  id uuid;
  gname text;
begin
  if public._group_role(p_group, me) is null then raise exception 'Inzerát může dát jen člen skupiny.'; end if;
  if p_activity is null or p_activity not in ('gym', 'run', 'bike', 'swim', 'home', 'calisthenics', 'sparring', 'other') then raise exception 'Vyber, co chceš dělat.'; end if;
  if (select count(*) from public.partner_ads where author_id = me and closed_at is null and expires_at > now()) >= 3 then
    raise exception 'Otevřené můžeš mít nejvýš 3 inzeráty – nějaký uzavři.';
  end if;
  if p_gym is not null then
    select coalesce(g.city, g.name) into gname from public.gyms g where g.id = p_gym and g.status = 'active';
    if not found then raise exception 'Posilovna nenalezena.'; end if;
  end if;
  insert into public.partner_ads (group_id, author_id, activity, days, times, place, level, note, gym_id)
  values (p_group, me, p_activity,
          coalesce((select array_agg(distinct d order by d) from unnest(p_days) d where d between 1 and 7), '{}'),
          coalesce((select array_agg(distinct t) from unnest(p_times) t where t in ('morning', 'afternoon', 'evening')), '{}'),
          coalesce(public._clean_text(p_place, 60), gname),
          case when p_level in ('beginner', 'intermediate', 'advanced') then p_level else 'any' end,
          public._clean_text(p_note, 300), p_gym)
  returning partner_ads.id into id;
  return id;
end $$;
