-- Přehled 2.0 (14. 12. 2026): home_summary vrací i dnešek – jídlo, vodu, cíle a poslední vážení,
-- aby úvodní stránka zvládla všechno jedním dotazem (dřív se kvůli váze tahala celá historie měření).
-- Druhý parametr má výchozí hodnotu, takže starší verze aplikace (jen p_week_start) fungují dál.

drop function if exists public.home_summary(date);

create or replace function public.home_summary(p_week_start date, p_today date default null)
returns jsonb language sql stable security invoker set search_path = public as $$
  with me as (select (select auth.uid()) as id, coalesce(p_today, public._today()) as today)
  select jsonb_build_object(
    'workouts', (select count(*) from public.workouts w, me where w.client_id = me.id),
    'week', (select count(*) from public.workouts w, me where w.client_id = me.id and w.date >= p_week_start),
    'exercises', (select count(distinct e->>'name') from public.workouts w
                    cross join lateral jsonb_array_elements(w.exercises) e, me
                   where w.client_id = me.id and coalesce(e->>'name', '') <> ''),
    'last', (select to_jsonb(w) from public.workouts w, me where w.client_id = me.id
              order by w.date desc, w.created_at desc limit 1),
    'today', (select jsonb_build_object(
                'kcal', coalesce((select round(sum(f.kcal)) from public.food_entries f where f.client_id = me.id and f.date = me.today), 0),
                'protein', coalesce((select round(sum(f.protein)) from public.food_entries f where f.client_id = me.id and f.date = me.today), 0),
                'entries', (select count(*) from public.food_entries f where f.client_id = me.id and f.date = me.today),
                'water', coalesce((select sum(x.ml) from public.water_entries x where x.client_id = me.id and x.date = me.today), 0))
              from me),
    'goals', (select jsonb_build_object('kcal', g.kcal, 'protein', g.protein, 'water_ml', g.water_ml)
                from public.nutrition_goals g, me where g.client_id = me.id),
    'weight', (select jsonb_build_object('weight', m.weight, 'date', m.date)
                 from public.measurements m, me where m.client_id = me.id
                order by m.date desc, m.created_at desc limit 1)
  );
$$;

revoke execute on function public.home_summary(date, date) from public, anon;
grant execute on function public.home_summary(date, date) to authenticated;
