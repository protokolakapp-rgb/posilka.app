-- Fáze 5c: míry těla (obvody, % tuku) a časová osa (tréninky, rekordy, váha, míry, odznaky, úrovně).
-- Míry jsou soukromé (vidí je jen člověk sám a jeho trenér, stejně jako váhu); nikde se nesdílí.

create table if not exists public.body_measures (
  id         uuid primary key default gen_random_uuid(),
  client_id  uuid not null references public.profiles (id) on delete cascade,
  created_by uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  date       date not null default current_date,
  waist      numeric(4, 1) check (waist between 20 and 300),     -- pas (cm)
  chest      numeric(4, 1) check (chest between 20 and 300),     -- hrudník
  hips       numeric(4, 1) check (hips between 20 and 300),      -- boky
  arm        numeric(4, 1) check (arm between 10 and 100),       -- paže (biceps)
  thigh      numeric(4, 1) check (thigh between 10 and 150),     -- stehno
  neck       numeric(4, 1) check (neck between 10 and 100),      -- krk
  body_fat   numeric(3, 1) check (body_fat between 2 and 70),    -- % tuku
  created_at timestamptz not null default now(),
  check (coalesce(waist, chest, hips, arm, thigh, neck, body_fat) is not null),
  unique (client_id, date)
);
create index if not exists body_measures_client_date_idx on public.body_measures (client_id, date);

alter table public.body_measures enable row level security;
revoke all on public.body_measures from anon;
grant select, insert, update, delete on public.body_measures to authenticated;

drop policy if exists "body_measures: read" on public.body_measures;
create policy "body_measures: read" on public.body_measures for select to authenticated
  using (public.can_access_client(client_id));
drop policy if exists "body_measures: create" on public.body_measures;
create policy "body_measures: create" on public.body_measures for insert to authenticated
  with check (created_by = auth.uid() and public.can_access_client(client_id));
drop policy if exists "body_measures: update" on public.body_measures;
create policy "body_measures: update" on public.body_measures for update to authenticated
  using (public.can_access_client(client_id)) with check (public.can_access_client(client_id));
drop policy if exists "body_measures: delete" on public.body_measures;
create policy "body_measures: delete" on public.body_measures for delete to authenticated
  using (public.can_access_client(client_id));

-- Uložit míry za den (stejný den = přepsat; prázdné pole = bez hodnoty)
create or replace function public.save_body_measures(p_date date, p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  id uuid;
  f text;
begin
  if me is null then raise exception 'Nejsi přihlášený/á.'; end if;
  if p_date is null or p_date > current_date + 1 or p_date < date '2000-01-01' then raise exception 'Neplatné datum.'; end if;
  for f in select jsonb_object_keys(coalesce(p, '{}'::jsonb)) loop
    if f not in ('waist', 'chest', 'hips', 'arm', 'thigh', 'neck', 'body_fat') then raise exception 'Neznámá míra.'; end if;
  end loop;
  if (select bool_and(v is null or v = 'null'::jsonb) from jsonb_each(coalesce(p, '{}'::jsonb)) x(k, v)) is not false then
    raise exception 'Vyplň aspoň jednu míru.';
  end if;
  begin
    insert into public.body_measures (client_id, created_by, date, waist, chest, hips, arm, thigh, neck, body_fat)
    values (me, me, p_date, (p ->> 'waist')::numeric, (p ->> 'chest')::numeric, (p ->> 'hips')::numeric, (p ->> 'arm')::numeric,
            (p ->> 'thigh')::numeric, (p ->> 'neck')::numeric, (p ->> 'body_fat')::numeric)
    on conflict (client_id, date) do update set
      waist = excluded.waist, chest = excluded.chest, hips = excluded.hips, arm = excluded.arm,
      thigh = excluded.thigh, neck = excluded.neck, body_fat = excluded.body_fat, created_at = now()
    returning body_measures.id into id;
  exception when check_violation then
    raise exception 'Některá míra nedává smysl – zkontroluj čísla (obvody v cm, tuk v %%).';
  end;
  return id;
end $$;

-- ---------- časová osa ----------
-- Události od nejnovější; stránkování kurzorem (den, čas, klíč) posledního vráceného řádku – klíč = kind:ref (víc odznaků může mít stejný čas).
create or replace function public.my_timeline(p_before_day date default null, p_before_at timestamptz default null,
                                              p_before_key text default null, p_limit int default 40)
returns table (day date, at timestamptz, kind text, ref text, data jsonb)
language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  gam boolean;
  lim int := least(greatest(coalesce(p_limit, 40), 1), 100);
  bd date := coalesce(p_before_day, 'infinity'::date);
  ba timestamptz := coalesce(p_before_at, 'infinity'::timestamptz);
  bk text := coalesce(p_before_key, '');
  paged boolean := p_before_day is not null;
begin
  if me is null then raise exception 'Nejsi přihlášený/á.'; end if;
  gam := public.module_on('gamification', me);
  return query
  with ev as (
    -- tréninky (s tunami a novými rekordy)
    select w.date as d, w.created_at as t, 'workout'::text as k, w.id::text as r, public._workout_summary(w.id) as j
      from public.workouts w where w.client_id = me and (w.date, w.created_at) <= (bd, ba)
    union all
    -- vážení (s rozdílem proti předchozímu)
    select m.date, m.created_at, 'weight', m.id::text,
           jsonb_build_object('weight', m.weight,
             'diff', m.weight - lag(m.weight) over (order by m.date, m.created_at))
      from public.measurements m where m.client_id = me
    union all
    -- míry
    select b.date, b.created_at, 'measures', b.id::text,
           jsonb_strip_nulls(jsonb_build_object('waist', b.waist, 'chest', b.chest, 'hips', b.hips, 'arm', b.arm,
                                                'thigh', b.thigh, 'neck', b.neck, 'body_fat', b.body_fat))
      from public.body_measures b where b.client_id = me
    union all
    -- odznaky (jen s gamifikací)
    select (e.earned_at at time zone 'Europe/Prague')::date, e.earned_at, 'badge', e.key,
           jsonb_build_object('key', e.key, 'tier', e.tier, 'label', e.label)
      from public.achievements_earned e where gam and e.client_id = me
    union all
    -- nová úroveň (z průběžného součtu XP po dnech)
    select x.day, ((x.day + 1)::timestamp at time zone 'Europe/Prague') - interval '1 second', 'level', x.lvl::text,
           jsonb_build_object('level', x.lvl)
      from (select s.day, public._level_of(s.total::int) as lvl,
                   public._level_of(coalesce(lag(s.total) over (order by s.day), 0)::int) as prev
              from (select e.day, sum(sum(e.xp)) over (order by e.day) as total
                      from public.xp_events(me) e group by e.day) s) x
     where gam and x.lvl > x.prev
  )
  select ev.d, ev.t, ev.k, ev.r, ev.j from ev
   where not paged or (ev.d, ev.t, (ev.k || ':' || ev.r) collate "C") < (bd, ba, bk collate "C")
   order by ev.d desc, ev.t desc, (ev.k || ':' || ev.r) collate "C" desc
   limit lim;
end $$;

revoke execute on function public.save_body_measures(date, jsonb), public.my_timeline(date, timestamptz, text, int) from public, anon;
grant execute on function public.save_body_measures(date, jsonb), public.my_timeline(date, timestamptz, text, int) to authenticated;

-- smazání účtu: body_measures mizí kaskádou s profilem
