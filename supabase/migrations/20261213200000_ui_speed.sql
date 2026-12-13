-- Audit UI V3 + V5 (13. 12. 2026): rychlejší Přehled a časová osa.

-- V5: časová osa počítala shrnutí (tuny, nové rekordy) pro KAŽDÝ trénink v historii a teprve pak
-- vybrala 40 nejnovějších událostí. Teď se nejdřív vybere stránka událostí a shrnutí se spočítá
-- jen pro tréninky na ní (při 577 trénincích zhruba 10× rychlejší). Výstup je stejný.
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
    -- tréninky: shrnutí až pro vybranou stránku (níž)
    select w.date as d, w.created_at as t, 'workout'::text as k, w.id::text as r, null::jsonb as j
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
  ), page as (
    select ev.d, ev.t, ev.k, ev.r, ev.j from ev
     where not paged or (ev.d, ev.t, (ev.k || ':' || ev.r) collate "C") < (bd, ba, bk collate "C")
     order by ev.d desc, ev.t desc, (ev.k || ':' || ev.r) collate "C" desc
     limit lim
  )
  select page.d, page.t, page.k, page.r,
         case when page.k = 'workout' then public._workout_summary(page.r::uuid) else page.j end
    from page
   order by page.d desc, page.t desc, (page.k || ':' || page.r) collate "C" desc;
end $$;

-- V3: Přehled stahoval celou historii tréninků (≈ 330 kB při 577), aby spočítal počet, cviky s rekordem
-- a ukázal poslední trénink. Teď jedno malé jsonb. Bezpečnost: security invoker = platí RLS na workouts.
create or replace function public.home_summary(p_week_start date)
returns jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'workouts', (select count(*) from public.workouts w where w.client_id = (select auth.uid())),
    'week', (select count(*) from public.workouts w where w.client_id = (select auth.uid()) and w.date >= p_week_start),
    'exercises', (select count(distinct e->>'name') from public.workouts w
                    cross join lateral jsonb_array_elements(w.exercises) e
                   where w.client_id = (select auth.uid()) and coalesce(e->>'name', '') <> ''),
    'last', (select to_jsonb(w) from public.workouts w where w.client_id = (select auth.uid())
              order by w.date desc, w.created_at desc limit 1)
  );
$$;

revoke execute on function public.home_summary(date) from public, anon;
grant execute on function public.home_summary(date) to authenticated;
