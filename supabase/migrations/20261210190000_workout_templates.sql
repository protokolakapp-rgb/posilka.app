-- Trénink 2.0: šablony tréninků, živý trénink (délka), úprava tréninku, různé váhy v sériích.
-- Různé váhy v sériích = víc řádků stejného cviku za sebou ({name, sets, reps, weight} jako dřív),
-- takže všechny výpočty (tuny, rekordy, odznaky, XP, postava) fungují beze změny.

alter table public.workouts add column if not exists duration_min int check (duration_min is null or duration_min between 1 and 600);

-- řádky cviků: název a rozumná čísla
create or replace function public._valid_exercises(p jsonb, p_need_weight boolean default true)
returns boolean language sql immutable as $$
  select jsonb_typeof(p) = 'array' and jsonb_array_length(p) between 1 and 120
     and coalesce(bool_and(
           length(trim(coalesce(e ->> 'name', ''))) between 1 and 80
           and coalesce((e ->> 'sets')::numeric, 0) between 1 and 50
           and coalesce((e ->> 'reps')::numeric, 0) between 0 and 1000
           and coalesce((e ->> 'weight')::numeric, 0) between 0 and 1000), false)
    from jsonb_array_elements(case when jsonb_typeof(p) = 'array' then p else '[]'::jsonb end) e;
$$;

-- ---------- úprava tréninku (jen kdo ho zapsal) ----------
create or replace function public.update_workout(p_id uuid, p_date date, p_title text, p_note text, p_exercises jsonb, p_duration int default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  w public.workouts;
begin
  if me is null then raise exception 'Nejsi přihlášený/á.'; end if;
  select * into w from public.workouts where id = p_id;
  if not found or w.created_by <> me then raise exception 'Trénink nenalezen.'; end if;
  if p_date is null or p_date > public._today() + 1 then raise exception 'Trénink nemůže být v budoucnu.'; end if;
  if not public._valid_exercises(p_exercises) then raise exception 'Zkontroluj cviky – každý potřebuje název, série a opakování.'; end if;
  update public.workouts
     set date = p_date, title = left(coalesce(nullif(trim(p_title), ''), w.title), 80), note = left(p_note, 2000),
         exercises = p_exercises, duration_min = case when p_duration between 1 and 600 then p_duration else w.duration_min end
   where id = p_id;
  begin
    perform public.evaluate_achievements(w.client_id);
  exception when others then
    raise warning 'evaluate_achievements selhalo: %', sqlerrm;
  end;
end $$;
revoke execute on function public.update_workout(uuid, date, text, text, jsonb, int) from public, anon;
grant execute on function public.update_workout(uuid, date, text, text, jsonb, int) to authenticated;

-- ---------- šablony tréninků (vidí jen autor) ----------
create table if not exists public.workout_templates (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name       text not null check (length(trim(name)) between 1 and 60),
  exercises  jsonb not null,
  rest_sec   int not null default 90 check (rest_sec between 15 and 600),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  used_at    timestamptz
);
alter table public.workout_templates drop constraint if exists workout_templates_exercises_valid;
alter table public.workout_templates add constraint workout_templates_exercises_valid check (public._valid_exercises(exercises));
create index if not exists workout_templates_owner_idx on public.workout_templates (owner_id, used_at desc nulls last);

alter table public.workout_templates enable row level security;
revoke all on public.workout_templates from anon;
grant select, insert, update, delete on public.workout_templates to authenticated;
drop policy if exists "workout_templates: own" on public.workout_templates;
create policy "workout_templates: own" on public.workout_templates for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- nejvýš 50 šablon na člověka; vlastník se nedá změnit
create or replace function public._workout_templates_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then new.owner_id := coalesce(auth.uid(), new.owner_id); end if;   -- šablona je vždy tvoje
  if tg_op = 'INSERT' and (select count(*) from public.workout_templates where owner_id = new.owner_id) >= 50 then
    raise exception 'Šablon můžeš mít nejvýš 50 – nějakou smaž.';
  end if;
  if tg_op = 'UPDATE' then
    new.owner_id := old.owner_id; new.created_at := old.created_at; new.updated_at := now();
  end if;
  return new;
end $$;
drop trigger if exists workout_templates_guard on public.workout_templates;
create trigger workout_templates_guard before insert or update on public.workout_templates
  for each row execute function public._workout_templates_guard();

-- ---------- shrnutí tréninku pro feed / časovou osu: cviky seskupené podle názvu ----------
create or replace function public._workout_summary(p_workout uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  with ex as (
    select e, ord, lower(trim(e ->> 'name')) as k from public.workouts w, jsonb_array_elements(w.exercises) with ordinality x(e, ord) where w.id = p_workout),
  names as (
    select k, min(ord) as first, (array_agg(e ->> 'name' order by ord))[1] as name, max(coalesce((e ->> 'weight')::numeric, 0)) as top
      from ex group by k)
  select jsonb_build_object(
    'date', w.date, 'title', w.title, 'exercises', (select count(*) from names), 'duration', w.duration_min,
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
